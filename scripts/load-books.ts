// Puts SAT TOP's own books on the site, from a file that stays out of git.
//
//   npm run load-books -- questions/books.json            checks the file, changes nothing
//   npm run load-books -- questions/books.json --write    checks it, then loads it
//   npm run load-books -- questions/books.json --verify   compares the site with the file
//
// Safe to run again: it makes the database match the file. A new book stays a
// draft until every row has been read back and compared, so no student ever
// opens half of one.

import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { problemsIn, type BookFile } from "./book-file";
import { loadEnv } from "./load-env";

// One request's worth: small enough for the address of a read, and for a write
// to finish well inside the database's time limit.
const BATCH = 100;

function batches<T>(all: T[]): T[][] {
  return Array.from({ length: Math.ceil(all.length / BATCH) }, (_, i) =>
    all.slice(i * BATCH, (i + 1) * BATCH)
  );
}

function stop(problems: string[]): never {
  for (const problem of problems.slice(0, 40)) console.error(`  - ${problem}`);
  if (problems.length > 40) console.error(`  ... and ${problems.length - 40} more`);
  throw new Error(`${problems.length} problem(s). Nothing more was done.`);
}

async function missingFromBank(db: SupabaseClient, file: BookFile): Promise<string[]> {
  const found = new Set<string>();
  for (const ids of batches(file.questions.map((q) => q.question_id))) {
    const { data, error } = await db.from("questions").select("id").in("id", ids);
    if (error) throw error;
    for (const row of data) found.add(row.id);
  }
  return file.questions
    .filter((q) => !found.has(q.question_id))
    .map((q) => `${q.chapter_id} question ${q.number}: ${q.question_id} is not in the question bank`);
}

/** What the database holds for this file's books, in the file's own shape. */
async function readBack(db: SupabaseClient, file: BookFile): Promise<BookFile> {
  const bookIds = file.books.map((b) => b.id);
  const books = await db
    .from("books")
    .select("id, title, subject, summary, status, sort_order")
    .in("id", bookIds);
  if (books.error) throw books.error;
  const chapters = await db
    .from("book_chapters")
    .select("id, book_id, slug, label, title, subtitle, rules, tip, sort_order")
    .in("book_id", bookIds);
  if (chapters.error) throw chapters.error;
  // A chapter at a time: no chapter is near the 1,000 rows one reply can hold.
  const questions: BookFile["questions"] = [];
  for (const chapter of chapters.data) {
    const { data, error } = await db
      .from("book_questions")
      .select("chapter_id, number, question_id, steps")
      .eq("chapter_id", chapter.id);
    if (error) throw error;
    questions.push(...(data as BookFile["questions"]));
  }
  return { books: books.data, chapters: chapters.data, questions } as BookFile;
}

/** Every way the database and the file differ, one row at a time. */
function differences(file: BookFile, site: BookFile, ignoreStatus: boolean): string[] {
  const found: string[] = [];
  const compare = <T>(what: string, wanted: T[], actual: T[], key: (row: T) => string) => {
    const there = new Map(actual.map((row) => [key(row), row]));
    for (const row of wanted) {
      const other = there.get(key(row));
      if (!other) found.push(`${what} ${key(row)} is not on the site`);
      else if (!isDeepStrictEqual(row, other)) found.push(`${what} ${key(row)} is different on the site`);
      there.delete(key(row));
    }
    for (const extra of there.keys()) found.push(`${what} ${extra} is on the site and not in the file`);
  };
  const plain = (books: BookFile["books"]) =>
    ignoreStatus ? books.map((b) => ({ ...b, status: "draft" as const })) : books;
  compare("book", plain(file.books), plain(site.books), (b) => b.id);
  compare("chapter", file.chapters, site.chapters, (c) => c.id);
  compare("question", file.questions, site.questions, (q) => `${q.chapter_id} ${q.number}`);
  return found;
}

async function write(db: SupabaseClient, file: BookFile): Promise<void> {
  const done = ({ error }: { error: unknown }) => {
    if (error) throw error;
  };
  // A new book arrives as a draft. One that is on the site already keeps its
  // status while its text is brought up to date.
  done(
    await db
      .from("books")
      .upsert(file.books.map((b) => ({ ...b, status: "draft" })), { ignoreDuplicates: true })
  );
  for (const { id, title, subject, summary, sort_order } of file.books) {
    done(await db.from("books").update({ title, subject, summary, sort_order }).eq("id", id));
  }
  done(await db.from("book_chapters").upsert(file.chapters));
  for (const rows of batches(file.questions)) done(await db.from("book_questions").upsert(rows));

  // What the file no longer has. Only ever rows of the books named in it.
  const site = await readBack(db, file);
  const wantedChapters = new Set(file.chapters.map((c) => c.id));
  for (const { id } of site.chapters.filter((c) => !wantedChapters.has(c.id))) {
    done(await db.from("book_chapters").delete().eq("id", id));
  }
  for (const chapter of file.chapters) {
    const last = file.questions.filter((q) => q.chapter_id === chapter.id).length;
    done(await db.from("book_questions").delete().eq("chapter_id", chapter.id).gt("number", last));
  }

  const wrong = differences(file, await readBack(db, file), true);
  if (wrong.length > 0) stop(wrong);
  for (const { id, status } of file.books) {
    done(await db.from("books").update({ status }).eq("id", id));
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const path = args.find((a) => !a.startsWith("--"));
  if (!path) throw new Error("Say which file: npm run load-books -- questions/books.json");
  const file = JSON.parse(readFileSync(path, "utf8")) as BookFile;
  const size = `${file.books.length} books, ${file.chapters.length} chapters, ${file.questions.length} questions`;

  const problems = problemsIn(file);
  if (problems.length > 0) stop(problems);
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("The database address or key is missing from the env file.");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const missing = await missingFromBank(db, file);
  if (missing.length > 0) stop(missing);
  console.log(`The file is good: ${size}, and every question is in the bank.`);

  if (args.includes("--write")) {
    await write(db, file);
    console.log("Loaded.");
  }
  if (args.includes("--write") || args.includes("--verify")) {
    const wrong = differences(file, await readBack(db, file), false);
    if (wrong.length > 0) stop(wrong);
    console.log(`Checked: the site holds exactly what the file does (${size}).`);
  } else {
    console.log("Nothing was changed. Add --write to load it.");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

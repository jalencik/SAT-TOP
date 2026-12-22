// Puts SAT TOP's own books on the site, from files that stay out of git.
//
//   npm run load-books -- questions/books.json            checks the file, changes nothing
//   npm run load-books -- questions/books.json --write    checks it, then loads it
//   npm run load-books -- questions/books.json --verify   compares the site with the file
//
// The same three for a book somebody typed into Excel, by the name of its
// folder: npm run load-books -- questions/books/hardbook. What the folder has
// to hold is in scripts/excel-book.ts.
//
// Safe to run again: it makes the database match the file. A new book stays a
// draft until every row has been read back and compared, so no student ever
// opens half of one.

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { BookPicture } from "@/lib/book-text";
import { problemsIn, type BookFile, type FilePicture, type OwnQuestion } from "./book-file";
import { readBookFolder } from "./excel-book";
import { loadEnv } from "./load-env";

// One request's worth: small enough for the address of a read, and for a write
// to finish well inside the database's time limit.
const BATCH = 100;

function batches<T>(all: T[], size = BATCH): T[][] {
  return Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));
}

function stop(problems: string[]): never {
  for (const problem of problems.slice(0, 40)) console.error(`  - ${problem}`);
  if (problems.length > 40) console.error(`  ... and ${problems.length - 40} more`);
  throw new Error(`${problems.length} problem(s). Nothing more was done.`);
}

// A book as the database holds it. The file is turned into this once, and this
// is what gets written, read back and compared.
type OwnRow = Omit<OwnQuestion, "picture" | "choices"> & {
  section: "math" | "rw";
  domain: string;
  picture: BookPicture | null;
  choices: { label: string; text: string; picture: BookPicture | null }[] | null;
};
type Rows = {
  books: BookFile["books"];
  chapters: BookFile["chapters"];
  questions: {
    chapter_id: string;
    number: number;
    question_id: string | null;
    steps: string[];
    own: OwnRow | null;
  }[];
};

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

const BUCKET = "question-images";
// The pictures of a typed book are drawn large, 1,200 to 1,800 dots across. At
// three tenths of that they have the size they have in the printed book, and a
// phone still gets three dots for each of its own.
const SHOWN_AT = 0.3;

type Upload = { at: string; bytes: Buffer };

/**
 * Where a picture goes and how large it is shown. The name carries a mark of
 * what is inside, so a corrected picture is a new address: nobody keeps seeing
 * the old one out of their browser's memory.
 */
async function placePicture(
  db: SupabaseClient,
  folder: string,
  bookId: string,
  picture: FilePicture,
  uploads: Map<string, Upload>
): Promise<BookPicture> {
  const bytes = readFileSync(path.join(folder, "pictures", picture.file));
  const mark = createHash("sha256").update(bytes).digest("hex").slice(0, 10);
  const at = `books/${bookId}/${path.parse(picture.file).name}-${mark}.webp`;
  uploads.set(at, { at, bytes });
  const { width, height } = await sharp(bytes).metadata();
  return {
    url: db.storage.from(BUCKET).getPublicUrl(at).data.publicUrl,
    width: Math.round(width * SHOWN_AT),
    height: Math.round(height * SHOWN_AT),
    alt: picture.alt,
  };
}

async function picturesOnSite(db: SupabaseClient, file: BookFile): Promise<Set<string>> {
  const found = new Set<string>();
  for (const { id } of file.books) {
    const { data, error } = await db.storage.from(BUCKET).list(`books/${id}`, { limit: 1000 });
    if (error) throw error;
    for (const { name } of data) found.add(`books/${id}/${name}`);
  }
  return found;
}

async function uploadPicture(db: SupabaseClient, { at, bytes }: Upload): Promise<void> {
  // Black lines on white. Lossless is smaller than JPEG here, 15 KB on average,
  // and the thin lines stay sharp when a student zooms in.
  const webp = await sharp(bytes).greyscale().webp({ lossless: true, effort: 6 }).toBuffer();
  const { error } = await db.storage
    .from(BUCKET)
    // A year, where the bank's figures get thirty days: this address never
    // stands for another picture.
    .upload(at, webp, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

async function missingFromBank(db: SupabaseClient, file: BookFile): Promise<string[]> {
  const wanted = file.questions.flatMap((q) =>
    q.question_id ? [{ id: q.question_id, where: `${q.chapter_id} question ${q.number}` }] : []
  );
  const found = new Set<string>();
  for (const rows of batches(wanted)) {
    const { data, error } = await db.from("questions").select("id").in("id", rows.map((r) => r.id));
    if (error) throw error;
    for (const row of data) found.add(row.id);
  }
  return wanted.filter((r) => !found.has(r.id)).map((r) => `${r.where}: ${r.id} is not in the question bank`);
}

/** The file as rows, and the pictures that belong to it. */
async function rowsOf(db: SupabaseClient, file: BookFile, folder: string): Promise<{ rows: Rows; uploads: Upload[] }> {
  // A book says which topic a question is on. The bank knows what the topic
  // belongs to: "Nonlinear functions" is part of "Advanced Math".
  const domains = new Map<string, string>();
  const unknown: string[] = [];
  await Promise.all(
    [...new Set(file.questions.flatMap((q) => q.own?.skill ?? []))].map(async (skill) => {
      const { data, error } = await db.from("questions").select("domain").eq("skill", skill).limit(1);
      if (error) throw error;
      if (data[0]) domains.set(skill, data[0].domain);
      else unknown.push(`the bank has no topic called "${skill}"`);
    })
  );
  if (unknown.length > 0) stop(unknown);

  const bookOf = new Map(file.chapters.map((c) => [c.id, file.books.find((b) => b.id === c.book_id)!]));
  const uploads = new Map<string, Upload>();
  const questions: Rows["questions"] = [];
  for (const { chapter_id, number, question_id = null, steps, own } of file.questions) {
    const book = bookOf.get(chapter_id)!;
    const place = (picture: FilePicture | null) =>
      picture && placePicture(db, folder, book.id, picture, uploads);
    questions.push({
      chapter_id,
      number,
      question_id,
      steps,
      own: own
        ? {
            ...own,
            section: book.subject === "math" ? "math" : "rw",
            domain: domains.get(own.skill)!,
            picture: await place(own.picture),
            choices:
              own.choices &&
              (await Promise.all(own.choices.map(async (c) => ({ ...c, picture: await place(c.picture) })))),
          }
        : null,
    });
  }
  return { rows: { books: file.books, chapters: file.chapters, questions }, uploads: [...uploads.values()] };
}

/** What the database holds for this file's books. */
async function readBack(db: SupabaseClient, file: BookFile): Promise<Rows> {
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
  const questions = await Promise.all(
    chapters.data.map(async (chapter) => {
      const { data, error } = await db
        .from("book_questions")
        .select(
          "chapter_id, number, question_id, steps, own:book_own_questions(id, section, domain, skill, difficulty, question_type, question, picture, choices, answer)"
        )
        .eq("chapter_id", chapter.id);
      if (error) throw error;
      return data as unknown as Rows["questions"];
    })
  );
  return { books: books.data, chapters: chapters.data, questions: questions.flat() } as Rows;
}

/** Every way the database and the file differ, one row at a time. */
function differences(wanted: Rows, site: Rows, ignoreStatus: boolean): string[] {
  const found: string[] = [];
  const compare = <T>(what: string, rows: T[], actual: T[], key: (row: T) => string) => {
    const there = new Map(actual.map((row) => [key(row), row]));
    for (const row of rows) {
      const other = there.get(key(row));
      if (!other) found.push(`${what} ${key(row)} is not on the site`);
      else if (!isDeepStrictEqual(row, other)) found.push(`${what} ${key(row)} is different on the site`);
      there.delete(key(row));
    }
    for (const extra of there.keys()) found.push(`${what} ${extra} is on the site and not in the file`);
  };
  const plain = (books: BookFile["books"]) =>
    ignoreStatus ? books.map((b) => ({ ...b, status: "draft" as const })) : books;
  compare("book", plain(wanted.books), plain(site.books), (b) => b.id);
  compare("chapter", wanted.chapters, site.chapters, (c) => c.id);
  compare("question", wanted.questions, site.questions, (q) => `${q.chapter_id} ${q.number}`);
  return found;
}

async function write(db: SupabaseClient, file: BookFile, rows: Rows, uploads: Upload[]): Promise<void> {
  const done = ({ error }: { error: unknown }) => {
    if (error) throw error;
  };
  const before = await readBack(db, file);
  const there = await picturesOnSite(db, file);
  for (const some of batches(uploads.filter(({ at }) => !there.has(at)), 8)) {
    await Promise.all(some.map((upload) => uploadPicture(db, upload)));
  }

  // A new book arrives as a draft. One that is on the site already keeps its
  // status while its text is brought up to date.
  done(
    await db
      .from("books")
      .upsert(rows.books.map((b) => ({ ...b, status: "draft" })), { ignoreDuplicates: true })
  );
  for (const { id, title, subject, summary, sort_order } of rows.books) {
    done(await db.from("books").update({ title, subject, summary, sort_order }).eq("id", id));
  }
  done(await db.from("book_chapters").upsert(rows.chapters));
  for (const own of batches(rows.questions.flatMap((q) => q.own ?? []))) {
    done(await db.from("book_own_questions").upsert(own));
  }
  for (const questions of batches(rows.questions)) {
    done(
      await db
        .from("book_questions")
        .upsert(questions.map(({ own, ...q }) => ({ ...q, own_id: own?.id ?? null })))
    );
  }

  // What the file no longer has. Only ever rows of the books named in it.
  const places = new Set(rows.questions.map((q) => `${q.chapter_id} ${q.number}`));
  for (const { chapter_id, number } of before.questions.filter((q) => !places.has(`${q.chapter_id} ${q.number}`))) {
    done(await db.from("book_questions").delete().eq("chapter_id", chapter_id).eq("number", number));
  }
  const chapters = new Set(rows.chapters.map((c) => c.id));
  for (const { id } of before.chapters.filter((c) => !chapters.has(c.id))) {
    done(await db.from("book_chapters").delete().eq("id", id));
  }
  const used = new Set(rows.questions.flatMap((q) => q.own?.id ?? []));
  await dropUnused(db, before.questions.flatMap((q) => q.own?.id ?? []).filter((id) => !used.has(id)));

  const wrong = differences(rows, await readBack(db, file), true);
  if (wrong.length > 0) stop(wrong);
  for (const { id, status } of rows.books) {
    done(await db.from("books").update({ status }).eq("id", id));
  }
}

/**
 * Questions that were the book's own and are in it no longer. One a student has
 * answered stays in its table, in no chapter: the answer is theirs, and the
 * database refuses to lose it (error 23503).
 */
async function dropUnused(db: SupabaseClient, ids: string[]): Promise<void> {
  let kept = 0;
  for (const id of ids) {
    const { error } = await db.from("book_own_questions").delete().eq("id", id);
    if (error && error.code !== "23503") throw error;
    if (error) kept += 1;
  }
  if (kept > 0) console.log(`${kept} question(s) left the book and were kept, because students have answered them.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const source = args.find((a) => !a.startsWith("--"));
  if (!source) throw new Error("Say which file: npm run load-books -- questions/books.json");
  const isFolder = statSync(source).isDirectory();
  const file = isFolder ? readBookFolder(source) : (JSON.parse(readFileSync(source, "utf8")) as BookFile);
  const own = file.questions.filter((q) => q.own).length;
  const size = `${file.books.length} book(s), ${file.chapters.length} chapters, ${file.questions.length} questions`;

  const problems = problemsIn(file);
  if (problems.length > 0) stop(problems);
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("The database address or key is missing from the env file.");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const missing = await missingFromBank(db, file);
  if (missing.length > 0) stop(missing);
  const { rows, uploads } = await rowsOf(db, file, isFolder ? source : path.dirname(source));
  console.log(
    `The file is good: ${size}. ${file.questions.length - own} of them are in the question bank, ` +
      `${own} are the book's own, with ${uploads.length} pictures.`
  );

  if (args.includes("--write")) {
    await write(db, file, rows, uploads);
    console.log("Loaded.");
  }
  if (args.includes("--write") || args.includes("--verify")) {
    const there = await picturesOnSite(db, file);
    const wrong = [
      ...differences(rows, await readBack(db, file), false),
      ...uploads.filter(({ at }) => !there.has(at)).map(({ at }) => `the picture ${at} is not on the site`),
    ];
    if (wrong.length > 0) stop(wrong);
    console.log(`Checked: the site holds exactly what the file does (${size}, ${uploads.length} pictures).`);
  } else {
    console.log("Nothing was changed. Add --write to load it.");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

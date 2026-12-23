// Makes the seven "SAT TOP Mock" papers out of SAT TOP's own books.
//
//   npm run build-book-mocks             says what it would make, changes nothing
//   npm run build-book-mocks -- --write  makes them, as drafts
//
// Every question of the four books that is on no mock yet is used before any
// other. What the books are short of comes from the question bank. How they are
// chosen is in scripts/book-mock-plan.ts.
//
// They are drafts until somebody presses Publish on the admin page. Safe to run
// again: a title that is there already is left alone, and its number is skipped.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unreadableAnswerForms } from "@/lib/answer-check";
import { plain, planBookMocks, problemsInPlan, type PoolQuestion } from "./book-mock-plan";
import { loadEnv } from "./load-env";

// Seven is what the questions no mock has used yet are enough for: a mock takes
// 24 of Craft and Structure and 21 of Standard English, and those run out first.
const HOW_MANY = 7;
const titleOf = (n: number) => `SAT TOP Mock ${n}`;

// PostgREST gives 1,000 rows at a time and says nothing about the rest.
async function all<T>(db: SupabaseClient, table: string, columns: string, order: string[]): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    let query = db.from(table).select(columns);
    for (const column of order) query = query.order(column);
    const { data, error } = await query.range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as T[]));
    if (data.length < 1000) return rows;
  }
}

type Bank = {
  id: string;
  section: "rw" | "math";
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  question_type: "mcq" | "spr";
  stimulus_html: string | null;
  stem_html: string;
  choices: { html: string }[] | null;
};
type Own = Omit<Bank, "stimulus_html" | "stem_html" | "choices"> & {
  question: string;
  choices: { text: string }[] | null;
  answer: string;
};

async function main(): Promise<void> {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("The database address or key is missing from the env file.");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const [bank, own, inBooks, onMocks, mocks] = await Promise.all([
    all<Bank>(db, "questions", "id, section, domain, skill, difficulty, question_type, stimulus_html, stem_html, choices", ["id"]),
    all<Own>(db, "book_own_questions", "id, section, domain, skill, difficulty, question_type, question, choices, answer", ["id"]),
    all<{ question_id: string | null; own_id: string | null }>(db, "book_questions", "question_id, own_id", ["chapter_id", "number"]),
    all<{ question_id: string }>(db, "mock_questions", "question_id", ["mock_module_id", "position"]),
    all<{ title: string }>(db, "mocks", "title", ["id"]),
  ]);

  const titles = new Set(mocks.map((m) => m.title));
  const wanted = Array.from({ length: HOW_MANY }, (_, i) => titleOf(i + 1)).filter((title) => !titles.has(title));
  if (wanted.length === 0) {
    console.log(`All ${HOW_MANY} are on the site already. Nothing to do.`);
    return;
  }

  const taken = new Set(onMocks.map((q) => q.question_id));
  const books = new Set(inBooks.flatMap((q) => [q.question_id ?? [], q.own_id ?? []].flat()));
  const describe = (q: Bank | Own, text: string): PoolQuestion => ({
    id: q.id,
    section: q.section,
    domain: q.domain,
    skill: q.skill,
    difficulty: q.difficulty,
    spr: q.question_type === "spr",
    text,
    book: books.has(q.id),
  });
  const known = [
    ...bank.map((q) => describe(q, `${q.stimulus_html ?? ""} ${q.stem_html} ${(q.choices ?? []).map((c) => c.html).join(" ")}`)),
    ...own
      // The exam's answer box takes a number. "100(b-1)" is a good question for
      // a book and not one a mock can ask.
      .filter((q) => books.has(q.id) && (q.question_type === "mcq" || unreadableAnswerForms(q.answer).length === 0))
      .map((q) => describe(q, `${q.question} ${(q.choices ?? []).map((c) => c.text).join(" ")}`)),
  ];
  // A question is on one mock and no more, and that goes for its copy as well:
  // the bank and a book, or two books, sometimes print the same one.
  const takenTexts = new Set(known.filter((q) => taken.has(q.id)).map((q) => plain(q.text)));
  const pool = known.filter((q) => !taken.has(q.id) && !takenTexts.has(plain(q.text)));

  const plan = planBookMocks(pool, wanted.length);
  const problems = problemsInPlan(plan);
  if (problems.length > 0) {
    for (const problem of problems.slice(0, 40)) console.error(`  - ${problem}`);
    throw new Error(`${problems.length} problem(s). Nothing was changed.`);
  }

  const byId = new Map(pool.map((q) => [q.id, q]));
  const every = plan.mocks.flat(2).flatMap((m) => m.questions);
  console.log(`${wanted.length} mock(s), ${every.length} questions, ${every.filter((id) => byId.get(id)!.book).length} of them out of the books.`);
  for (const [section, variant] of [["rw", "base"], ["rw", "easy"], ["rw", "hard"], ["math", "base"], ["math", "easy"], ["math", "hard"]]) {
    const ids = plan.mocks.flat().filter((m) => m.section === section && m.variant === variant).flatMap((m) => m.questions);
    const share = (level: string) => Math.round((100 * ids.filter((id) => byId.get(id)!.difficulty === level).length) / ids.length);
    const fromBooks = Math.round((100 * ids.filter((id) => byId.get(id)!.book).length) / ids.length);
    console.log(`  ${section.padEnd(4)} ${variant.padEnd(4)}  hard ${share("H")}%  medium ${share("M")}%  easy ${share("E")}%  from the books ${fromBooks}%`);
  }
  if (!process.argv.includes("--write")) {
    console.log("Nothing was changed. Add --write to make them.");
    return;
  }

  for (const [i, title] of wanted.entries()) {
    const { error } = await db.rpc("create_mock_from_questions", { p_title: title, p_modules: plan.mocks[i] });
    if (error) throw new Error(`${title}: ${error.message}. The ones before it are made; run this again for the rest.`);
    console.log(`  made ${title}`);
  }
  console.log("Done. They are drafts: publish them on the admin page, under Mocks.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

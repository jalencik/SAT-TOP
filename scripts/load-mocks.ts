// Puts mocks on the site whose questions were chosen before, from a file that
// stays out of git. What the file has to be like is in scripts/mock-file.ts.
//
//   npm run load-mocks -- questions/mock-tests/plan.json            checks the file, changes nothing
//   npm run load-mocks -- questions/mock-tests/plan.json --write    makes the ones that are missing
//   npm run load-mocks -- questions/mock-tests/plan.json --verify   compares the site with the file
//
// They are drafts until somebody presses Publish on the admin page. Safe to run
// again: a mock that is there already is compared with the file and never changed.

import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { MockSection, MockVariant } from "@/lib/mock-blueprint";
import { loadEnv } from "./load-env";
import { problemsInMocks, type KnownQuestion, type MockFile } from "./mock-file";

type Mock = MockFile["mocks"][number];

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

/** Every mock on the site, in the shape the file has. */
async function onSite(db: SupabaseClient): Promise<Mock[]> {
  type Module = { id: string; mock_id: string; section: MockSection; module_no: 1 | 2; variant: MockVariant; time_limit_sec: number };
  const [mocks, modules, questions] = await Promise.all([
    all<{ id: string; title: string }>(db, "mocks", "id, title", ["id"]),
    all<Module>(db, "mock_modules", "id, mock_id, section, module_no, variant, time_limit_sec", ["id"]),
    all<{ mock_module_id: string; question_id: string }>(db, "mock_questions", "mock_module_id, question_id", ["mock_module_id", "position"]),
  ]);
  const inModule = new Map<string, string[]>();
  for (const q of questions) inModule.set(q.mock_module_id, [...(inModule.get(q.mock_module_id) ?? []), q.question_id]);
  const place = (m: Module) => (m.section === "rw" ? 0 : 3) + { base: 0, easy: 1, hard: 2 }[m.variant];
  return mocks.map(({ id, title }) => ({
    title,
    modules: modules
      .filter((m) => m.mock_id === id)
      .sort((a, b) => place(a) - place(b))
      .map((m) => ({
        section: m.section,
        module_no: m.module_no,
        variant: m.variant,
        time_limit_sec: m.time_limit_sec,
        questions: inModule.get(m.id) ?? [],
      })),
  }));
}

/** One mock, as a draft. What was made of it is taken away again when a step fails. */
async function make(db: SupabaseClient, mock: Mock): Promise<void> {
  const made = await db.from("mocks").insert({ title: mock.title, kind: "manual", status: "draft" }).select("id").single();
  if (made.error) throw made.error;
  try {
    const parts = await db
      .from("mock_modules")
      .insert(mock.modules.map(({ questions, ...part }) => ({ ...part, mock_id: made.data.id, question_count: questions.length })))
      .select("id, section, variant");
    if (parts.error) throw parts.error;
    const rows = mock.modules.flatMap((part) => {
      const { id } = parts.data.find((p) => p.section === part.section && p.variant === part.variant)!;
      return part.questions.map((question_id, position) => ({ mock_module_id: id, position, question_id }));
    });
    const { error } = await db.from("mock_questions").insert(rows);
    if (error) throw error;
  } catch (error) {
    const { error: left } = await db.from("mocks").delete().eq("id", made.data.id);
    if (left) console.error(`${mock.title} is half made and could not be taken away: delete it on the admin page.`);
    throw error;
  }
}

function stop(problems: string[]): never {
  for (const problem of problems.slice(0, 40)) console.error(`  - ${problem}`);
  if (problems.length > 40) console.error(`  ... and ${problems.length - 40} more`);
  throw new Error(`${problems.length} problem(s). Nothing more was done.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const source = args.find((a) => !a.startsWith("--"));
  if (!source) throw new Error("Say which file: npm run load-mocks -- questions/mock-tests/plan.json");
  const file = JSON.parse(readFileSync(source, "utf8")) as MockFile;
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("The database address or key is missing from the env file.");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const columns = "id, section, domain, difficulty, question_type";
  const [bank, own, site] = await Promise.all([
    all<KnownQuestion>(db, "questions", `${columns}, answer:correct_answer`, ["id"]),
    all<KnownQuestion>(db, "book_own_questions", `${columns}, answer`, ["id"]),
    onSite(db),
  ]);
  const questions = new Map([...bank, ...own].map((q) => [q.id, q]));
  const titles = new Set(file.mocks.map((m) => m.title));
  const others = site
    .filter((m) => !titles.has(m.title))
    .map((m) => ({ title: m.title, questions: m.modules.flatMap((part) => part.questions) }));
  const problems = problemsInMocks(file, questions, others);
  if (problems.length > 0) stop(problems);
  console.log(`The file is good: ${file.mocks.length} mock(s), beside ${others.length} others on the site.`);

  const compare = (there: Mock[]) =>
    file.mocks.flatMap((mock) => {
      const same = there.filter((m) => m.title === mock.title);
      if (same.length === 0) return [];
      return same.length === 1 && isDeepStrictEqual(same[0], mock) ? [] : [`${mock.title} is on the site, and not as it is in the file`];
    });
  const different = compare(site);
  if (different.length > 0) stop(different);
  const missing = file.mocks.filter((mock) => !site.some((m) => m.title === mock.title));

  if (args.includes("--write")) {
    for (const mock of missing) {
      await make(db, mock);
      console.log(`  made ${mock.title}`);
    }
    const after = await onSite(db);
    const wrong = [...compare(after), ...file.mocks.filter((m) => !after.some((s) => s.title === m.title)).map((m) => `${m.title} is not on the site`)];
    if (wrong.length > 0) stop(wrong);
    console.log(`Checked: the site holds all ${file.mocks.length} exactly as in the file. The new ones are drafts.`);
  } else if (args.includes("--verify")) {
    if (missing.length > 0) stop(missing.map((m) => `${m.title} is not on the site`));
    console.log(`Checked: the site holds all ${file.mocks.length} exactly as in the file.`);
  } else {
    console.log(`${missing.length} of them are not on the site yet. Nothing was changed. Add --write to make them.`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

// Checks every generated/published mock for structural integrity: right module
// count, right question count per module, no question reused across mocks, and
// every referenced question_id actually exists in public.questions
// or public.book_own_questions.
//
// Usage: npx tsx scripts/verify-mocks.ts

import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const EXPECTED_MODULES_PER_MOCK = 6; // rw x (1 base, 2 easy, 2 hard) + math x same

// PostgREST caps unpaginated selects at 1000 rows by default - every one of
// these tables can exceed that as more mocks get generated, so page through.
async function fetchAll<T>(table: string, columns: string): Promise<T[]> {
  const rows: T[] = [];
  const PAGE = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

async function main() {
  const problems: string[] = [];

  const mocks = await fetchAll<{ id: string; title: string; status: string }>("mocks", "id, title, status");
  const modules = await fetchAll<{
    id: string;
    mock_id: string;
    section: string;
    module_no: number;
    variant: string;
    question_count: number;
  }>("mock_modules", "id, mock_id, section, module_no, variant, question_count");
  const mockQuestions = await fetchAll<{ mock_module_id: string; question_id: string }>(
    "mock_questions",
    "mock_module_id, question_id"
  );
  const questionRows = await fetchAll<{ id: string }>("questions", "id");
  // A mock can hold a book's own question as well (ids that start with "book:").
  const ownRows = await fetchAll<{ id: string }>("book_own_questions", "id");
  const validQuestionIds = new Set([...questionRows, ...ownRows].map((r) => r.id));

  const modulesByMock = new Map<string, typeof modules>();
  for (const m of modules ?? []) {
    const list = modulesByMock.get(m.mock_id) ?? [];
    list.push(m);
    modulesByMock.set(m.mock_id, list);
  }

  const questionsByModule = new Map<string, string[]>();
  for (const row of mockQuestions ?? []) {
    const list = questionsByModule.get(row.mock_module_id) ?? [];
    list.push(row.question_id);
    questionsByModule.set(row.mock_module_id, list);
  }

  const seenAcrossAllMocks = new Map<string, string>(); // question_id -> first mock title it appeared in

  for (const mock of mocks ?? []) {
    const mods = modulesByMock.get(mock.id) ?? [];
    if (mods.length !== EXPECTED_MODULES_PER_MOCK) {
      problems.push(`"${mock.title}" (${mock.id}): has ${mods.length} modules, expected ${EXPECTED_MODULES_PER_MOCK}`);
    }
    for (const mod of mods) {
      const qs = questionsByModule.get(mod.id) ?? [];
      if (qs.length !== mod.question_count) {
        problems.push(
          `"${mock.title}" ${mod.section}/M${mod.module_no}/${mod.variant}: has ${qs.length} questions, expected ${mod.question_count}`
        );
      }
      for (const qid of qs) {
        if (!validQuestionIds.has(qid)) {
          problems.push(`"${mock.title}" ${mod.section}/M${mod.module_no}/${mod.variant}: references missing question ${qid}`);
        }
        const priorTitle = seenAcrossAllMocks.get(qid);
        if (priorTitle && priorTitle !== mock.title) {
          problems.push(`Question ${qid} reused: appears in both "${priorTitle}" and "${mock.title}"`);
        } else {
          seenAcrossAllMocks.set(qid, mock.title);
        }
      }
    }
  }

  console.log(`Checked ${mocks?.length ?? 0} mock(s), ${modules?.length ?? 0} module(s), ${mockQuestions?.length ?? 0} question link(s).`);
  if (problems.length === 0) {
    console.log("No problems found. Mocks are structurally clean.");
    process.exit(0);
  }
  console.log(`\n${problems.length} problem(s):`);
  problems.forEach((p) => console.log(`  - ${p}`));
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

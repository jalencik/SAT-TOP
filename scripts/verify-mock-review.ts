// DOES THE MOCK REVIEW AGREE WITH THE SCORE, FOR EVERY FINISHED ATTEMPT?
//
// The review marks each question Correct or Incorrect. The results screen,
// Performance and the estimated score were all built from
// mock_session_modules.raw_score, which scoreModule wrote at the moment each
// module closed. If the two ever disagree, a student is told one thing about
// their exam on one screen and another on the next.
//
// This runs the review's OWN grading code (buildReview, from
// src/lib/mock-review-grade.ts - not a copy of it) over every finished attempt
// in the database and checks, module by module, that the rows it marks correct
// reproduce the stored raw score. Voided modules - ended by the three-strike
// focus rule, raw_score 0 by design - are reported separately, not compared.
//
// Read-only. Prints session ids cut to 8 characters and never a user id.
//
//   npm run verify-mock-review

import { createClient } from "@supabase/supabase-js";
import { buildReview, correctIn } from "../src/lib/mock-review-grade";
import type {
  AnswerInput,
  ModuleDefInput,
  ModuleQuestionInput,
  QuestionKeyInput,
  SessionModuleInput,
} from "../src/lib/mock-review-grade";

process.loadEnvFile(".env.local");

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const PAGE = 1000;

// Supabase truncates an unbounded select at ~1000 rows without an error, so
// every read here pages - the same rule src/lib/supabase/fetch-all.ts enforces
// in the app.
async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function main() {
  const sessions = await all<{ id: string; status: string }>((from, to) =>
    supabase.from("mock_sessions").select("id, status").in("status", ["submitted", "expired"]).order("id").range(from, to)
  );
  const ids = sessions.map((s) => s.id);

  const [defs, mockQuestions] = await Promise.all([
    all<ModuleDefInput>((from, to) =>
      supabase.from("mock_modules").select("id, section, module_no, question_count").order("id").range(from, to)
    ),
    all<ModuleQuestionInput>((from, to) =>
      supabase
        .from("mock_questions")
        .select("mock_module_id, position, question_id")
        .order("mock_module_id")
        .order("position")
        .range(from, to)
    ),
  ]);

  const sessionModules: (SessionModuleInput & { session_id: string })[] = [];
  const answers: (AnswerInput & { session_id: string })[] = [];
  for (const batch of chunks(ids, 100)) {
    sessionModules.push(
      ...(await all<SessionModuleInput & { session_id: string }>((from, to) =>
        supabase
          .from("mock_session_modules")
          .select("session_id, seq, mock_module_id, submitted_at, raw_score, ended_by")
          .in("session_id", batch)
          .order("session_id")
          .order("seq")
          .range(from, to)
      ))
    );
    answers.push(
      ...(await all<AnswerInput & { session_id: string }>((from, to) =>
        supabase
          .from("mock_answers")
          .select("session_id, question_id, choice, marked_for_review")
          .in("session_id", batch)
          .order("session_id")
          .order("question_id")
          .range(from, to)
      ))
    );
  }

  const questionIds = [...new Set(mockQuestions.map((q) => q.question_id))];
  const keys: QuestionKeyInput[] = [];
  for (const batch of chunks(questionIds, 200)) {
    keys.push(
      ...(await all<QuestionKeyInput>((from, to) =>
        supabase
          .from("questions")
          .select("id, question_type, correct_answer, domain, skill, difficulty")
          .in("id", batch)
          .order("id")
          .range(from, to)
      )),
      // The questions that stand only in a book, under the names the bank uses.
      ...(await all<QuestionKeyInput>((from, to) =>
        supabase
          .from("book_own_questions")
          .select("id, question_type, correct_answer:answer, domain, skill, difficulty")
          .in("id", batch)
          .order("id")
          .range(from, to)
      ))
    );
  }

  const modulesBySession = new Map<string, SessionModuleInput[]>();
  for (const m of sessionModules) {
    const list = modulesBySession.get(m.session_id) ?? [];
    list.push(m);
    modulesBySession.set(m.session_id, list);
  }
  const answersBySession = new Map<string, AnswerInput[]>();
  for (const a of answers) {
    const list = answersBySession.get(a.session_id) ?? [];
    list.push(a);
    answersBySession.set(a.session_id, list);
  }

  let modulesCompared = 0;
  let modulesVoided = 0;
  let rowsGraded = 0;
  let emptyReviews = 0;
  const mismatches: string[] = [];
  const shortModules: string[] = [];

  for (const id of ids) {
    const review = buildReview({
      sessionModules: modulesBySession.get(id) ?? [],
      moduleDefs: defs,
      moduleQuestions: mockQuestions,
      answers: answersBySession.get(id) ?? [],
      keys,
      liveQuestionIds: new Set(),
    });
    if (review.rows.length === 0) emptyReviews += 1;
    rowsGraded += review.rows.length;
    for (const m of review.modules) {
      if (m.rows.length !== m.questionCount) {
        shortModules.push(`${id.slice(0, 8)} module ${m.seq}: ${m.rows.length} rows for ${m.questionCount} questions`);
      }
      if (m.voided) {
        modulesVoided += 1;
        continue;
      }
      modulesCompared += 1;
      const reproduced = correctIn(m);
      if (reproduced !== m.rawScore) {
        mismatches.push(`${id.slice(0, 8)} module ${m.seq}: review ${reproduced}, raw_score ${m.rawScore}`);
      }
    }
  }

  console.log(`finished attempts         ${ids.length}`);
  console.log(`questions graded          ${rowsGraded}`);
  console.log(`scored modules compared   ${modulesCompared}`);
  console.log(`voided modules (not compared, raw 0 by design)  ${modulesVoided}`);
  console.log(`attempts with nothing to review  ${emptyReviews}`);
  console.log(`modules short of rows     ${shortModules.length}`);
  for (const s of shortModules) console.log(`  ${s}`);
  console.log(`MISMATCHES                ${mismatches.length}`);
  for (const s of mismatches) console.log(`  ${s}`);

  if (mismatches.length > 0) process.exit(1);
  console.log("\nEvery scored module's review reproduces its stored raw score.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

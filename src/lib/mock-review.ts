import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { renderableHtml } from "@/lib/mathml";
import { getExamState, type FinishedModule } from "@/lib/mock-session";
import { liveExamQuestionIds } from "@/lib/exam-containment";
import type { ScoreEstimate } from "@/lib/score-estimate";
import type { RenderableQuestion } from "@/components/practice/QuestionBody";
import {
  buildReview,
  correctIn,
  type AnswerInput,
  type BuiltReview,
  type ModuleDefInput,
  type ModuleQuestionInput,
  type QuestionKeyInput,
  type ReviewRow,
  type SessionModuleInput,
} from "@/lib/mock-review-grade";

// THE MOCK REVIEW'S READS - the only place the answer key to a finished mock
// is ever loaded.
//
// The owner: students finish a mock and "are not able to review their
// mistakes". Until now nothing could - the results screen said "Per-question
// review for mocks is not here yet" - and 45 of 71 finished attempts on the
// live database carried no score at all (36 of them ended early by the
// three-strike focus rule), which is how a mock comes to look unsaved. The
// answers were in mock_answers the whole time. This file is what finally reads
// them back out.
//
// WHY "server-only" AND NOT "use server". In a "use server" module every
// exported async function is a public POST endpoint whose id ships in the
// browser bundle. A getMockReview there would be an answer key served to any
// caller holding a session id, with one user-id check between it and the
// world. A server-only module can be imported by a server component and by
// nothing else, so the key travels only as far as the page that renders it.
// tests/mock-review.test.ts pins this.
//
// ORDER OF OPERATIONS IS THE SECURITY MODEL:
//   1. the session is read filtered by the signed-in student's id (CLAUDE.md
//      rule 3). Somebody else's attempt and no attempt look identical.
//   2. getExamState() reconciles it - closing a module whose time ran out while
//      the student was away - and reports its phase. Only "complete" goes on.
//      An attempt whose clock is merely PAST is not finished: 30 in_progress
//      attempts on the live database are past expires_at, and the next request
//      moves each of them to its NEXT module rather than ending it.
//   3. only then is correct_answer read, and only for modules the student sat.
//   4. anything that is also on an exam they are sitting right now is withheld.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MockReview = BuiltReview & {
  sessionId: string;
  mockTitle: string;
  status: "submitted" | "expired";
  // When the attempt actually finished: the last module's submitted_at.
  // NOT mock_sessions.started_at, which is NULL on every finished row on the
  // live database - it holds the running module's clock and is cleared on
  // close (see the note on MockSessionRef in src/lib/mock-history.ts).
  finishedAt: string | null;
  // Banked by getExamState, write-once. Null for an attempt that did not run
  // all four modules - the estimate declines to guess from half an exam.
  estimate: ScoreEstimate | null;
  finished: FinishedModule[];
};

export type MockReviewResult =
  | { kind: "not_found" }
  | { kind: "in_progress" }
  | ({ kind: "ready" } & MockReview);

export async function getMockReview(sessionId: string): Promise<MockReviewResult> {
  // A malformed id would reach Postgres as "invalid input syntax for type
  // uuid" and surface as a server error. It is simply not an attempt.
  if (!UUID.test(sessionId)) return { kind: "not_found" };

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: own, error: ownErr } = await supabase
    .from("mock_sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (ownErr) throw ownErr;
  if (!own) return { kind: "not_found" };

  // getExamState filters by the same user again, reconciles, and banks the
  // score on the first view of a finished attempt - the one write this screen
  // is allowed to cause, and one the results screen already causes anyway.
  const state = await getExamState(sessionId);
  if (state.phase !== "complete" || state.status === "in_progress") return { kind: "in_progress" };

  // mock_session_modules carries no user_id. It is reached only through the
  // session id that has just been proved to be this student's.
  const { data: smRows, error: smErr } = await supabase
    .from("mock_session_modules")
    .select("seq, mock_module_id, submitted_at, raw_score, ended_by")
    .eq("session_id", sessionId)
    .order("seq");
  if (smErr) throw smErr;
  const sessionModules = (smRows ?? []) as SessionModuleInput[];

  // Only modules that were SAT. The questions of a Module 2 variant routing
  // did not choose, or of a module the attempt never reached, are not read at
  // all - not merely hidden.
  const satModuleIds = sessionModules.filter((m) => m.submitted_at !== null).map((m) => m.mock_module_id);

  const [defsRes, moduleQuestions, answers] = await Promise.all([
    satModuleIds.length === 0
      ? Promise.resolve({ data: [] as ModuleDefInput[], error: null })
      : supabase.from("mock_modules").select("id, section, module_no, question_count").in("id", satModuleIds),
    satModuleIds.length === 0
      ? Promise.resolve([] as ModuleQuestionInput[])
      : fetchAllRows<ModuleQuestionInput>((from, to) =>
          supabase
            .from("mock_questions")
            .select("mock_module_id, position, question_id")
            .in("mock_module_id", satModuleIds)
            .order("mock_module_id")
            .order("position")
            .range(from, to)
        ),
    fetchAllRows<AnswerInput>((from, to) =>
      supabase
        .from("mock_answers")
        .select("question_id, choice, marked_for_review")
        .eq("session_id", sessionId)
        .order("question_id")
        .range(from, to)
    ),
  ]);
  if (defsRes.error) throw defsRes.error;

  const questionIds = [...new Set(moduleQuestions.map((q) => q.question_id))];

  const [keys, live] = await Promise.all([
    questionIds.length === 0
      ? Promise.resolve([] as QuestionKeyInput[])
      : fetchAllRows<QuestionKeyInput>((from, to) =>
          supabase
            .from("questions")
            .select("id, question_type, correct_answer, domain, skill, difficulty")
            .in("id", questionIds)
            .order("id")
            .range(from, to)
        ),
    liveExamQuestionIds(supabase, userId, questionIds),
  ]);

  const built = buildReview({
    sessionModules,
    moduleDefs: (defsRes.data ?? []) as ModuleDefInput[],
    moduleQuestions,
    answers,
    keys,
    liveQuestionIds: live,
  });

  // THE ROWS MUST REPRODUCE THE SCORE. A scored module whose correct rows
  // disagree with its stored raw_score means the review and the result screen
  // are telling a student two different things about one exam. The stored
  // number is still the one printed - it is what the score was built from -
  // but the disagreement is shouted into the server log rather than smoothed
  // over, because it can only mean the grader or the answer rows changed
  // underneath a finished attempt. scripts/verify-mock-review.ts checks every
  // finished attempt on the database for this.
  for (const m of built.modules) {
    if (m.voided) continue;
    const reproduced = correctIn(m);
    if (reproduced !== m.rawScore) {
      console.warn(
        `[mock-review] session ${sessionId.slice(0, 8)} module ${m.seq}: rows give ${reproduced} correct, raw_score says ${m.rawScore}`
      );
    }
  }

  const finishedAt =
    sessionModules
      .map((m) => m.submitted_at)
      .filter((t): t is string => t !== null)
      .sort()
      .at(-1) ?? null;

  return {
    kind: "ready",
    ...built,
    sessionId,
    mockTitle: state.mockTitle,
    status: state.status,
    finishedAt,
    estimate: state.scoreEstimate,
    finished: state.finished,
  };
}

// ---------------------------------------------------------------------------
// One question, opened
// ---------------------------------------------------------------------------

export type ReviewQuestionDetail = {
  question: RenderableQuestion;
  // The official College Board explanation. NULL when the question is
  // withheld because it is also on an exam being sat right now.
  rationaleHtml: string | null;
  // The option labels exactly as the choices carry them, so the renderer's
  // exact-match comparison lights the right row. The grader compares
  // case-insensitively and a bank row whose correct_answer differs in case
  // from its label would otherwise be scored correct but drawn with no green
  // row.
  correctLabel: string | null;
  selectedLabel: string | null;
};

export type MockReviewQuestionResult =
  | { kind: "not_found" }
  | { kind: "in_progress" }
  | { kind: "ready"; review: MockReview; row: ReviewRow; detail: ReviewQuestionDetail };

export async function getMockReviewQuestion(
  sessionId: string,
  index: number
): Promise<MockReviewQuestionResult> {
  const review = await getMockReview(sessionId);
  if (review.kind !== "ready") return review;

  const row = review.rows.find((r) => r.index === index);
  if (!row) return { kind: "not_found" };

  const supabase = createServerSupabaseClient();

  // The row came from the grading above, which read only this student's sat
  // modules - so its question id is already known to belong to their attempt.
  // The explanation is not even SELECTED for a withheld question.
  const columns = row.withheld
    ? "id, section, question_type, stimulus_html, stem_html, choices"
    : "id, section, question_type, stimulus_html, stem_html, choices, rationale_html";
  const { data, error } = await supabase.from("questions").select(columns).eq("id", row.questionId).single();
  if (error) throw error;

  const q = data as unknown as {
    id: string;
    section: "rw" | "math";
    question_type: "mcq" | "spr";
    stimulus_html: string | null;
    stem_html: string;
    choices: { label: string; html: string }[] | null;
    rationale_html?: string | null;
  };

  // BUILT FIELD BY FIELD, never by spreading the stored choice object. A
  // future import that tucks is_correct or an explanation inside a choice
  // would otherwise ride straight into the browser.
  const choices = q.choices?.map((c) => ({ label: c.label, html: renderableHtml(c.html) })) ?? null;

  const matchLabel = (value: string | null): string | null => {
    if (!value || !choices) return null;
    const want = value.trim().toUpperCase();
    return choices.find((c) => c.label.trim().toUpperCase() === want)?.label ?? null;
  };

  const isMcq = q.question_type === "mcq";

  return {
    kind: "ready",
    review,
    row,
    detail: {
      question: {
        id: q.id,
        section: q.section,
        questionType: q.question_type,
        stimulusHtml: renderableHtml(q.stimulus_html),
        stemHtml: renderableHtml(q.stem_html),
        choices,
      },
      rationaleHtml: row.withheld ? null : renderableHtml(q.rationale_html ?? null),
      correctLabel: isMcq && !row.withheld ? matchLabel(row.correctAnswer) : null,
      selectedLabel: isMcq ? matchLabel(row.yourAnswer) : null,
    },
  };
}

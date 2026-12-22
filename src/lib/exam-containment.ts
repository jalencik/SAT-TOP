import type { createServerSupabaseClient } from "@/lib/supabase/server";
import { isExamLive, type ModuleTiming } from "@/lib/mock-liveness";

type Supabase = ReturnType<typeof createServerSupabaseClient>;

// WHY THIS IS ITS OWN FILE, and deliberately NOT a "use server" module.
//
// This guard is what stops practice mode handing a student the answer key to a
// mock exam they are sitting. It has to be callable from three "use server"
// modules - practice-session.ts (opening a question, and submitting an answer)
// and ai-explain.ts (the AI panel) - and a "use server" file may only export
// async functions, every one of which becomes a PUBLIC HTTP endpoint whose id
// ships in the browser bundle. Exporting the guard from one of those would
// publish the guard itself. src/lib/require-role.ts states the same reasoning
// for the same reason.
//
// The mock exam deliberately never sends correct_answer or rationale_html to
// the browser - that would be an answer key. But practice mode reads the same
// questions table and does send them, so without this guard a student could
// sit an exam, copy a question id out of the page, and look the answer up
// through practice mode in a second tab. The exam's careful exclusion is only
// worth anything if this door is closed too.
// WHAT COUNTS AS "IN A LIVE EXAM", and why status alone does not.
//
// `status = 'in_progress'` is not a statement about a student sitting an exam.
// It is set the instant a mock is OPENED (mock-session.ts inserts the session
// with the first module queued, before any clock starts) and it is only ever
// cleared by finishing. Tapping a mock to see what it looks like and pressing
// "Leave for now" therefore leaves a row that says in_progress for ever.
//
// Measured on the live database on 2026-09-06 - all 8 in_progress sessions,
// not a sample:
//
//   2 had never started a single module (opened, looked at, left)
//   6 had last been touched between 15.5 hours and 703.9 hours ago
//   0 had a module whose clock was still running
//
// Every one of those 8 was blocking its owner out of that mock's 147 bank
// questions in PRACTICE, permanently. 441 of the bank's 3,287 questions were
// locked this way, and the oldest lock was 29 days old. What the student saw
// was not an explanation - getQuestionWithAttempt rejects, and QuestionScreen
// renders its load-failure screen, which blames the connection and offers
// only "Try again". Trying again fails identically for ever.
//
// So the guard is scoped to what it was actually written to prevent: looking
// an answer up mid-sitting. It fires when
//
//   the exam has BEGUN            - some module has a started_at; a mock that
//                                   was opened and abandoned at the intro
//                                   screen has seen no question at all, and
//                                   blocking practice for it buys nothing -
//                                   a student who wanted to read ahead would
//                                   simply not open the mock first
//   AND it is still LIVE          - either a module's clock is still running,
//                                   or the exam was touched within
//                                   ABANDONED_AFTER_MS, which is the
//                                   between-modules case: no clock ticks
//                                   there, but the student is genuinely
//                                   mid-exam and may resume.
//
// 24 hours is deliberately generous against a 2h14m exam: a student who
// finishes Module 1 late at night and comes back in the morning is still
// sitting the same exam, and must not be handed its answer key. Past that,
// the attempt is abandoned by any honest reading, reconcile() will time it
// out the moment they do return, and their practice must work again.

// THE SINGLE-QUESTION FORM, kept because four of the five call sites open or
// answer exactly one question. It is a thin wrapper on purpose: two copies of
// this rule would drift, and the drift would be silent - one door quietly
// stops matching the others while every test still passes.
export async function assertNotInLiveExam(
  supabase: Supabase,
  userId: string,
  questionId: string
): Promise<void> {
  return assertNoneInLiveExam(supabase, userId, [questionId]);
}

// THE BATCH FORM.
//
// getSessionAnsweredResults takes an ARRAY of bank question ids from the caller
// and reports, for each, whether this student answered it correctly. It was the
// one door of the six that had no guard at all.
//
// Why that is an answer key: mock questions are drawn from public.questions, so
// a question in a student's live mock can be one they practised weeks ago.
// Mid-sitting they can ask this action about it and be told "you got this one
// right" - and anyone who remembers what they answered then has the answer now,
// without the exam screen ever sending correct_answer. Being a server action,
// "the practice UI would never request those ids" is not a defence; the
// endpoint takes whatever ids it is given.
//
// Batched rather than the single form in a loop: a practice sitting is up to 50
// questions and each single call costs three round trips, so a loop would be
// 150 queries on a screen a student is waiting for.
export async function assertNoneInLiveExam(
  supabase: Supabase,
  userId: string,
  questionIds: string[]
): Promise<void> {
  const blocked = await liveExamQuestionIds(supabase, userId, questionIds);
  if (blocked.size > 0) {
    // One message however many collided: naming WHICH id would itself tell a
    // student which of the questions they asked about is on their live exam.
    throw new Error(LIVE_EXAM_LOCK);
  }
}

const LIVE_EXAM_LOCK = "This question is part of a mock exam you have in progress.";

// Is this the refusal above, and not something that went wrong?
//
// getQuestionBundle asks. Next hides a thrown message from the browser in
// production, so a refusal that travelled as an error reached the practice
// screen looking exactly like a dropped connection - and reached the Errors
// page looking like a fault. 25 of the 44 errors open there on 2026-12-22 were
// this refusal, doing its job.
export function isLiveExamLock(error: unknown): boolean {
  return error instanceof Error && error.message === LIVE_EXAM_LOCK;
}

// WHICH of these questions may not be talked about - the same rule, reported
// instead of thrown.
//
// THROWING WAS RIGHT FOR ONE QUESTION AND WRONG FOR A BATCH, and getting that
// wrong took the practice screen down. getSessionAnsweredResults is awaited
// during the render of /app/question-bank/[section]/practice with the whole
// session's ids, so a guard that threw turned ONE overlapping question into the
// "This page did not load" screen for the entire sitting. Measured on the live
// database on 2026-09-08: a 25-question practice session, a 147-question live
// mock, ONE question in common, page dead. With 147 of 3,287 questions locked
// and sessions of 25, most sessions a student opens mid-mock contain at least
// one - so a guard about answer disclosure became a general practice outage.
//
// That is the exact failure mock-liveness.ts exists to prevent; its own note
// records 441 questions locked for a month behind a load-failure screen that
// blamed the student's connection.
//
// So a batch caller gets the set back and withholds only those. The student
// keeps the other twenty-four questions, and the one question on their exam
// tells them nothing.
export async function liveExamQuestionIds(
  supabase: Supabase,
  userId: string,
  questionIds: string[]
): Promise<Set<string>> {
  if (questionIds.length === 0) return new Set();
  return questionsOnMocks(supabase, await liveMockIds(supabase, userId), questionIds);
}

// THE TWO HALVES OF IT, for the one caller that has no ids yet: Start draws a
// practice set and asks which mocks are live in the same breath, and only then
// knows which questions to ask about. See drawPool in practice-session.ts.
//
// ONE TRIP EACH, and usually only the first. This runs every time a question
// opens and every time one is answered. It used to read the sessions, then
// their modules, then the mock's modules, then its questions - four trips, one
// after another, to a database an ocean away.

// The mocks this student is sitting right now. Nobody, nearly always.
export async function liveMockIds(supabase: Supabase, userId: string): Promise<string[]> {
  // !inner IS THE USER FILTER - do not drop it. mock_session_modules has no
  // user_id, so a row is this student's only through the session it belongs
  // to. On a plain embed the two filters would empty the embedded session and
  // still return every student's modules (CLAUDE.md non-negotiable #3).
  const { data, error } = await supabase
    .from("mock_session_modules")
    .select("session_id, started_at, submitted_at, expires_at, mock_sessions!inner(mock_id, user_id, status)")
    .eq("mock_sessions.user_id", userId)
    .eq("mock_sessions.status", "in_progress");
  if (error) throw error;

  // A session with no modules at all is not here, and isExamLive would have
  // said no to it anyway: nothing in it was ever started.
  const sessions = new Map<string, { mockId: string; modules: ModuleTiming[] }>();
  for (const row of (data ?? []) as unknown as Array<
    ModuleTiming & { session_id: string; mock_sessions: { mock_id: string } }
  >) {
    const session = sessions.get(row.session_id) ?? { mockId: row.mock_sessions.mock_id, modules: [] };
    session.modules.push(row);
    sessions.set(row.session_id, session);
  }
  const now = Date.now();
  return [...sessions.values()].filter((s) => isExamLive(s.modules, now)).map((s) => s.mockId);
}

// Which of these questions are on those mocks. Every one of them, not proof
// that there is one: the caller withholds exactly these. Bounded by the ids it
// was given, which is one practice sitting.
export async function questionsOnMocks(
  supabase: Supabase,
  mockIds: string[],
  questionIds: string[]
): Promise<Set<string>> {
  if (mockIds.length === 0 || questionIds.length === 0) return new Set();
  const { data, error } = await supabase
    .from("mock_questions")
    .select("question_id, mock_modules!inner(mock_id)")
    .in("question_id", questionIds)
    .in("mock_modules.mock_id", mockIds);
  if (error) throw error;
  return new Set((data ?? []).map((row) => row.question_id as string));
}

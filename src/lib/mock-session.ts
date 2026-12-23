"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isAnswerCorrect } from "@/lib/answer-check";
import { STRIKE_LIMIT } from "@/lib/strike-policy";
import { renderableHtml } from "@/lib/mathml";
import { pickLastFinished } from "@/lib/mock-history";
import { readOwnAnswerShape, readOwnMockKeys, readOwnMockQuestions } from "@/lib/mock-questions";
import { isBookOwnId } from "@/lib/book-own-id";
import { missingFirstModuleRow } from "@/lib/mock-liveness";
// A plain module, because this file may export nothing but async functions -
// see the header of mock-errors.ts.
import {
  MockSessionNotFoundError,
  isUuidShaped,
  normaliseExamAnswer,
  type AnswerShape,
  newerAnswerSaved,
  replayedPickTime,
} from "@/lib/mock-errors";
import {
  estimateScore,
  parseStoredEstimate,
  shouldBankEstimate,
  type Difficulty,
  type ItemResponse,
  type ItemStat,
  type ScoreEstimate,
} from "@/lib/score-estimate";

// The mock exam session runtime. Everything the exam does to the database
// happens in this file, on the server, so there is one place to look when a
// student says "it took my time" or "it lost my answer".
//
// The two rules that shape all of it:
//   1. The server owns the clock. The browser is told what time the server
//      thinks it is and when the module expires, and renders a countdown from
//      that. It never decides that time is up.
//   2. Every read and every write calls reconcile() first, so a module whose
//      time ran out while the student was disconnected is closed on the
//      server's authority the moment anything touches the session. (Saving
//      an answer runs it in two halves to save a round trip, both settled
//      before anything is written - see writeToOpenModule.)

type Supa = ReturnType<typeof createServerSupabaseClient>;

export type ExamSection = "rw" | "math";
export type ExamVariant = "base" | "easy" | "hard";

// awaiting_start = a module is queued but its clock has not been started.
// live           = a module is running and expiresAtMs is set.
// complete       = all four modules are done.
export type ExamPhase = "awaiting_start" | "live" | "complete";

// Everything the exam screen needs to draw a question - and nothing else.
// correct_answer, rationale_html and difficulty are deliberately absent:
// this object is serialised into the browser, where any of the three would
// be an answer key. Practice mode sends them; an exam must not.
export type ExamQuestion = {
  id: string;
  section: ExamSection;
  questionType: "mcq" | "spr";
  stimulusHtml: string | null;
  stemHtml: string;
  choices: { label: string; html: string }[] | null;
};

export type ExamModule = {
  seq: number;
  section: ExamSection;
  moduleNo: number;
  variant: ExamVariant;
  timeLimitSec: number;
  // How many questions this module HAS. Read from the module definition, not
  // from `questions.length`, because the instructions card needs the number
  // before the questions themselves are allowed to travel - see the comment on
  // startedModuleId below.
  questionCount: number;
  // EMPTY UNTIL THE CLOCK STARTS. See startedModuleId.
  questions: ExamQuestion[];
};

export type ExamAnswer = {
  questionId: string;
  choice: string | null;
  marked: boolean;
};

export type FinishedModule = {
  seq: number;
  section: ExamSection;
  moduleNo: number;
  variant: ExamVariant;
  rawScore: number;
  questionCount: number;
  endedBy: "student" | "timeout" | "violation" | null;
};

export type ExamState = {
  sessionId: string;
  mockTitle: string;
  status: "in_progress" | "submitted" | "expired";
  phase: ExamPhase;
  // The server's clock at the instant of this read, and when the running
  // module expires - both from the server. The browser subtracts one from the
  // other to get remaining time, then counts down with a monotonic timer. It
  // never reads the device clock, so changing the device clock does nothing.
  serverNowMs: number;
  expiresAtMs: number | null;
  module: ExamModule | null;
  answers: ExamAnswer[];
  finished: FinishedModule[];
  // Computed on the server, for a finished attempt only. It used to be worked
  // out in the results component from raw scores alone; the estimate now needs
  // per-item difficulty calibrated against real student responses, which is a
  // database read and cannot happen in a component that also renders in the
  // browser. Null while an attempt is still running, and null whenever the
  // estimate declines to guess - see estimateScore.
  scoreEstimate: ScoreEstimate | null;
  // The owner unpublished this mock while the attempt sat between modules -
  // see withdrawnBetweenModules. Only ever true in the awaiting_start phase: a
  // running module is never interrupted by it, and a finished attempt's
  // results are never withheld by it.
  withdrawn: boolean;
  // Focus-mode strikes already charged against the LIVE module, read from the
  // server. This is what makes a reload cost a student their strikes instead
  // of clearing them: the browser renders this number, it does not own it.
  // Zero when no module is live.
  strikeCount: number;
};

export type SaveResult = { saved: boolean; reason?: "module_closed" | "not_in_module" };

export type MockListItem = {
  id: string;
  title: string;
  sessionId: string | null;
  sessionStatus: "in_progress" | "submitted" | "expired" | null;
  // True when the surfaced attempt FINISHED short of four modules because a
  // focus-mode violation ended it - which only the rule before 2026-09-30
  // could do. A voided module no longer ends an attempt, so an attempt that
  // merely contains one is not flagged. Derived from mock_session_modules, so
  // no new column and no new mock_sessions.status value was needed.
  endedEarlyByFocus: boolean;
  // The student's most recent FINISHED attempt at this mock, chosen separately
  // from sessionId above. sessionId answers "what does the button do", and an
  // unfinished attempt wins it so Resume is never hidden. This answers "is
  // there a result to read", and a retake must not bury the score of the exam
  // it is a retake OF - see pickLastFinished.
  lastResultSessionId: string | null;
  // What that finished attempt scored, on the 400-1600 scale: the number its own
  // results screen shows. Null when that screen has none to show - an attempt
  // that ended before its fourth module, or one whose result nobody has opened.
  lastScore: number | null;
  lastFinishedAt: string | null;
  // 1 to 4, in an attempt that is still open: the module being sat, or the one
  // that waits for Start.
  currentModule: number | null;
};

// The four modules a student sits, in order. A mock defines six (Module 2
// exists in both an easy and a hard build); routing picks one of each pair.
const MODULE_ORDER = [
  { section: "rw", moduleNo: 1 },
  { section: "rw", moduleNo: 2 },
  { section: "math", moduleNo: 1 },
  { section: "math", moduleNo: 2 },
] as const;

type OrderEntry = (typeof MODULE_ORDER)[number];

// Adaptive routing threshold.
//
// College Board documents that the second module is "either (on average)
// higher difficulty or lower difficulty ... based on how they perform in the
// first module" (Assessment Framework for the Digital SAT Suite) but has never
// published the cut point or even whether it is a raw score or an IRT ability
// estimate. Test-prep reverse-engineering of Bluebook converges on roughly two
// thirds correct - 18 of 27 in R&W, 15 of 22 in Math - and ceil(2/3) reproduces
// both of those exactly, so there is one number here rather than one per
// section.
//
// A raw count is defensible here specifically because generate-mock.ts builds
// every Module 1 as the 'base' variant, an even third each of easy, medium and
// hard. Every student sees the same difficulty mix, so counting correct answers
// ranks them the same way a difficulty-weighted score would.
//
// Retune routing by changing this one number.
const HARD_MODULE_RATIO = 2 / 3;

function hardModuleThreshold(questionCount: number): number {
  return Math.ceil(questionCount * HARD_MODULE_RATIO);
}

type SessionRow = {
  id: string;
  user_id: string;
  mock_id: string;
  started_at: string | null;
  expires_at: string | null;
  current_module_id: string | null;
  status: "in_progress" | "submitted" | "expired";
};

type ModuleRow = {
  id: string;
  mock_id: string;
  section: ExamSection;
  module_no: number;
  variant: ExamVariant;
  time_limit_sec: number;
  question_count: number;
};

type SessionModuleRow = {
  seq: number;
  mock_module_id: string;
  submitted_at: string | null;
  raw_score: number | null;
  ended_by: "student" | "timeout" | "violation" | null;
  // Focus-mode strikes charged against this module, counted on the server.
  // See migration 20260906140000 for why the browser cannot own this number.
  violation_count: number;
};

const SESSION_COLUMNS = "id, user_id, mock_id, started_at, expires_at, current_module_id, status";
const MODULE_COLUMNS = "id, mock_id, section, module_no, variant, time_limit_sec, question_count";

// CLAUDE.md non-negotiable #3: every read of user data filters by the
// signed-in user's id. It happens here so no caller can forget - a session id
// guessed or copied from another student resolves to nothing.
//
// "NOTHING" IS A TYPED ERROR, NOT A SENTENCE. The exam page turns exactly this
// error into a 404 and lets every other failure reach the retry screen in
// src/app/app/error.tsx - see MockSessionNotFoundError for why a dropped
// connection must never read to a student as "your mock is gone".
//
// An id that is not a uuid gets the same answer without a round trip. It can
// never name a session, and sending it to Postgres would come back as error
// 22P02 - which, now that errors are no longer swallowed, would show a student
// who mistyped the URL "something broke on our side" instead of a 404.
async function readSession(supabase: Supa, sessionId: string, userId: string): Promise<SessionRow> {
  if (!isUuidShaped(sessionId)) throw new MockSessionNotFoundError();
  const { data, error } = await supabase
    .from("mock_sessions")
    .select(SESSION_COLUMNS)
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new MockSessionNotFoundError();
  return data as SessionRow;
}

async function readModule(supabase: Supa, moduleId: string): Promise<ModuleRow> {
  const { data, error } = await supabase
    .from("mock_modules")
    .select(MODULE_COLUMNS)
    .eq("id", moduleId)
    .single();
  if (error) throw error;
  return data as ModuleRow;
}

// 27 rows for R&W, 22 for Math. Paged anyway: Supabase truncates unbounded
// selects at ~1000 rows without erroring, and this codebase has already been
// bitten by that once, so nothing here is allowed to assume a query is small.
async function moduleQuestionIds(supabase: Supa, moduleId: string): Promise<string[]> {
  const rows = await fetchAllRows<{ position: number; question_id: string }>((from, to) =>
    supabase
      .from("mock_questions")
      .select("position, question_id")
      .eq("mock_module_id", moduleId)
      .order("position")
      .range(from, to)
  );
  return rows.map((r) => r.question_id);
}

// Puts back the first module's row of an attempt that has none (see
// missingFirstModuleRow). Ignore-duplicates, the same write Start makes, so a
// row that appeared in the meantime is left alone. Says whether it wrote.
async function addMissingFirstModule(supabase: Supa, session: SessionRow, moduleRowCount: number): Promise<boolean> {
  const row = missingFirstModuleRow(session, moduleRowCount);
  if (!row) return false;
  const { error } = await supabase
    .from("mock_session_modules")
    .upsert(row, { onConflict: "session_id,seq", ignoreDuplicates: true });
  if (error) throw error;
  return true;
}

// At most four rows - one per module the student sits.
async function readSessionModules(supabase: Supa, sessionId: string): Promise<SessionModuleRow[]> {
  const { data, error } = await supabase
    .from("mock_session_modules")
    .select("seq, mock_module_id, submitted_at, raw_score, ended_by, violation_count")
    .eq("session_id", sessionId)
    .order("seq");
  if (error) throw error;
  return (data ?? []) as SessionModuleRow[];
}

// At most four ids.
async function readModuleDefs(supabase: Supa, ids: string[]): Promise<Map<string, ModuleRow>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.from("mock_modules").select(MODULE_COLUMNS).in("id", ids);
  if (error) throw error;
  return new Map(((data ?? []) as ModuleRow[]).map((m) => [m.id, m]));
}

// Every module definition of one mock - at most six rows, because
// 20260906260000 makes each (section, module_no, variant) slot unique. Read
// when the session's module ids are not known yet: Start uses it to learn the
// queued module's time limit AND every finished module's definition in the
// one wave before the clock starts, so nothing about definitions is left to
// fetch after it. Configuration, not student data, so there is no user to
// filter by.
async function readMockModuleDefs(supabase: Supa, mockId: string): Promise<Map<string, ModuleRow>> {
  const { data, error } = await supabase.from("mock_modules").select(MODULE_COLUMNS).eq("mock_id", mockId);
  if (error) throw error;
  return new Map(((data ?? []) as ModuleRow[]).map((m) => [m.id, m]));
}

// Loads a whole module's questions in one request - 27 for R&W, 22 for Math.
// On a slow mobile connection one response beats 27 round trips, and once it
// has landed the student can move between questions with no network at all,
// which is the difference between a dropped connection being an annoyance and
// it being the end of the attempt.
async function readExamQuestions(supabase: Supa, questionIds: string[]): Promise<ExamQuestion[]> {
  if (questionIds.length === 0) return [];
  type Row = {
    id: string;
    section: ExamSection;
    question_type: "mcq" | "spr";
    stimulus_html: string | null;
    stem_html: string;
    choices: { label: string; html: string }[] | null;
  };
  const [rows, ownRows] = await Promise.all([
    fetchAllRows<Row>((from, to) =>
      supabase
        .from("questions")
        .select("id, section, question_type, stimulus_html, stem_html, choices")
        .in("id", questionIds)
        .range(from, to)
    ),
    readOwnMockQuestions(supabase, questionIds),
  ]);
  const byId = new Map<string, Row>([...rows, ...ownRows].map((r) => [r.id, r]));
  // .in() returns rows in whatever order Postgres likes. Exam order is
  // mock_questions.position, so re-order by the ids we asked for.
  return questionIds
    .map((id) => byId.get(id))
    .filter((r): r is Row => r != null)
    .map((r) => ({
      id: r.id,
      section: r.section,
      questionType: r.question_type,
      // See practice-session.ts's note and src/lib/mathml.ts: <mfenced> is
      // expanded here rather than stored, so the exam shows the equation the
      // question actually asks. This matters more here than anywhere else -
      // a mock is scored, and a student cannot be marked wrong for correctly
      // solving what was on their screen.
      stimulusHtml: renderableHtml(r.stimulus_html),
      stemHtml: renderableHtml(r.stem_html),
      // BUILT FIELD BY FIELD, NEVER SPREAD. This object is serialised into
      // the browser mid-exam. `{ ...c }` copied whatever the stored choice
      // object held, so the day an importer adds is_correct or an explanation
      // inside choices - a perfectly natural thing for an importer to do - the
      // live exam would ship the answer key to every student sitting it, and
      // no check anywhere would notice. Naming the two fields the screen draws
      // makes anything new in the column stay on the server by default.
      choices: r.choices?.map((c) => ({ label: c.label, html: renderableHtml(c.html) })) ?? null,
    }));
}

async function readAnswers(supabase: Supa, sessionId: string, questionIds: string[]): Promise<ExamAnswer[]> {
  if (questionIds.length === 0) return [];
  const rows = await fetchAllRows<{
    question_id: string;
    choice: string | null;
    marked_for_review: boolean;
  }>((from, to) =>
    supabase
      .from("mock_answers")
      .select("question_id, choice, marked_for_review")
      .eq("session_id", sessionId)
      .in("question_id", questionIds)
      .range(from, to)
  );
  return rows.map((r) => ({ questionId: r.question_id, choice: r.choice, marked: r.marked_for_review }));
}

// Scores a module by comparing saved answers against the bank. Runs only on
// the server; the correct answers never leave it.
async function scoreModule(supabase: Supa, sessionId: string, questionIds: string[]): Promise<number> {
  if (questionIds.length === 0) return 0;
  const [answers, bankKeys, ownKeys] = await Promise.all([
    fetchAllRows<{ question_id: string; choice: string | null }>((from, to) =>
      supabase
        .from("mock_answers")
        .select("question_id, choice")
        .eq("session_id", sessionId)
        .in("question_id", questionIds)
        .range(from, to)
    ),
    fetchAllRows<{ id: string; question_type: "mcq" | "spr"; correct_answer: string }>((from, to) =>
      supabase
        .from("questions")
        .select("id, question_type, correct_answer")
        .in("id", questionIds)
        .range(from, to)
    ),
    readOwnMockKeys(supabase, questionIds),
  ]);
  const keyById = new Map([...bankKeys, ...ownKeys].map((k) => [k.id, k]));
  let correct = 0;
  for (const answer of answers) {
    if (!answer.choice) continue;
    const key = keyById.get(answer.question_id);
    if (key && isAnswerCorrect(key.question_type, answer.choice, key.correct_answer)) correct++;
  }
  return correct;
}

// Closes the module that is currently open, scores it, and either routes to
// the next module or ends the session.
//
// Safe to call twice, from two tabs, at the same moment: closing the module is
// a conditional update guarded on submitted_at still being null, so exactly one
// caller wins and owns the routing decision. The loser re-reads and sees the
// same outcome.
//
// Also safe to call again after THIS SAME call was interrupted midway - and on
// a slow mobile connection, the two writes below (close the module, then
// advance the session to the next one) are far apart enough in wall-clock time
// that a dropped connection between them is a real scenario, not a
// hypothetical one. If it happens, the module is closed but the session is
// still pointing at it: closed.length === 0 on the retry looks identical to
// "a concurrent tab already finished the whole job", but is not the same
// thing, and treating it as the same thing left a session permanently stuck
// on a closed module with no way to ever advance. Distinguish the two by
// checking whether current_module_id has actually moved past this module
// before accepting "someone else finished this" as the answer.
async function finalizeCurrentModule(
  supabase: Supa,
  session: SessionRow,
  endedBy: "student" | "timeout" | "violation"
): Promise<SessionRow> {
  const moduleId = session.current_module_id;
  if (!moduleId) return session;

  const questionIds = await moduleQuestionIds(supabase, moduleId);
  // WHAT THE STUDENT ACTUALLY ANSWERED, and what the module is SCORED at. The
  // two are the same number except for a module ended by the three-strike
  // focus rule, which scores 0 whatever was answered - the owner's rule, since
  // 2026-09-30: "make it just zero the module". The answers themselves are
  // kept (and shown in the review); only the score is zeroed.
  //
  // answeredScore is still worked out for a voided module, because it is what
  // chooses the next module - see routingScore below.
  const answeredScore = await scoreModule(supabase, session.id, questionIds);
  const rawScore = endedBy === "violation" ? 0 : answeredScore;
  const closedAt = new Date().toISOString();

  const { data: closed, error: closeErr } = await supabase
    .from("mock_session_modules")
    .update({ submitted_at: closedAt, raw_score: rawScore, ended_by: endedBy })
    .eq("session_id", session.id)
    .eq("mock_module_id", moduleId)
    .is("submitted_at", null)
    .select("seq, ended_by, raw_score");
  if (closeErr) throw closeErr;

  let seq: number;
  // The PERSISTED ended_by, not the argument. On the interrupted-retry path
  // below, reconcile() calls back in with "timeout" for a module that was
  // already closed as a violation - branching on the argument would quietly
  // relabel an ejection as a clean time-out and resume the routing this whole
  // change exists to prevent.
  let rowEndedBy: string | null;
  // AND THE PERSISTED SCORE, for exactly the same reason.
  //
  // rawScore above is this call's local value, forced to 0 for a violation.
  // On the already-closed branch the module was scored and banked by an
  // earlier call, and that stored number - not this one - is what the next
  // module has to be chosen from. Without this, a Module 1 closed at 24/27 by
  // a call that then died before advancing routes the student onto the EASY
  // Module 2 on a phantom 0, capping the section. ExamResults shows the true
  // 24, so nothing on screen reveals the mis-route.
  let routingScore: number;
  type ClosedRow = { seq: number; ended_by: string | null; raw_score: number | null };
  if (closed && closed.length > 0) {
    seq = (closed[0] as ClosedRow).seq;
    rowEndedBy = (closed[0] as ClosedRow).ended_by;
    // Routed on what was answered, NOT on the stored score. For a normal close
    // they are equal. For a voided module the stored score is a forced 0, and
    // routing on it would send every student voided in Module 1 to the EASY
    // Module 2 - a second, invisible penalty on a module they sit honestly,
    // which is more than "just zero the module". A student voided in the first
    // minutes has answered little and routes easy anyway; one voided at the
    // end of a Module 1 they had aced keeps the Module 2 they earned.
    routingScore = answeredScore;
  } else {
    const fresh = await readSession(supabase, session.id, session.user_id);
    // The session already moved on (or ended) - a concurrent caller really
    // did finish the whole job, and their decision stands.
    if (fresh.current_module_id !== moduleId) return fresh;
    // Still pointing at the module we just found already closed: the earlier
    // attempt that closed it never got to advance the session. Resume from
    // its seq instead of leaving the exam stuck here.
    const { data: existing, error: existingErr } = await supabase
      .from("mock_session_modules")
      .select("seq, ended_by, raw_score")
      .eq("session_id", session.id)
      .eq("mock_module_id", moduleId)
      .maybeSingle();
    if (existingErr) throw existingErr;
    if (!existing) {
      // No row for this module at all: an attempt whose Start lost its second
      // write. Put the row back and close the module properly. Only ever with
      // no rows at all, so this runs once and cannot loop.
      const rows = await readSessionModules(supabase, session.id);
      if (await addMissingFirstModule(supabase, fresh, rows.length)) {
        return finalizeCurrentModule(supabase, fresh, endedBy);
      }
      throw new Error("The module being closed has no row in this attempt.");
    }
    seq = (existing as ClosedRow).seq;
    rowEndedBy = (existing as ClosedRow).ended_by;
    // The persisted score for a normal close (see above). For a voided module
    // the persisted 0 is a penalty, not a measurement, so the routing number is
    // the answered count - worked out again here, from the same saved answers.
    // A closed module refuses new writes (writeToOpenModule), so this is the
    // same count the first call saw, barring an upsert already in flight at the
    // instant of closing.
    routingScore =
      rowEndedBy === "violation" ? answeredScore : ((existing as ClosedRow).raw_score ?? 0);
  }

  // MODULE_ORDER is 0-based and seq is 1-based, so MODULE_ORDER[seq] is the
  // module AFTER the one just closed. Past the end means the exam is over.
  //
  // A VOIDED MODULE NO LONGER ENDS THE EXAM. From 2026-09-06 to 2026-09-30 a
  // third focus-mode strike ended the whole attempt, and 36 of 71 finished
  // attempts on the live database stopped in Module 1, 2 or 3 that way - one
  // student nine times over, seven within 18 minutes, which reads as a phone
  // setting the rule off rather than as cheating. The owner decided: "make it
  // just zero the module". So a violation closes its module at 0 and the
  // student carries on to the next one exactly as after a Submit.
  //
  // The two problems that first made an ejection end the attempt are dealt
  // with separately now, not by ending it:
  //   - "it skipped the module I was working on" - the exam screen now says
  //     plainly that the module was ended and scores zero, and waits for the
  //     student to continue, instead of dropping them onto module N+1;
  //   - the forced 0 feeding the adaptive router - routingScore above is the
  //     answered count, never the penalty.
  const next: OrderEntry | undefined = MODULE_ORDER[seq];

  if (!next) {
    const { data: ended, error } = await supabase
      .from("mock_sessions")
      .update({
        // 'expired' and 'submitted' both mean finished. They record whether the
        // student pressed submit on the last module or ran out of time on it.
        status: rowEndedBy === "timeout" ? "expired" : "submitted",
        current_module_id: null,
        started_at: null,
        expires_at: null,
      })
      .eq("id", session.id)
      .eq("user_id", session.user_id)
      .eq("status", "in_progress")
      .select(SESSION_COLUMNS);
    if (error) throw error;
    // THE ROW COMES BACK WITH THE UPDATE, so nobody reads it again to learn
    // what was just written into it - see sessionAfterUpdate.
    return sessionAfterUpdate(supabase, session, ended);
  }

  // Adaptive routing. Module 2 always directly follows Module 1 of the same
  // section, so the score just computed is always the score to route on.
  // Module 1 is always 'base' - identical for every student.
  const variant: ExamVariant =
    next.moduleNo === 1
      ? "base"
      : routingScore >= hardModuleThreshold(questionIds.length)
        ? "hard"
        : "easy";

  const { data: nextModule, error: nextErr } = await supabase
    .from("mock_modules")
    .select("id")
    .eq("mock_id", session.mock_id)
    .eq("section", next.section)
    .eq("module_no", next.moduleNo)
    .eq("variant", variant)
    .single();
  if (nextErr) throw nextErr;
  const nextModuleId = (nextModule as { id: string }).id;

  const { error: queueErr } = await supabase
    .from("mock_session_modules")
    .upsert(
      { session_id: session.id, mock_module_id: nextModuleId, seq: seq + 1 },
      { onConflict: "session_id,seq", ignoreDuplicates: true }
    );
  if (queueErr) throw queueErr;

  // started_at and expires_at go null: the next module's clock does not start
  // until the student presses Start. A student who was offline when time ran
  // out does not come back to find the next module already draining away.
  const { data: advanced, error: advanceErr } = await supabase
    .from("mock_sessions")
    .update({ current_module_id: nextModuleId, started_at: null, expires_at: null })
    .eq("id", session.id)
    .eq("user_id", session.user_id)
    .eq("current_module_id", moduleId)
    .eq("status", "in_progress")
    .select(SESSION_COLUMNS);
  if (advanceErr) throw advanceErr;

  return sessionAfterUpdate(supabase, session, advanced);
}

// The session row a guarded update just wrote, or - when the guard matched
// nothing - the row as it stands now.
//
// Both status updates in finalizeCurrentModule return the row they wrote, in
// the same round trip as the write. Submit used to write it and then read it
// back twice: once at the end of finalizeCurrentModule, and again at the top
// of getExamState. That was two of the ~13 sequential hops behind the
// "Submitting your answers" screen, which a student sits through four times
// per mock.
//
// ZERO ROWS IS NOT AN ERROR, AND IT IS STILL READ. It means the guard
// (current_module_id / status still as this call found them) did not hold:
// another tab, or a retry of an interrupted call, got there first. Their
// outcome is the one to report, and the only way to know it is to look.
async function sessionAfterUpdate(supabase: Supa, session: SessionRow, rows: unknown[] | null): Promise<SessionRow> {
  const written = rows?.[0] as SessionRow | undefined;
  return written ?? readSession(supabase, session.id, session.user_id);
}

// Check-and-expire: the answer to "what happens when time runs out and the
// student is not connected?".
//
// Called at the top of every read and every write. Nothing schedules this and
// nothing polls - the outcome is already determined by expires_at the instant
// it passes, and this is where the database is brought into line with it.
//
// Only one module has a clock at a time, and the next module's clock does not
// start on its own, so at most one module can ever be overdue here.
async function reconcile(supabase: Supa, session: SessionRow): Promise<SessionRow> {
  if (session.status !== "in_progress") return session;
  if (!session.expires_at) return session;

  // THE STRIKE LIMIT IS ENFORCED HERE, not by the browser asking nicely.
  //
  // Making violation_count durable was only half the job, and the half that
  // does not bind on its own. Until this check existed the count survived a
  // reload but nothing on the server ever read it: the decision to end a
  // module lived entirely in one client-initiated call to
  // terminateModuleForViolations, so a student who blocked that single POST -
  // devtools, an offline blip, a content blocker - kept the whole module. The
  // durable count made that no harder.
  //
  // reconcile runs at the top of every read and every write of a live module,
  // so a struck-out module is now closed by the next thing the student does,
  // whatever their browser believes or was prevented from sending.
  const struckOut = await liveModuleIsStruckOut(supabase, session);
  if (struckOut) return finalizeCurrentModule(supabase, session, "violation");

  if (Date.now() <= Date.parse(session.expires_at)) return session;
  return finalizeCurrentModule(supabase, session, "timeout");
}

// Has the live module already collected the full three strikes?
//
// Reads the same row mock_charge_violation increments. Failing OPEN on a read
// error is deliberate: a transient database hiccup must not end a student's
// exam. The count does not go away, so the next read enforces it.
async function liveModuleIsStruckOut(supabase: Supa, session: SessionRow): Promise<boolean> {
  if (!session.current_module_id) return false;
  const { data, error } = await supabase
    .from("mock_session_modules")
    .select("violation_count")
    .eq("session_id", session.id)
    .eq("mock_module_id", session.current_module_id)
    .is("submitted_at", null)
    .maybeSingle();
  if (error || !data) return false;
  return (data.violation_count ?? 0) >= STRIKE_LIMIT;
}

// The mock was taken back to draft while this attempt was under way.
//
// Measured behaviour before this existed: listMocks() filters on status, but
// that only hides the CARD. The exam lives at a plain /app/mocks/<sessionId>
// URL, so a student holding that link kept being served the withdrawn mock's
// questions from getExamState and could still start its next module - the same
// "hidden UI is not authorization" hole commit 12871d4 closed in
// startOrResumeSession's create path, one layer further in.
//
// The line is drawn at the MODULE BOUNDARY and nowhere else, because that is
// the only moment in an attempt when nothing is in flight: expires_at null on
// an in_progress session means no clock is running and every answer already
// given belongs to a module that is closed and scored. So a module already
// running is deliberately left alone - it can be answered, resynced and
// submitted exactly as before - while the module AFTER it cannot be started
// and its questions are never sent. Cutting here destroys zero student work.
//
// Nothing is closed, expired or scored here. The attempt is PARKED, not ended,
// so republishing hands it straight back where it stopped. Unpublish is a
// single un-confirmed click in MockEditor (Delete is the one that asks first)
// and the usual reason to press it is "an item is wrong - fix it and put it
// back". Ending the attempt would make a ten-minute repair cost a student
// their whole exam, and deleteMock already refuses to take an attempt down
// with a mock (error 23503).
//
// The trade-off, stated rather than hidden: a student mid-module on a mock
// pulled BECAUSE an item is broken will finish that module and be scored on
// the broken item. That is unavoidable - those questions are already on their
// screen, and there is no re-score tool, so freezing them would not repair the
// score either, it would only additionally destroy the modules they had
// already completed.
//
// Takes the status rather than reading it, so each caller supplies it from a
// read it was already making and nobody pays a round trip for it.
function withdrawnBetweenModules(mockStatus: string, session: SessionRow): boolean {
  return mockStatus !== "published" && session.status === "in_progress" && !session.expires_at;
}

// The single read path for the exam screen. Everything the client knows about
// the session comes from here, already reconciled.
// Everything the score estimate needs that raw scores alone cannot supply:
// which questions were on the exam, whether each was answered correctly, how
// hard each one is labelled, and how students on this platform have actually
// performed on it.
//
// Only called for a FINISHED attempt, from the results screen, where three
// extra reads cost nothing anyone is waiting on. Every question in the
// submitted modules is included, answered or not - an unanswered question is
// scored as wrong on the real test, and dropping it would quietly shorten the
// exam and flatter the ability fit.
// THE SCORE A STUDENT WAS FIRST SHOWN, READ BACK.
//
// Deliberately NOT part of SESSION_COLUMNS. Adding score_estimate there would
// put it in the select that EVERY session read performs, so until the
// migration is applied by hand PostgREST would answer "column does not exist"
// and every mock on the site - running exams included - would fail. Read
// separately and softly instead: any error at all means "nothing banked", the
// estimate is computed the way it always was, and the site behaves exactly as
// it did before the migration lands.
//
// Filtered by user_id, like every other read of student data here.
async function readBankedEstimate(
  supabase: Supa,
  sessionId: string,
  userId: string
): Promise<ScoreEstimate | null> {
  const { data, error } = await supabase
    .from("mock_sessions")
    .select("score_estimate")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return parseStoredEstimate((data as { score_estimate: unknown }).score_estimate);
}

// WRITE-ONCE. The .is(...) guard is the whole point: two tabs opening the
// results at the same instant each compute an estimate, and exactly one of
// them is banked. The loser shows its own number for that single render and
// agrees with the winner from the next read onwards.
//
// A failure here is swallowed on purpose. The student is looking at a correct
// score right now; the only cost of not banking it is that the next view
// computes it again, which is what happened on every view before this existed.
// Throwing would replace a working results screen with an error page.
async function bankEstimate(
  supabase: Supa,
  sessionId: string,
  userId: string,
  estimate: ScoreEstimate
): Promise<void> {
  await supabase
    .from("mock_sessions")
    .update({ score_estimate: estimate, scored_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .is("score_estimate", null);
}

// Banked score first, computed score only if there is nothing banked.
//
// This also makes the common case CHEAPER, not more expensive: a revisited
// result now costs one small read instead of the three wide ones
// readScoreInputs needs.
async function resolveScoreEstimate(
  supabase: Supa,
  sessionId: string,
  userId: string,
  sessionModules: SessionModuleRow[],
  finished: FinishedModule[]
): Promise<ScoreEstimate | null> {
  const banked = await readBankedEstimate(supabase, sessionId, userId);
  if (banked) return banked;

  // AN ATTEMPT SHORT OF FOUR MODULES HAS NO ESTIMATE, SO DO NOT GO LOOKING.
  //
  // estimateScore refuses any attempt missing one of the four modules, and a
  // refusal is never banked, so these attempts were never going to have
  // anything stored above. Yet every view of their results that goes through
  // getExamState - the results screen and Score details - ran readScoreInputs
  // again (three reads and an aggregate over every student's answers) only to
  // arrive at that same null. (Stepping through single review questions never
  // did: that page takes its own short road in mock-review.ts and skips
  // getExamState.) The old focus rule left many such attempts: 36 of the 71
  // finished on the live database. tests/mock-engine-hops.test.ts
  // pins the refusal this relies on; if estimateScore ever learns to estimate
  // a partial attempt, that test fails and this line has to go.
  //
  // A FAILED calibration read is deliberately NOT short-cut the same way: that
  // estimate is shown and left unbanked so the next view can try again.
  if (!sitsAllFourModules(finished)) return null;

  const { estimate, calibrationHealthy } = await readScoreInputs(supabase, sessionId, sessionModules, finished);
  // Shown either way; banked only when it is solid enough to be permanent.
  // shouldBankEstimate refuses a null estimate (estimateScore declining to
  // guess) and refuses one computed without calibration. Both refusals are
  // self-healing: nothing is written, so the next view recomputes.
  if (shouldBankEstimate(estimate, calibrationHealthy) && estimate) {
    await bankEstimate(supabase, sessionId, userId, estimate);
  }
  return estimate;
}

// Does the attempt include a finished module for every slot in MODULE_ORDER?
// The same four estimateScore requires before it will estimate anything.
function sitsAllFourModules(finished: FinishedModule[]): boolean {
  return MODULE_ORDER.every((slot) =>
    finished.some((m) => m.section === slot.section && m.moduleNo === slot.moduleNo)
  );
}

type ComputedScore = {
  estimate: ScoreEstimate | null;
  // Did the calibration input actually arrive? An estimate computed WITHOUT it
  // is still shown - it is the same label-only fallback estimateScore was
  // designed around - but it must not be banked, because banking makes it
  // permanent. See shouldBankEstimate.
  calibrationHealthy: boolean;
};

async function readScoreInputs(
  supabase: Supa,
  sessionId: string,
  sessionModules: SessionModuleRow[],
  finished: FinishedModule[]
): Promise<ComputedScore> {
  const submittedModuleIds = sessionModules.filter((m) => m.submitted_at !== null).map((m) => m.mock_module_id);
  if (submittedModuleIds.length === 0) return { estimate: null, calibrationHealthy: false };

  // A VIOLATION-ENDED MODULE SCORED 0, AND THE ESTIMATE HAS TO SAY SO TOO.
  //
  // finalizeCurrentModule forces raw_score to 0 for a violation, and the
  // academic-integrity screen tells the student "none of its progress was
  // recorded". This function used to re-grade every saved answer out of
  // mock_answers without consulting ended_by, so those answers counted in
  // full towards the estimated score - the module row read 0/22 with an
  // estimate beside it computed as though 20 of them were right.
  //
  // Only reachable when the ejection lands on the LAST module: any earlier
  // violation ends the attempt with modules missing, and estimateScore
  // returns null rather than guessing. That is why it survived - it needs the
  // one ordering where both numbers are on screen at once to contradict
  // each other.
  const voidedModuleIds = new Set(
    sessionModules.filter((m) => m.ended_by === "violation").map((m) => m.mock_module_id)
  );

  const questionRows = await fetchAllRows<{ question_id: string; mock_module_id: string }>((from, to) =>
    supabase
      .from("mock_questions")
      .select("question_id, mock_module_id")
      .in("mock_module_id", submittedModuleIds)
      .range(from, to)
  );
  const questionIds = [...new Set(questionRows.map((r) => r.question_id))];
  if (questionIds.length === 0) return { estimate: null, calibrationHealthy: false };
  const voidedQuestions = new Set(
    questionRows.filter((r) => voidedModuleIds.has(r.mock_module_id)).map((r) => r.question_id)
  );

  const [bankMeta, answered, statRows, ownMeta] = await Promise.all([
    fetchAllRows<{
      id: string;
      section: ExamSection;
      difficulty: Difficulty;
      question_type: "mcq" | "spr";
      correct_answer: string;
    }>((from, to) =>
      supabase
        .from("questions")
        .select("id, section, difficulty, question_type, correct_answer")
        .in("id", questionIds)
        .range(from, to)
    ),
    // Filtered by session, and the session was already proved to belong to the
    // signed-in user by readSession before this runs.
    fetchAllRows<{ question_id: string; choice: string | null }>((from, to) =>
      supabase.from("mock_answers").select("question_id, choice").eq("session_id", sessionId).range(from, to)
    ),
    // Aggregate item statistics. This is the self-improving input: it returns
    // nothing for a question fewer than five students have answered, and the
    // estimate falls back to that question's published difficulty label.
    supabase.rpc("question_item_stats", { p_question_ids: questionIds }),
    readOwnMockKeys(supabase, questionIds),
  ]);

  const choiceByQuestion = new Map(answered.map((a) => [a.question_id, a.choice]));

  const responses: ItemResponse[] = [...bankMeta, ...ownMeta].map((q) => {
    const choice = choiceByQuestion.get(q.id) ?? null;
    return {
      questionId: q.id,
      section: q.section,
      difficulty: q.difficulty,
      // Graded exactly the way the module was graded when it was submitted -
      // which for a voided module means wrong, whatever they typed. The
      // question stays in the response set rather than being dropped: an
      // unanswered question is wrong on the real test too, and removing it
      // would shorten the exam and flatter the ability fit.
      correct: !voidedQuestions.has(q.id) &&
        choice !== null &&
        isAnswerCorrect(q.question_type, choice, q.correct_answer),
    };
  });

  const stats = new Map<string, ItemStat>();
  // A failed stats read is not a failed exam. The estimate is designed to run
  // on labels alone, so losing calibration makes it less precise and nothing
  // worse - far better than showing a student no score because an optional
  // aggregate query fell over.
  //
  // BUT IT IS NOW ALSO A REASON NOT TO BANK. That trade was written when this
  // score was recomputed on every view, so a hiccup cost precision for one
  // render and the next view corrected it. Banking made the same hiccup
  // permanent: a label-only estimate frozen forever on the one screen a
  // student plans their year around, with no re-score tool in the app and
  // nothing on screen admitting it. statRows.error used to be discarded
  // entirely, which made a failed RPC indistinguishable from the perfectly
  // normal "no question here has five attempts yet".
  const calibrationHealthy = !statRows.error;
  const rows = (statRows.data ?? []) as { question_id: string; attempts: number; correct: number }[];
  for (const row of rows) stats.set(row.question_id, { attempts: row.attempts, correct: row.correct });

  return { estimate: estimateScore(finished, responses, stats), calibrationHealthy };
}

// THE CLOCK ONLY - what the once-a-minute drift poll actually needs.
//
// ExamScreen re-synchronises against the server every 60 seconds so a paused
// laptop, a throttled background tab or a second tab cannot let the countdown
// drift. It called getExamState to do it, which re-reads and re-serialises the
// ENTIRE live module: 22-27 question rows with their passages and choices,
// plus the saved answers, plus the module definitions.
//
// Over a 134-minute exam that is ~134 full copies of a module's HTML sent to a
// phone on Uzbek mobile data, for a poll whose only consumers are the expiry,
// the status and the strike count. Nothing in it was wrong; it was simply
// paying for the whole state to learn three numbers.
//
// Deliberately still runs reconcile(): the poll is how a module that timed out
// or struck out while the tab was backgrounded gets closed server-side, and
// dropping that would turn a cost fix into a correctness bug.
//
// The caller compares status and currentModuleId against what it already has
// and asks for the full state only when one of them has actually moved - so a
// module advance or a submission in another tab still pulls the new questions,
// and the other ~99% of polls cost three scalars.
export type ExamClock = {
  status: "in_progress" | "submitted" | "expired";
  serverNowMs: number;
  expiresAtMs: number | null;
  // The live module's seq, which is how ExamState identifies it (ExamModule
  // carries seq, not the row id). Null between modules and once finished.
  currentModuleSeq: number | null;
  strikeCount: number;
};

export async function getExamClock(sessionId: string): Promise<ExamClock> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  // DELIBERATELY SEQUENTIAL, and this is the one place in the codebase where
  // that is the right answer.
  //
  // readSessionModules needs only the session id, so it LOOKS like a free
  // parallelisation - one hop saved, ~134 times per exam. It is not free.
  // reconcile can MUTATE what the second read is about to fetch: when a module
  // has timed out or struck out while the tab was in the background, it closes
  // that module and inserts the next one. Read in parallel, this function can
  // see the module list from before that write, find no row for the new
  // current_module_id, and report a null module seq.
  //
  // The client happens to survive it - a seq mismatch is exactly what makes it
  // fetch the full state - so the bug would be invisible in testing and would
  // sit in the exam clock waiting for a worse day. One round trip per MINUTE
  // is not worth a stale read on the surface that decides whether a student's
  // module is still running.
  const session = await reconcile(supabase, await readSession(supabase, sessionId, userId));
  const modules = await readSessionModules(supabase, session.id);
  const live = modules.find((m) => m.mock_module_id === session.current_module_id);
  return {
    status: session.status,
    serverNowMs: Date.now(),
    expiresAtMs: session.expires_at ? Date.parse(session.expires_at) : null,
    currentModuleSeq: live?.seq ?? null,
    strikeCount: live?.violation_count ?? 0,
  };
}


export async function getExamState(sessionId: string): Promise<ExamState> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const session = await reconcile(supabase, await readSession(supabase, sessionId, userId));
  return buildExamState(supabase, userId, session);
}

// Everything getExamState does after the session row is in hand.
//
// SPLIT OUT so that Submit and the strike-out close can hand over the row
// finalizeCurrentModule just wrote, instead of calling getExamState and paying
// to read that same row back again. NOT EXPORTED, and that is load-bearing:
// in a "use server" file every exported async function is a public endpoint,
// and this one trusts its caller to have already proved the session belongs to
// userId and reconciled it. Only code in this file can promise that.
async function buildExamState(supabase: Supa, userId: string, session: SessionRow): Promise<ExamState> {
  // Opening a mock used to be SIX Supabase round trips end to end, each one
  // waiting on the last: read the session, then the mock title and the session
  // modules, then the module definitions, then that module's question ids, then
  // the questions and the saved answers. Every hop is a full network turn from
  // Netlify to Postgres, and on this audience's connections that queue is most
  // of the "mocks take far too long to start" report.
  //
  // Only two of those waits were ever real. The live module's id is known the
  // instant the session row lands - it is a column on it - so its question ids
  // never needed to wait for the module DEFINITIONS to be fetched first; that
  // was an accident of reading def.id instead of the identical
  // session.current_module_id. Hoisting it collapses the chain to three waves:
  //
  //   1  the session
  //   2  mock title | session modules | live module's question ids
  //   3  module defs | the questions | the saved answers
  //
  // Same queries, same results, half the sequential latency. On the
  // instructions card, wave 3 carries no question rows at all: they wait for
  // the module's clock, as the next note explains.
  const liveModuleId = session.status === "in_progress" ? session.current_module_id : null;

  // ASSIGNED IS NOT STARTED, AND ONLY STARTED MAY SEE THE QUESTIONS.
  //
  // The instructions card ("Module 1 of 4 - Start module") is shown while
  // expires_at is null, and the whole module's questions used to be fetched
  // and shipped with it so the download would not eat the student's exam
  // time. That put all 27 questions in the browser BEFORE the clock started -
  // and in that window isExamLive() is false, because no module has a
  // started_at, so assertNotInLiveExam does not block anything. Its own note
  // says blocking then "buys nothing: someone who wanted to read ahead would
  // simply not open the mock first". That reasoning stopped being true the
  // moment the questions were delivered on that card: a student could hold
  // the ids, look every answer up through the practice path, and only then
  // press Start.
  //
  // So the questions now wait for the clock. startCurrentModule stamps
  // expires_at and reads them in the one wave right after a stamp that landed,
  // so they arrive with the very same response that reveals the first
  // question - no earlier than the student is entitled to them.
  const startedModuleId = liveModuleId && session.expires_at ? liveModuleId : null;

  const [{ data: mock, error: mockErr }, readModules, liveQuestionIds] = await Promise.all([
    // status rides along in a read this function was already making, so the
    // withdrawal check below costs no extra round trip.
    supabase.from("mocks").select("title, status").eq("id", session.mock_id).single(),
    readSessionModules(supabase, session.id),
    liveModuleId ? moduleQuestionIds(supabase, liveModuleId) : Promise.resolve<string[]>([]),
  ]);
  if (mockErr) throw mockErr;
  // An attempt in progress with no module rows lost the second write of Start.
  // Repaired here, on the read every page load and Resume makes; for every
  // other attempt this is a check on rows already in hand and costs nothing.
  const sessionModules = (await addMissingFirstModule(supabase, session, readModules.length))
    ? await readSessionModules(supabase, session.id)
    : readModules;

  const [defs, liveQuestions, liveAnswers] = await Promise.all([
    readModuleDefs(
      supabase,
      sessionModules.map((m) => m.mock_module_id)
    ),
    startedModuleId ? readExamQuestions(supabase, liveQuestionIds) : Promise.resolve<ExamQuestion[]>([]),
    startedModuleId ? readAnswers(supabase, session.id, liveQuestionIds) : Promise.resolve<ExamAnswer[]>([]),
  ]);

  return assembleExamState(supabase, userId, session, {
    mock: mock as { title: string; status: string },
    sessionModules,
    defs,
    liveQuestions,
    liveAnswers,
  });
}

// What the state is made from. buildExamState reads these in two waves;
// startCurrentModule already holds most of them by the time its stamp lands
// and reads the rest in one, so both hand them here and the ExamState is put
// together in exactly one place.
type ExamReads = {
  mock: { title: string; status: string };
  sessionModules: SessionModuleRow[];
  // Must cover every module in sessionModules. buildExamState reads exactly
  // those; Start reads the whole mock's, which is a superset.
  defs: Map<string, ModuleRow>;
  // Empty unless the live module's clock is running - see startedModuleId.
  liveQuestions: ExamQuestion[];
  liveAnswers: ExamAnswer[];
};

// NOT EXPORTED, for the same reason as buildExamState: it trusts that the
// session is the signed-in student's and already reconciled.
async function assembleExamState(
  supabase: Supa,
  userId: string,
  session: SessionRow,
  { mock, sessionModules, defs, liveQuestions, liveAnswers }: ExamReads
): Promise<ExamState> {
  const liveModuleId = session.status === "in_progress" ? session.current_module_id : null;

  const finished: FinishedModule[] = sessionModules
    .filter((m) => m.submitted_at !== null)
    .map((m) => {
      const def = defs.get(m.mock_module_id);
      return {
        seq: m.seq,
        section: def?.section ?? "rw",
        moduleNo: def?.module_no ?? 0,
        variant: def?.variant ?? "base",
        rawScore: m.raw_score ?? 0,
        questionCount: def?.question_count ?? 0,
        endedBy: m.ended_by,
      };
    });

  let live: ExamModule | null = null;
  let answers: ExamAnswer[] = [];

  if (liveModuleId) {
    // A live module missing from defs - one that is somehow not among the
    // session's own modules - is read on its own: one more round trip, in a
    // case this app never produces, rather than a crash. Only buildExamState
    // can reach that read. Start's fast path cannot: its freshlyOpen gate
    // sends any session with a module missing from defs to getExamState.
    const def = defs.get(liveModuleId) ?? (await readModule(supabase, liveModuleId));
    const current = sessionModules.find((m) => m.mock_module_id === liveModuleId);
    live = {
      seq: current?.seq ?? finished.length + 1,
      section: def.section,
      moduleNo: def.module_no,
      variant: def.variant,
      timeLimitSec: def.time_limit_sec,
      questionCount: def.question_count,
      questions: liveQuestions,
    };
    answers = liveAnswers;
  }

  const phase: ExamPhase =
    session.status !== "in_progress" ? "complete" : session.expires_at ? "live" : "awaiting_start";

  // A withdrawn attempt is parked between modules with no clock running, and
  // question rows are only ever read for a module whose clock is running - so
  // none were read for it, and there is nothing to throw away. What is
  // withheld below is the next module's description, so it cannot be started.
  const withdrawn = withdrawnBetweenModules(mock.status, session);

  // Only for a finished attempt - there is nothing to estimate mid-exam, and a
  // running module must not pay for three extra reads.
  const scoreEstimate =
    phase === "complete"
      ? await resolveScoreEstimate(supabase, session.id, userId, sessionModules, finished)
      : null;

  return {
    sessionId: session.id,
    mockTitle: mock.title,
    status: session.status,
    phase,
    serverNowMs: Date.now(),
    expiresAtMs: session.expires_at ? Date.parse(session.expires_at) : null,
    // Withheld, not merely hidden: a withdrawn mock's next module never
    // reaches the browser at all.
    module: withdrawn ? null : live,
    answers: withdrawn ? [] : answers,
    // NOT gated. withdrawnBetweenModules is false for any session that is not
    // in_progress, so a submitted or expired attempt keeps its results.
    finished,
    scoreEstimate,
    withdrawn,
    // From the live module's own row, so a reload, a second tab and a
    // reopened browser all see the same number the server has.
    strikeCount: liveModuleId
      ? (sessionModules.find((m) => m.mock_module_id === liveModuleId)?.violation_count ?? 0)
      : 0,
  };
}

// Published mocks plus, for each, this student's session if they have one.
//
// ONE TRIP TO THE DATABASE. The modules used to be a second one, asked for by
// session id once the sessions were back.
export async function listMocks(): Promise<MockListItem[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const [mocks, sessions, moduleRows] = await Promise.all([
    fetchAllRows<{ id: string; title: string; created_at: string }>((from, to) =>
      supabase
        .from("mocks")
        .select("id, title, created_at")
        .eq("status", "published")
        .order("created_at")
        .range(from, to)
    ),
    fetchAllRows<{
      id: string;
      mock_id: string;
      status: "in_progress" | "submitted" | "expired";
      score_estimate: unknown;
    }>((from, to) =>
      supabase
        .from("mock_sessions")
        .select("id, mock_id, status, score_estimate")
        .eq("user_id", userId)
        .range(from, to)
    ),
    // !inner IS THE USER FILTER - do not drop it. mock_session_modules has no
    // user_id, so a row is this student's only through the session it belongs
    // to. On a plain embed the filter would empty the embedded session and
    // still return every student's modules (CLAUDE.md non-negotiable #3).
    //
    // .order("id") is the unique tiebreak a paged read needs. This one used to
    // have none, and a page can then skip or repeat rows.
    fetchAllRows<{
      session_id: string;
      submitted_at: string | null;
      ended_by: string | null;
      raw_score: number | null;
    }>((from, to) =>
      supabase
        .from("mock_session_modules")
        .select("session_id, submitted_at, ended_by, raw_score, mock_sessions!inner(user_id)")
        .eq("mock_sessions.user_id", userId)
        .order("id")
        .range(from, to)
    ),
  ]);

  // Grouped only. WHICH attempt the card shows is decided further down, once
  // the finish times are known.
  //
  // It used to be decided here, in the same loop: an unfinished attempt won,
  // and otherwise the FIRST finished row the loop walked past was kept. The
  // sessions read has no ORDER BY, so "first" was whatever order Postgres felt
  // like returning that time. A student with two finished attempts at one
  // mock - one clean, one ended by focus mode - could see "Completed" on one
  // load and "Ended - focus mode" on the next, for the same mock, with nothing
  // having changed.
  const attemptsByMock = new Map<string, (typeof sessions)[number][]>();
  for (const s of sessions) {
    const all = attemptsByMock.get(s.mock_id);
    if (all) all.push(s);
    else attemptsByMock.set(s.mock_id, [s]);
  }

  // ONE read of the modules, serving two questions: which attempts ended in an
  // ejection, and when each attempt actually finished.
  //
  // The finish time is why this now covers EVERY session rather than only the
  // surfaced one. mock_sessions.started_at looked like the natural ordering
  // field and is not one: measured on the live database on 2026-09-08, all 22
  // finished attempts had it null because nothing writes it when a session
  // closes. max(submitted_at) over the modules is the real thing, it is
  // populated, and it is what pickLastFinished orders by.
  const violatedSessionIds = new Set<string>();
  const submittedCountBySession = new Map<string, number>();
  const finishedAtBySession = new Map<string, string>();
  const hasRightAnswer = new Set<string>();
  for (const row of moduleRows) {
    if (row.ended_by === "violation") violatedSessionIds.add(row.session_id);
    if (row.raw_score) hasRightAnswer.add(row.session_id);
    if (!row.submitted_at) continue;
    submittedCountBySession.set(row.session_id, (submittedCountBySession.get(row.session_id) ?? 0) + 1);
    const current = finishedAtBySession.get(row.session_id);
    if (!current || row.submitted_at > current) finishedAtBySession.set(row.session_id, row.submitted_at);
  }

  return mocks.map((m) => {
    const attempts = attemptsByMock.get(m.id) ?? [];
    // An unfinished attempt always wins the card, so "Resume" is never hidden
    // behind an older finished attempt at the same mock. There is at most one
    // per mock - 20260906240000's partial unique index sees to that - so
    // picking it involves no ordering at all.
    const inProgress = attempts.find((a) => a.status === "in_progress") ?? null;
    // Otherwise the card shows the LAST FINISHED attempt, chosen by the same
    // rule the result link already uses: latest max(submitted_at), then a
    // fixed tie-break. One computed choice feeds both, so the card's status
    // and its "View results" link can never describe two different sittings.
    const lastFinished = pickLastFinished(
      attempts.map((a) => ({
        id: a.id,
        status: a.status,
        finishedAt: finishedAtBySession.get(a.id) ?? null,
      }))
    );
    const session = inProgress ?? lastFinished;
    // Four modules sat and not left blank, or there is no score: the rules
    // Performance has for the same number (mock-attempts.ts), so the two pages
    // cannot disagree.
    const wholeExam =
      lastFinished !== null &&
      submittedCountBySession.get(lastFinished.id) === MODULE_ORDER.length &&
      (hasRightAnswer.has(lastFinished.id) || violatedSessionIds.has(lastFinished.id));
    const estimate = wholeExam
      ? parseStoredEstimate(attempts.find((a) => a.id === lastFinished.id)?.score_estimate)
      : null;
    return {
      id: m.id,
      title: m.title,
      sessionId: session?.id ?? null,
      sessionStatus: session?.status ?? null,
      // ENDED EARLY is now only something the OLD rule could do. Since
      // 2026-09-30 a focus-mode violation zeroes its module and the attempt
      // carries on, so an attempt with a voided module is not "ended" at all -
      // while running it must read "In progress" and Resume, and when finished
      // it is a completed exam with one module at 0. Only a FINISHED attempt
      // that stopped short of four modules because of a violation ended early,
      // and every such attempt predates the change (36 on the live database).
      endedEarlyByFocus:
        session !== null &&
        session.status !== "in_progress" &&
        violatedSessionIds.has(session.id) &&
        (submittedCountBySession.get(session.id) ?? 0) < MODULE_ORDER.length,
      lastResultSessionId: lastFinished?.id ?? null,
      lastScore: estimate?.totalMid ?? null,
      lastFinishedAt: lastFinished?.finishedAt ?? null,
      currentModule: inProgress
        ? Math.min(MODULE_ORDER.length, (submittedCountBySession.get(inProgress.id) ?? 0) + 1)
        : null,
    };
  });
}

// Resumes the student's unfinished attempt at this mock, or opens a new one.
// Creating a session does NOT start a clock - the student presses Start.
export async function startOrResumeSession(mockId: string): Promise<string> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // Both of these depend only on mockId and the signed-in user, never on each
  // other, so they go together. In the resume path the module lookup is a
  // read-only query whose answer is thrown away, which costs nothing it was not
  // already spending in the create path - and in the create path it removes a
  // whole round trip from the press of Start.
  const first = MODULE_ORDER[0];
  const [
    { data: existing, error: existingErr },
    { data: firstModule, error: modErr },
  ] = await Promise.all([
    supabase
      .from("mock_sessions")
      .select("id")
      .eq("user_id", userId)
      .eq("mock_id", mockId)
      .eq("status", "in_progress")
      // There can only be one, since 20260906240000 added a partial unique
      // index on (user_id, mock_id) where status = 'in_progress'. The ordering
      // stays as a tiebreak of last resort: it costs nothing, and it means
      // this read still behaves deterministically rather than arbitrarily if
      // that index is ever dropped.
      .order("id")
      .limit(1),
    // !inner joins through to the mock so an UNPUBLISHED one cannot be
    // started. listMocks already filters on status, but that only hides the
    // card - a student who kept a link to a draft mock, or who called this
    // action directly, could still open it. Hidden UI is not authorization.
    supabase
      .from("mock_modules")
      .select("id, mocks!inner(status)")
      .eq("mock_id", mockId)
      .eq("mocks.status", "published")
      .eq("section", first.section)
      .eq("module_no", first.moduleNo)
      .eq("variant", "base")
      .single(),
  ]);
  if (existingErr) throw existingErr;
  // AN ATTEMPT IN PROGRESS IS ALWAYS RESUMED - including one with a module
  // voided by the focus rule.
  //
  // Until 2026-09-30 an in_progress attempt with any violation row was RETIRED
  // here to 'submitted' and a fresh one opened, because a violation was meant
  // to have ended the attempt already. The owner changed that rule ("make it
  // just zero the module"): a voided module now closes at 0 and the attempt
  // carries on. Such an attempt is simply still running, and retiring it here
  // would end it the moment the student tapped the mocks card - quietly
  // bringing back exactly the behaviour that was just removed. Measured before
  // removing this: 0 in_progress attempts on the live database had a
  // violation row, so nobody is stranded by the change.
  if (existing && existing.length > 0) return (existing[0] as { id: string }).id;

  // Only checked once we know we are actually creating: in the resume path
  // above we returned before ever looking at this result, so a mock with a
  // missing base module must not fail a student who simply wants to carry on.
  if (modErr) throw modErr;
  const firstModuleId = (firstModule as { id: string }).id;

  const { data: created, error: createErr } = await supabase
    .from("mock_sessions")
    .insert({ user_id: userId, mock_id: mockId, current_module_id: firstModuleId, status: "in_progress" })
    .select("id")
    .single();

  let sessionId: string;
  if (createErr) {
    // 23505 is the partial unique index from 20260906240000 refusing a SECOND
    // live attempt at this mock. That is not a failure to report: the other
    // request created the session this one was about to create, so read it
    // back and hand it over. Both taps then land on one attempt, which is the
    // entire point - the read at the top of this function cannot achieve it,
    // because neither request has committed when the other reads.
    if (createErr.code !== "23505") throw createErr;
    const { data: winner, error: winnerErr } = await supabase
      .from("mock_sessions")
      .select("id")
      .eq("user_id", userId)
      .eq("mock_id", mockId)
      .eq("status", "in_progress")
      .limit(1);
    if (winnerErr) throw winnerErr;
    const winnerId = (winner?.[0] as { id: string } | undefined)?.id;
    // No winner means the constraint fired for a reason this code does not
    // understand. Do not invent a session; surface the original error.
    if (!winnerId) throw createErr;
    sessionId = winnerId;
  } else {
    sessionId = (created as { id: string }).id;
  }

  // An ignore-duplicates upsert rather than a plain insert, because both taps
  // reach this line: the one that lost the race above is now holding the
  // winner's session id, and the winner may not have written seq 1 yet.
  // Whichever order they land in, the session ends with exactly one first
  // module instead of a duplicate-key error thrown at whoever came second.
  const { error: seqErr } = await supabase
    .from("mock_session_modules")
    .upsert(
      { session_id: sessionId, mock_module_id: firstModuleId, seq: 1 },
      { onConflict: "session_id,seq", ignoreDuplicates: true }
    );
  if (seqErr) throw seqErr;

  return sessionId;
}

// A Promise.allSettled result, unwrapped: the value, or the original error
// thrown exactly as a plain await would have thrown it. See startCurrentModule
// for why its wave settles everything before it answers.
function settledValue<T>(result: PromiseSettledResult<T>): T {
  if (result.status === "rejected") throw result.reason;
  return result.value;
}

// Starts the clock on the queued module. The server stamps both times.
//
// FOUR ROUND TRIPS, AND ONLY ONE OF THEM ON THE STUDENT'S CLOCK:
//
//   1  the session (reconciled)
//   2  this mock's module definitions | its title and status | the queued
//      module's question ids
//   3  the stamp - the compare-and-set that starts the clock
//   4  the module row's own stamp | the session's modules | the questions |
//      the saved answers
//
// It used to stamp, then stamp the module row, then call getExamState, which
// read the session back, checked its strike count, and read two more waves:
// five sequential hops after expires_at was set, every one of them paid out of
// the 32 or 35 minutes the student had just been given, behind a "Starting..."
// button, four times per mock.
export async function startCurrentModule(sessionId: string): Promise<ExamState> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const session = await reconcile(supabase, await readSession(supabase, sessionId, userId));

  if (session.status === "in_progress" && session.current_module_id && !session.expires_at) {
    const moduleId = session.current_module_id;
    // The stamp below is the point of no return - once expires_at is set the
    // clock runs and cannot be restarted (the compare-and-set on
    // .is("expires_at", null) sees to that). So the withdrawal check has to
    // happen before it. Read in parallel with the module definitions, so
    // pressing Start costs no extra wait.
    //
    // Everything else the state needs that does not change when the clock
    // starts is read in this same wave, BEFORE the stamp, where it costs the
    // student no exam time: the title, every definition the results strip and
    // the module header need, and the queued module's question IDS. The ids
    // are mock_questions rows, they never leave the server unless the stamp
    // below lands, and getExamState already reads them on the instructions
    // card. The question ROWS - the thing a student could read ahead in - are
    // still fetched only after the stamp.
    const [defs, { data: startMock, error: startMockErr }, questionIds] = await Promise.all([
      readMockModuleDefs(supabase, session.mock_id),
      supabase.from("mocks").select("title, status").eq("id", session.mock_id).maybeSingle(),
      moduleQuestionIds(supabase, moduleId),
    ]);
    if (startMockErr) throw startMockErr;
    const mock = startMock as { title: string; status: string } | null;
    // Falls through to a normal read rather than throwing: getExamState
    // returns withdrawn: true and the screen explains itself. A thrown error
    // would read to the student as "the app is broken", which is the one thing
    // this is not. `!mock` fails closed if the mock row has vanished.
    if (!mock || withdrawnBetweenModules(mock.status, session)) {
      return getExamState(sessionId);
    }
    // A queued module that is not one of this mock's own cannot be produced
    // by this app, but it is read directly rather than crashing on, as before.
    const def = defs.get(moduleId) ?? (await readModule(supabase, moduleId));
    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + def.time_limit_sec * 1000);

    // A module's clock can be started exactly once. `.is("expires_at", null)`
    // makes this a compare-and-set: a second tab pressing Start updates zero
    // rows, so reopening the exam cannot reset the countdown. The row it wrote
    // comes back with it, so the state below is built from what the database
    // actually holds without reading the session a third time.
    const { data: started, error } = await supabase
      .from("mock_sessions")
      .update({ started_at: startedAt.toISOString(), expires_at: expiresAt.toISOString() })
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("current_module_id", def.id)
      .eq("status", "in_progress")
      .is("expires_at", null)
      .select(SESSION_COLUMNS);
    if (error) throw error;
    const stamped = started?.[0] as SessionRow | undefined;

    if (stamped) {
      // ONE WAVE, AND IT WAITS FOR ALL FOUR TO SETTLE - allSettled, not all.
      //
      // The module row's stamp is what isExamLive (src/lib/exam-containment.ts)
      // reads to decide that a mock is being sat, which is what stops practice
      // mode handing out this module's answer keys while it runs. It used to be
      // awaited on its own before anything else, so it had always finished
      // before this action answered. Promise.all would answer the moment ONE
      // read failed, and a serverless function can be frozen as soon as it has
      // answered - leaving the clock running on a module the containment check
      // believes was never started. allSettled keeps the old guarantee at the
      // new speed.
      const [rowStamp, modulesRead, questionsRead, answersRead] = await Promise.allSettled([
        supabase
          .from("mock_session_modules")
          .update({ started_at: startedAt.toISOString(), expires_at: expiresAt.toISOString() })
          .eq("session_id", sessionId)
          .eq("mock_module_id", def.id)
          .is("started_at", null),
        readSessionModules(supabase, sessionId),
        readExamQuestions(supabase, questionIds),
        readAnswers(supabase, sessionId, questionIds),
      ]);
      const { error: rowErr } = settledValue(rowStamp);
      if (rowErr) throw rowErr;
      const sessionModules = settledValue(modulesRead);

      // ONLY A MODULE THAT IS STILL FRESHLY OPEN IS BUILT FROM THESE READS.
      //
      // The old path ran reconcile() on the session again after the stamp. On
      // a module whose clock started a moment ago that is a no-op, except in
      // cases that need another tab or a hand-made request to reach: strikes
      // charged before Start (mock_charge_violation does not look at the
      // clock), a second tab closing the module in the instant since the
      // stamp, a clock that ran out while these reads were in flight, or a
      // definition missing from this mock. Each of those falls
      // back to getExamState, which reconciles and closes exactly as before -
      // so the fast path only ever serves the state the slow one would have.
      const liveRow = sessionModules.find((m) => m.mock_module_id === def.id);
      const freshlyOpen =
        liveRow !== undefined &&
        liveRow.submitted_at === null &&
        liveRow.violation_count < STRIKE_LIMIT &&
        Date.now() <= expiresAt.getTime() &&
        sessionModules.every((m) => defs.has(m.mock_module_id));
      if (freshlyOpen) {
        return assembleExamState(supabase, userId, stamped, {
          mock,
          sessionModules,
          defs,
          liveQuestions: settledValue(questionsRead),
          liveAnswers: settledValue(answersRead),
        });
      }
    }
  }

  // Nothing to start (the clock is already running, or the attempt is over),
  // or the stamp lost the race to another tab: the state as it now stands is
  // the one to show, read fresh and reconciled.
  return getExamState(sessionId);
}

// The two columns an answer is judged against, for ONE question. A single
// primary-key read; see writeToOpenModule for where it sits in the waves.
async function readAnswerShape(supabase: Supa, questionId: string): Promise<AnswerShape | null> {
  if (isBookOwnId(questionId)) return readOwnAnswerShape(supabase, questionId);
  const { data, error } = await supabase
    .from("questions")
    .select("question_type, choices")
    .eq("id", questionId)
    .maybeSingle();
  if (error) throw error;
  return (data as AnswerShape | null) ?? null;
}

// Writes one field of one answer row, but only if the server still considers
// the module open. Shared by answering and marking for review.
//
// `answer` is present only when the write IS an answer. It is the raw value
// exactly as the browser sent it, and it is checked here, on the server,
// against the question it claims to answer - see normaliseExamAnswer.
async function writeToOpenModule(
  sessionId: string,
  questionId: string,
  patch: Record<string, unknown>,
  answer?: { raw: unknown; pickedAgoMs?: unknown }
): Promise<SaveResult> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const sessionRow = await readSession(supabase, sessionId, userId);

  // RECONCILE, IN ITS TWO HALVES, BOTH BEFORE ANYTHING IS WRITTEN.
  //
  // reconcile() is a strike-count read, then a clock check. Called here as a
  // whole it was a hop of its own on every saved answer and every mark - the
  // strike read - queued in front of the wave below for no reason: that read
  // needs nothing the wave produces, and the wave needs nothing it produces.
  //
  // So a module whose clock has run out still goes through the whole of
  // reconcile, right here, exactly as before. That matters: reconcile checks
  // the strikes BEFORE the clock, so a module that struck out and then timed
  // out closes as a violation, not as a clean time-out. A module still inside
  // its time has only the strike half left, and that half now rides in the
  // wave below, settled before the answer is validated or written.
  const overdue =
    sessionRow.status === "in_progress" &&
    !!sessionRow.expires_at &&
    Date.now() > Date.parse(sessionRow.expires_at);
  const session = overdue ? await reconcile(supabase, sessionRow) : sessionRow;

  // The server decides whether this write is allowed. A browser whose clock
  // says there is time left does not get to write into a closed module, and
  // neither does an answer that sat in an offline queue and arrived late.
  if (
    session.status !== "in_progress" ||
    !session.current_module_id ||
    !session.expires_at ||
    Date.now() > Date.parse(session.expires_at)
  ) {
    return { saved: false, reason: "module_closed" };
  }

  // SAME WAVE, NO NEW ROUND TRIP. The question's type and choices depend only
  // on questionId, so they are read alongside the module's question ids
  // instead of queueing behind them, and so is reconcile's strike half. An
  // answer is sent on every grid-in keystroke; a sequential hop here would be
  // felt on every one of them, on the connections this exam is actually sat
  // on. Marking for review skips the question read entirely.
  //
  // An answer that waited in a queue (replayedPickTime) also reads the answer
  // already saved, in this same wave, so it never overwrites a newer one given
  // on another device. An answer sent at once reads nothing more.
  const pickedAtMs = answer ? replayedPickTime(answer.pickedAgoMs, Date.now()) : null;
  const [questionIds, shape, struckOut, saved] = await Promise.all([
    moduleQuestionIds(supabase, session.current_module_id),
    answer ? readAnswerShape(supabase, questionId) : Promise.resolve<AnswerShape | null>(null),
    // Already checked when reconcile ran in full above.
    overdue ? Promise.resolve(false) : liveModuleIsStruckOut(supabase, session),
    pickedAtMs === null
      ? Promise.resolve<{ answered_at: string | null } | null>(null)
      : supabase
          .from("mock_answers")
          .select("answered_at")
          .eq("session_id", sessionId)
          .eq("question_id", questionId)
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) throw error;
            return data as { answered_at: string | null } | null;
          }),
  ]);
  // THE STRIKE LIMIT, ENFORCED BEFORE THE WRITE - what reconcile would have
  // done had it run in full at the top: close the module as a violation now,
  // and refuse the write into it.
  if (struckOut) {
    await finalizeCurrentModule(supabase, session, "violation");
    return { saved: false, reason: "module_closed" };
  }
  if (!questionIds.includes(questionId)) return { saved: false, reason: "not_in_module" };

  const row: Record<string, unknown> = { ...patch };
  if (answer) {
    const verdict = normaliseExamAnswer(shape, answer.raw);
    if (!verdict.ok) {
      // A PERMANENT REFUSAL, RETURNED AND NEVER THROWN. exam-autosave.ts
      // retries a write only when the call throws, and drops for good any
      // write the server answered with saved: false - the same path a late
      // module_closed refusal already takes. Throwing here would put the
      // write back in the queue and resend it forever, backing off to once a
      // minute, for the rest of the exam.
      //
      // No `reason` field on purpose: exam-autosave.ts types the reason as
      // exactly "module_closed" | "not_in_module", and adding a third value
      // here would fail typecheck in a file this change does not own. The
      // queue treats a missing reason as a silent drop, which is the right
      // behaviour anyway - the value was never an answer. The line below is
      // how the owner finds out it happened; no student id goes into it.
      console.warn("[mock-session] refused an invalid exam answer", {
        questionId,
        type: shape?.question_type ?? null,
        length: typeof answer.raw === "string" ? answer.raw.length : typeof answer.raw,
      });
      return { saved: false };
    }
    // The canonical form: the bank's own label, the trimmed grid-in, or null
    // for a cleared answer.
    row.choice = verdict.choice;
    if (pickedAtMs !== null) {
      // Older than the answer saved since: it stays, and this one is dropped
      // from the queue like any refusal. Otherwise it is dated by when it was
      // picked, so a still older replay cannot pass it either.
      if (newerAnswerSaved(pickedAtMs, saved?.answered_at)) return { saved: false };
      row.answered_at = new Date(pickedAtMs).toISOString();
    }
  }

  // Upsert sets only the columns in the payload, so saving an answer does not
  // clear a mark and marking does not clear an answer.
  const { error } = await supabase
    .from("mock_answers")
    .upsert({ session_id: sessionId, question_id: questionId, ...row }, { onConflict: "session_id,question_id" });
  if (error) throw error;
  return { saved: true };
}

// CLAUDE.md non-negotiable #5: this is called the instant a choice is picked,
// never batched and never deferred to unmount.
//
// `choice` is typed as a string, but this is a public endpoint and the type
// is a promise only honest callers keep. writeToOpenModule checks the value
// itself and stores the checked version, never this one.
//
// `pickedAgoMs` is how long ago the answer was picked, sent by a queue that
// had to wait (see replayedPickTime); untrusted like everything here.
export async function saveExamAnswer(
  sessionId: string,
  questionId: string,
  choice: string,
  pickedAgoMs?: number
): Promise<SaveResult> {
  return writeToOpenModule(
    sessionId,
    questionId,
    { answered_at: new Date().toISOString() },
    { raw: choice, pickedAgoMs }
  );
}

export async function setExamMarked(
  sessionId: string,
  questionId: string,
  marked: boolean
): Promise<SaveResult> {
  return writeToOpenModule(sessionId, questionId, { marked_for_review: marked });
}

// Which module the browser believes it is closing, checked against which one
// is actually live. Both closing actions below took only a sessionId, so any
// tab that reached "close" closed WHATEVER module the session was on at that
// moment. Two real ways that goes wrong: a second device (phone + laptop is
// common in this audience) whose old countdown hits zero after the student
// has already moved on, closes the module they just started; and a stale
// tab's strike counter reaching three terminates a module that tab has never
// shown. seq is the module's position in the attempt (1-4), unique within a
// session and already on the ExamModule the client holds. A mismatch is not
// an error - the module that tab wanted closed is already closed - so the
// caller simply gets the current state back and re-renders it.
async function currentModuleSeq(supabase: Supa, session: SessionRow): Promise<number | null> {
  if (!session.current_module_id) return null;
  const modules = await readSessionModules(supabase, session.id);
  return modules.find((m) => m.mock_module_id === session.current_module_id)?.seq ?? null;
}

// The student pressing Submit. Identical to running out of time except for
// what gets recorded in ended_by.
//
// The state comes back built from the row finalizeCurrentModule hands over,
// not from getExamState. Finalize used to read back the row it had just
// written, then getExamState read it a second time, and that pair of hops sat
// on the "Submitting your answers" screen at every module boundary. The row is
// still reconciled like any other read; on a row with no clock running, which
// is every normal outcome of a close, that costs nothing.
export async function submitCurrentModule(sessionId: string, expectedSeq?: number): Promise<ExamState> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  let session = await reconcile(supabase, await readSession(supabase, sessionId, userId));

  if (session.status === "in_progress" && session.current_module_id && session.expires_at) {
    const liveSeq = await currentModuleSeq(supabase, session);
    if (expectedSeq === undefined || liveSeq === expectedSeq) {
      session = await reconcile(supabase, await finalizeCurrentModule(supabase, session, "student"));
    }
  }
  return buildExamState(supabase, userId, session);
}

// The third focus-mode strike during a mock (ExamScreen.tsx's registerDeparture).
// Identical shape to submitCurrentModule - reuses the same race-safe
// finalize-and-route pipeline a timeout already goes through - so this is a
// REAL server-side close, not just a local "terminated" flag: submitted_at
// gets set, which is what stops a reload or "Resume" from handing the
// module back as still "live" with time remaining. Before this function
// existed, a strike-out only ever set component-local React state, so
// reloading the page fully undid it while the timer kept running.
/**
 * Charges one focus-mode strike against the module the browser is showing and
 * returns the server's new total.
 *
 * THIS IS WHERE THE THREE-STRIKE RULE ACTUALLY LIVES NOW. It used to live in a
 * React ref, which meant the count died on reload: a student on their second
 * strike pressed F5 and was back to zero, forever. Only the third strike ever
 * reached the server, so the rule bound nobody who thought to refresh.
 *
 * The increment is a single UPDATE inside mock_charge_violation (migration
 * 20260906140000), so two tabs - or one tab retrying after a dropped
 * connection - cannot both read 1 and both write 2. The same statement does
 * the ownership and liveness checks, closing the window between "is this the
 * live module" and "charge it".
 *
 * Returns null when the charge did not apply: not the caller's session, not
 * the live module, or already submitted. All three mean this browser is out of
 * date rather than that something failed, so the caller refreshes instead of
 * showing an error. Terminating at the limit stays where it was - the caller
 * calls terminateModuleForViolations, which is race-safe on its own.
 */
export async function recordViolation(
  sessionId: string,
  expectedSeq: number
): Promise<{ count: number } | null> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("mock_charge_violation", {
    p_session_id: sessionId,
    p_user_id: userId,
    p_seq: expectedSeq,
  });
  if (error) throw error;
  const row = ((data ?? []) as { violation_count: number }[])[0];
  return row ? { count: Number(row.violation_count) } : null;
}

export async function terminateModuleForViolations(sessionId: string, expectedSeq?: number): Promise<ExamState> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  let session = await reconcile(supabase, await readSession(supabase, sessionId, userId));

  if (session.status === "in_progress" && session.current_module_id && session.expires_at) {
    // See currentModuleSeq: a stale tab's third strike must not end a module
    // that tab has never displayed.
    const liveSeq = await currentModuleSeq(supabase, session);
    if (expectedSeq === undefined || liveSeq === expectedSeq) {
      // Built from the row the close returns, as in submitCurrentModule.
      session = await reconcile(supabase, await finalizeCurrentModule(supabase, session, "violation"));
    }
  }
  return buildExamState(supabase, userId, session);
}

import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { parseStoredEstimate, type ScoreEstimate } from "@/lib/score-estimate";

// EVERY MOCK A STUDENT HAS FINISHED, WITH A WAY BACK INTO EACH ONE.
//
// The owner wants every finished mock "saved in the performance section". The
// mocks page links only the LATEST finished attempt at each mock (listMocks ->
// pickLastFinished in src/lib/mock-session.ts), so on 2026-09-30 nineteen
// student+mock pairs had older attempts that nothing in the app led to. This is
// the list that does: one entry per finished attempt, newest first, read by
// /app/performance.
//
// A SEPARATE MODULE, AND "server-only" RATHER THAN "use server". Nothing here
// is a server action - it is a read the Performance page awaits while it
// renders. A "use server" file turns every export into an endpoint a browser
// can POST to, and one non-async export silently breaks the whole module; a
// plain server-only module is neither. The import above makes a client
// component importing this file a build error, because it reaches the
// service-role client.
//
// COUNTED IN SQL. public.mock_attempt_history (migration
// 20260930120000_a_finished_mock_stays_reachable.sql) folds the module rows
// into one row per attempt, so this is ONE round trip whatever a student has
// sat, and the section sums follow the results screen's own rule
// (ExamResults.tsx sumBy) - see that migration for why the two must agree.

// "focus"  - ENDED EARLY under the focus rule before 2026-09-30: fewer than
//            four modules sat, because a violation ended the whole attempt.
// "zeroed" - a finished four-module exam in which the focus rule zeroed one or
//            more modules - the rule since 2026-09-30 ("just zero the module").
export type MockAttemptOutcome = "completed" | "timeout" | "focus" | "zeroed";

export type MockAttemptSection = { correct: number; total: number };

export type MockAttempt = {
  sessionId: string;
  mockId: string;
  mockTitle: string;
  status: "submitted" | "expired";
  // max(mock_session_modules.submitted_at) - never mock_sessions.started_at,
  // which is null on every finished row. Null only if the database ever hands
  // back an attempt with no dated module, which the RPC already excludes.
  finishedAt: string | null;
  modulesSat: number;
  modulesVoided: number;
  outcome: MockAttemptOutcome;
  rw: MockAttemptSection;
  math: MockAttemptSection;
  // Both sections together - the raw "x / y correct" a card falls back to.
  correct: number;
  total: number;
  // A MOCK OPENED AND LEFT EMPTY. It still ends with a score, because the test
  // gives 400 for nothing, and in a history of scores that reads as the worst
  // day of the year. Not one right answer out of a whole exam is that case and
  // no other: guessing alone gets one in four. An attempt that focus mode ended
  // is not blank. Its zeros have a reason, and the card says it.
  blank: boolean;
  // THE BANKED ESTIMATE, ONLY WHERE IT MEANS WHAT IT SAYS. Exposed only for an
  // attempt with all four modules sat and none voided by focus mode. A partial
  // attempt has no second module to route on, and a voided module is a
  // forced 0 - an estimate over either is a number about an exam the student
  // did not sit, and this screen is where they would compare one attempt with
  // the next. Every other attempt shows its raw count instead.
  estimate: ScoreEstimate | null;
};

type MockAttemptRow = {
  session_id: string;
  mock_id: string;
  mock_title: string;
  status: string;
  finished_at: string | null;
  modules_sat: number | string;
  modules_voided: number | string;
  last_ended_by: string | null;
  rw_correct: number | string;
  rw_total: number | string;
  math_correct: number | string;
  math_total: number | string;
  score_estimate: unknown;
};

// HOW THE ATTEMPT ENDED, IN THE ORDER A STUDENT NEEDS TO HEAR IT.
//
// Focus mode first: a voided module scored 0 by design, and a card that said
// "Completed" over that 0 would read as a student who simply did badly. But
// there are two focus-mode stories since 2026-09-30, and they must not share a
// label: an attempt the OLD rule ended early (fewer than four modules - all 36
// such attempts predate the change), and a finished exam in which the NEW rule
// zeroed a module and let the student carry on. Calling the second "ended
// early" would be false. Then the clock running out on the last module; then a
// student pressing submit on it.
export function mockAttemptOutcome(
  modulesSat: number,
  modulesVoided: number,
  lastEndedBy: string | null
): MockAttemptOutcome {
  if (modulesVoided > 0 && modulesSat < 4) return "focus";
  if (modulesVoided > 0) return "zeroed";
  if (lastEndedBy === "timeout") return "timeout";
  return "completed";
}

// THE MIGRATION IS HANDED TO THE LEAD, SO THE CODE ARRIVES FIRST.
//
// PGRST202 is PostgREST's "no such function"; 42883 is Postgres's own. The
// same two codes src/lib/past-papers.ts's isMissingFunction recognises, for
// the same reason: between a deploy and that SQL being run the function is
// simply not there, and that is a known, survivable state - not a 500 on a
// student's screen. Kept private here rather than imported, because
// past-papers.ts does not export it and this module must not reach into the
// past-paper reads to get it. If a third caller ever needs it, it moves to one
// shared file.
//
// ANY OTHER ERROR STILL THROWS. A function that exists and failed, a dropped
// connection, a revoked permission: none of those mean "the migration has not
// been run", and hiding them behind an empty block would hide a real fault.
function isMissingFunction(error: { code?: string } | null): boolean {
  return error !== null && (error.code === "PGRST202" || error.code === "42883");
}

// Scoped to the signed-in student by an id this function fetches itself, never
// an argument a caller could substitute (CLAUDE.md non-negotiable #3). The SQL
// filters mock_sessions by that same id.
export async function getMyMockHistory(): Promise<MockAttempt[] | null> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("mock_attempt_history", { p_user_id: userId });
  if (error) {
    // The Performance screen does not need this function for anything else,
    // so a missing migration hides ONE block and says so in the server log -
    // exactly what getMyPastPaperPerformance does for its own aggregate.
    if (isMissingFunction(error)) {
      console.warn(
        "[mock-attempts] mock_attempt_history is missing - run migration " +
          "20260930120000_a_finished_mock_stays_reachable.sql. " +
          "Mock history on Performance is hidden until then."
      );
      return null;
    }
    throw error;
  }

  // Counts are cast to int in SQL; Number() is the same belt-and-braces
  // getMyPastPaperPerformance uses, since bigint arrives from PostgREST as a
  // string.
  const rows = (data ?? []) as MockAttemptRow[];
  return rows.map((row): MockAttempt => {
    const modulesSat = Number(row.modules_sat);
    const modulesVoided = Number(row.modules_voided);
    const rw = { correct: Number(row.rw_correct), total: Number(row.rw_total) };
    const math = { correct: Number(row.math_correct), total: Number(row.math_total) };
    // A FULL EXAM SHOWS ITS ESTIMATE, a zeroed module included. The banked
    // estimate already counts a voided module's questions as wrong
    // (readScoreInputs in mock-session.ts), so it IS this attempt's result, and
    // the results screen shows the same number for the same attempt. Hiding it
    // here whenever a module was voided made this card say "54 / 98 correct"
    // beside a results screen saying 1140 - and under the new rule, a voided
    // module is an ordinary part of a finished exam.
    const fullAttempt = modulesSat === 4;
    return {
      sessionId: row.session_id,
      mockId: row.mock_id,
      mockTitle: row.mock_title,
      status: row.status === "expired" ? "expired" : "submitted",
      finishedAt: row.finished_at,
      modulesSat,
      modulesVoided,
      outcome: mockAttemptOutcome(modulesSat, modulesVoided, row.last_ended_by),
      rw,
      math,
      correct: rw.correct + math.correct,
      total: rw.total + math.total,
      blank: rw.correct + math.correct === 0 && modulesVoided === 0,
      // parseStoredEstimate returns null for anything that is not a whole,
      // well-formed estimate, so a malformed row falls back to the raw count
      // rather than drawing NaN.
      estimate: fullAttempt ? parseStoredEstimate(row.score_estimate) : null,
    };
  });
}

"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { Section } from "@/lib/practice";

// Backs the Performance sidebar section. The practice_checkpoints migration's
// header comment explains why the table exists, but its "Endless is the only
// session length that writes one" is HISTORY, not the current rule. The owner
// later asked for performance to be visible off a 10-question set too, so
// QuestionScreen.tsx's handleAdvance now records a checkpoint when ANY
// question-bank session reaches its last question - 10, 25, 50 or Endless -
// sized to however many questions were actually answered in that batch. Saved
// and Mistakes practice never pass a session, so they still write nothing. The
// migration file is left as written because it has already run (CLAUDE.md
// rule 2); this comment is where the current behaviour is stated.

export type DomainBreakdown = Record<string, { correct: number; total: number }>;

export type CheckpointEntry = { questionId: string; correct: boolean };

// THE CEILING ON A WRITE ANY SIGNED-IN STUDENT CAN POST.
//
// recordCheckpoint is a server action, so its id ships in the practice bundle
// and anything the screen can call a student can call in a loop. Every other
// student-triggerable write in this codebase claims a slot first -
// bug-reports.ts, support.ts, community.ts, client-errors.ts - and this one did
// not.
//
// The numbers are far above real work and cannot fire during honest use. One
// checkpoint is one FINISHED batch of practice questions: twenty of those in a
// minute is not something a person can do, and five hundred in a day is around
// ten times the busiest day of practice anyone has had on this platform.
const CHECKPOINT_WINDOW_SECS = 60;
const MAX_CHECKPOINTS_PER_MINUTE = 20;
const MAX_CHECKPOINTS_PER_DAY = 500;

// What the server was able to make of a run. "unknown-session" and
// "unreadable" are deliberately different answers - see entriesFromSession.
type SessionAccount =
  | { kind: "entries"; entries: CheckpointEntry[] }
  | { kind: "unknown-session" }
  | { kind: "unreadable" };

// Writes one checkpoint row. Domain is looked up server-side from the
// questions table rather than trusted from the caller - QuestionScreen
// already only holds questionId/correct per answer (SessionResult), so this
// also avoids widening that type just to carry a field only this one write
// path needs.
//
// Best-effort by design at the call site (QuestionScreen wraps this in a
// try/catch): a failed write must never block a student from continuing to
// practice. It still throws here rather than swallowing the error itself, so
// a real failure is visible to whoever is watching server logs.
//
// Returns whether this run now HAS a checkpoint - true whether the row was
// inserted here, updated here, or written a moment earlier by another tab that
// won the race. The caller uses this to decide whether to offer a "saved"
// link, so nothing is ever claimed as saved that was not.
//
// It is false for an empty batch (a student can reach the last question of a
// batch having answered nothing, e.g. by paging through without checking any
// of them; the table's own questions_answered > 0 check would reject that
// insert anyway), and false for the three refusals added below: no session id,
// a session the server cannot attribute to this student, and a rate-limit
// claim that was refused or could not be read. All four are the same promise
// kept - no row was written, so none is claimed.
// What the SERVER knows this run answered, which is the only trustworthy
// account of it.
//
// The caller passes an array built from React state in the browser, and that
// array is exactly what cannot be relied on: any remount of the practice
// screen rebuilds it from almost nothing, and opening a second tab retires the
// active session and starts a new one mid-run. Two finished ten-question
// sessions on the live database recorded questions_answered = 1 while
// question_attempts held nine and six answers for the same run - the student's
// work was on the server the whole time and the checkpoint reported one
// question of it.
//
// Scoped to the run's own started_at so a question answered in an EARLIER
// session is not swept into this batch.
//
// THREE ANSWERS, NOT TWO. This used to return null both for "the read failed"
// and for "this student has no such session", and the caller treated the two
// identically: fall back to the numbers the browser sent. That made ANY random
// UUID a way to have ANY numbers recorded, because a session that does not
// exist read exactly like a session that could not be read. They are separate
// answers now, and only the genuinely transient one still permits the fallback.
async function entriesFromSession(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string,
  sessionId: string
): Promise<SessionAccount> {
  const { data: session, error: sErr } = await supabase
    .from("practice_sessions")
    .select("question_ids, started_at")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (sErr) return { kind: "unreadable" };
  if (!session) return { kind: "unknown-session" };

  const questionIds = (session.question_ids as string[] | null) ?? [];
  // A session that was handed no questions answered none, and that is a real
  // account of the run rather than a failure to read it.
  if (questionIds.length === 0) return { kind: "entries", entries: [] };

  let query = supabase
    .from("question_attempts")
    .select("question_id, is_correct, answered_at")
    .eq("user_id", userId)
    .in("question_id", questionIds)
    .not("is_correct", "is", null);
  // started_at can be null on a session that was never formally started.
  if (session.started_at) query = query.gte("answered_at", session.started_at as string);

  const { data: attempts, error: aErr } = await query;
  if (aErr || !attempts) return { kind: "unreadable" };

  return {
    kind: "entries",
    entries: attempts.map((a) => ({
      questionId: a.question_id as string,
      correct: Boolean(a.is_correct),
    })),
  };
}

export async function recordCheckpoint(
  section: Section,
  sessionId: string | null,
  entries: CheckpointEntry[]
): Promise<boolean> {
  const userId = await getCurrentUserId();

  // NO SESSION, NO CHECKPOINT.
  //
  // The index that makes a run's checkpoint singular is PARTIAL - migration
  // 20260906184000 ends "where session_id is not null" - and in Postgres every
  // NULL is distinct, so a row with no session id conflicted with nothing and
  // this insert could run without limit. Nothing legitimate reaches it: the one
  // caller is QuestionScreen.handleAdvance, which sits inside `else if
  // (session?.id)` and always passes the id, and Saved/Mistakes practice never
  // calls this at all. The path existed only for a hand-built POST.
  //
  // This does not weaken CLAUDE.md #5. A student's ANSWERS are already on the
  // server the moment they are given - question_attempts, one write per answer,
  // and handleAdvance awaits the last one before getting here. A checkpoint is
  // a summary derived from those rows afterwards, and the summary is what this
  // function now declines to take on trust.
  if (!sessionId) return false;

  const supabase = createServerSupabaseClient();

  // THREE READS IN ONE ROUND, NOT THREE ROUNDS IN A ROW.
  //
  // The student is looking at a "Saving…" Finish button while this runs, and
  // the summary waits for it. The rate-limit claim, the server's account of
  // the run and the look for this session's existing row do not depend on one
  // another, and each used to wait for the one before it - three Netlify-to-
  // Supabase hops stacked end to end. Together they cost the slowest one.
  //
  // THE CLAIM STILL DECIDES BEFORE ANYTHING IS WRITTEN. Running it alongside
  // two reads changes when it is asked, not what it guards: nothing below the
  // `claimed !== true` line runs on a refusal, and every write - the update and
  // the insert - is below it. What a refused caller gets in exchange is two
  // reads of its own rows, filtered by its own id (CLAUDE.md #3), which spend
  // nobody else's budget and write nothing.
  //
  // The claim is atomic, both windows in one call - see submitBugReport for
  // why counting first and inserting afterwards is not a limit at all. Its own
  // kind, so a refused checkpoint cannot eat the budget of a bug report or a
  // dictionary lookup. A refusal returns false, which the summary screen
  // already handles honestly: it stops offering the "saved" link rather than
  // claiming a row that is not there. And because handleRestart only sets its
  // replay flag when the write succeeded, a refused checkpoint can still be
  // written on the next finish.
  const [claim, fromServer, existingRead] = await Promise.all([
    supabase.rpc("claim_rate_limit_slot", {
      p_user_id: userId,
      p_kind: "practice_checkpoint",
      p_short_window_secs: CHECKPOINT_WINDOW_SECS,
      p_max_in_short: MAX_CHECKPOINTS_PER_MINUTE,
      p_day_window_secs: 24 * 60 * 60,
      p_max_in_day: MAX_CHECKPOINTS_PER_DAY,
    }),
    entriesFromSession(supabase, userId, sessionId),
    // ONE checkpoint per session - see the long note above the update below
    // for why this row is looked for at all.
    supabase
      .from("practice_checkpoints")
      .select("id, questions_answered")
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .order("created_at")
      .limit(1)
      .maybeSingle(),
  ]);
  const { data: claimed, error: claimError } = claim;
  if (claimError) console.error("[performance] could not claim a checkpoint slot:", claimError);
  if (claimError || claimed !== true) return false;

  // THE SERVER'S ACCOUNT OF THE RUN, OR NOTHING.
  //
  // resolved used to prefer the server's list only when it was non-empty and
  // otherwise take the caller's array - so a run the server could read
  // perfectly well, and read as empty, was recorded from whatever the browser
  // posted. The Performance page adds these rows up and presents the total as
  // what the student did. Numbers a client can choose are not that.
  //
  // The browser's array survives for the one case it was written for and no
  // other: a read that genuinely errored, which no caller can bring about on
  // demand. A session this student does not own is not that case.
  if (fromServer.kind === "unknown-session") return false;
  const resolved = fromServer.kind === "unreadable" ? entries : fromServer.entries;
  if (resolved.length === 0) return false;

  const { data: questions, error: qErr } = await supabase
    .from("questions")
    .select("id, domain")
    .in(
      "id",
      resolved.map((e) => e.questionId)
    );
  if (qErr) throw qErr;
  const domainById = new Map((questions ?? []).map((q) => [q.id as string, q.domain as string]));

  const breakdown: DomainBreakdown = {};
  let correctCount = 0;
  for (const entry of resolved) {
    const domain = domainById.get(entry.questionId) ?? "Unknown";
    if (!breakdown[domain]) breakdown[domain] = { correct: 0, total: 0 };
    breakdown[domain].total += 1;
    if (entry.correct) {
      breakdown[domain].correct += 1;
      correctCount += 1;
    }
  }

  const payload = {
    section,
    questions_answered: resolved.length,
    correct_count: correctCount,
    domain_breakdown: breakdown,
  };

  // ONE checkpoint per session, decided here rather than in the browser.
  //
  // The Performance page ADDS these rows up, so a second row for the same run
  // tells a student they did work they did not do. It has already happened:
  // six byte-identical rows for one ten-question session sat on the live table
  // (session 6c72bfa9-..., written 12 seconds apart, each 10 answered / 7
  // correct), and that student's Performance page totalled 60 questions for a
  // session of 10. Migration 20260906184000 removes those and adds the unique
  // index; this is the half that stops new ones being attempted at all.
  //
  // finishingRef in QuestionScreen already guards the double-tap that caused
  // those six, and it is not enough on its own: it lives in one tab's memory,
  // Restart on the summary clears it (handleRestart), and a second tab has its
  // own. A run's identity is its session id, and that is on the server.
  //
  // Why UPDATE rather than "first write wins". `resolved` is the SERVER's
  // account of the run (entriesFromSession), and it only grows as the student
  // answers more of the batch - so a later finish is a fuller record of the
  // same work, and refusing it would freeze a checkpoint at whatever the first
  // (possibly remount-truncated) write happened to say. It never shrinks one:
  // a client-array fallback arriving after a good server-derived row must not
  // overwrite it with less.
  //
  // The row itself was looked for at the top, alongside the claim - it is the
  // third read in that Promise.all.
  const { data: existing, error: existingError } = existingRead;
  // A FAILED read is not "no row yet", but it must not swallow a checkpoint
  // either: a student who finishes their first ten questions while this read
  // has a bad moment should still get the row. So it falls through to the
  // insert and lets the unique index be the judge - if a row for this
  // session is already there, the insert comes back 23505 and is read below
  // as "the row I wanted exists". Errors are only skipped here, never
  // treated as an answer.
  if (existing && !existingError) {
    if (resolved.length >= (existing.questions_answered as number)) {
      const { error: updateError } = await supabase
        .from("practice_checkpoints")
        .update(payload)
        .eq("id", existing.id as string)
        .eq("user_id", userId);
      if (updateError) throw updateError;
    }
    return true;
  }

  const { error } = await supabase
    .from("practice_checkpoints")
    .insert({ user_id: userId, session_id: sessionId, ...payload });
  if (error) {
    // Two tabs finishing the same run at the same instant: the unique index
    // turns the loser's insert into a 23505. The winner wrote this same batch
    // a moment ago, so the row the student needs is there - the same reading
    // createPracticeSession gives its own 23505.
    if (error.code === "23505") return true;
    throw error;
  }
  return true;
}

export type CheckpointRow = {
  id: string;
  section: Section;
  createdAt: string;
  questionsAnswered: number;
  correctCount: number;
  domainBreakdown: DomainBreakdown;
};

// The Performance page's only read. Filtered by the signed-in user's id
// (CLAUDE.md non-negotiable #3) - there is no admin/cross-student view of
// this table anywhere in the app.
export async function getUserCheckpoints(): Promise<CheckpointRow[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  // Paged, not a bare select. PostgREST silently caps an unbounded select at
  // 1000 rows and reports no error, and this table gains a row every time a
  // student finishes a session - four a day through a nine-month prep season
  // is past the cap. The ordering is created_at DESC, so the rows silently
  // dropped would have been the OLDEST ones: overall accuracy, questions
  // reviewed and the whole by-domain breakdown would quietly start describing
  // only the recent part of a student's history, with nothing on screen
  // saying so. Every other multi-row read in this app already pages for
  // exactly this reason.
  const rows = await fetchAllRows<Record<string, unknown>>((from, to) =>
    supabase
      .from("practice_checkpoints")
      .select("id, section, created_at, questions_answered, correct_count, domain_breakdown")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      // The tiebreak is not optional. OFFSET paging over an order that is not
      // fully unique has no defined row order in Postgres: two checkpoints
      // written in the same instant can straddle a page boundary, and then the
      // same row comes back on two pages while another never appears at all -
      // which here would silently inflate or deflate overall accuracy and the
      // domain breakdown. dashboard.ts and practice-session.ts both append a
      // unique column to their paged reads for exactly this reason; this one
      // was missed when it was converted to fetchAllRows.
      .order("id")
      .range(from, to)
  );
  return rows.map((row) => ({
    id: row.id as string,
    section: row.section as Section,
    createdAt: row.created_at as string,
    questionsAnswered: row.questions_answered as number,
    correctCount: row.correct_count as number,
    domainBreakdown: (row.domain_breakdown ?? {}) as DomainBreakdown,
  }));
}

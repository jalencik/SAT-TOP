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
// won the race. False only for an empty batch (a student can reach the last
// question of a batch having answered nothing, e.g. by paging through without
// checking any of them; the table's own questions_answered > 0 check would
// reject that insert anyway). The caller uses this to decide whether to offer
// a "saved" link, so an empty batch is never claimed as saved.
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
// session is not swept into this batch. Returns null when the session row
// cannot be read, and the caller then falls back to the client's array rather
// than recording nothing at all.
async function entriesFromSession(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string,
  sessionId: string
): Promise<CheckpointEntry[] | null> {
  const { data: session, error: sErr } = await supabase
    .from("practice_sessions")
    .select("question_ids, started_at")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (sErr || !session) return null;

  const questionIds = (session.question_ids as string[] | null) ?? [];
  if (questionIds.length === 0) return null;

  let query = supabase
    .from("question_attempts")
    .select("question_id, is_correct, answered_at")
    .eq("user_id", userId)
    .in("question_id", questionIds)
    .not("is_correct", "is", null);
  // started_at can be null on a session that was never formally started.
  if (session.started_at) query = query.gte("answered_at", session.started_at as string);

  const { data: attempts, error: aErr } = await query;
  if (aErr || !attempts) return null;

  return attempts.map((a) => ({
    questionId: a.question_id as string,
    correct: Boolean(a.is_correct),
  }));
}

export async function recordCheckpoint(
  section: Section,
  sessionId: string | null,
  entries: CheckpointEntry[]
): Promise<boolean> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // Server first, browser only as a fallback. A run with a session id is the
  // normal case; the fallback covers a checkpoint written without one.
  const fromServer = sessionId ? await entriesFromSession(supabase, userId, sessionId) : null;
  const resolved = fromServer && fromServer.length > 0 ? fromServer : entries;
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
  if (sessionId) {
    const { data: existing, error: existingError } = await supabase
      .from("practice_checkpoints")
      .select("id, questions_answered")
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .order("created_at")
      .limit(1)
      .maybeSingle();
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
  }

  const { error } = await supabase
    .from("practice_checkpoints")
    .insert({ user_id: userId, session_id: sessionId, ...payload });
  if (error) {
    // Two tabs finishing the same run at the same instant: the unique index
    // turns the loser's insert into a 23505. The winner wrote this same batch
    // a moment ago, so the row the student needs is there - the same reading
    // createPracticeSession gives its own 23505.
    if (error.code === "23505" && sessionId) return true;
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

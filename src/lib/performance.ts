"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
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
// Returns whether a row was actually written - false for an empty batch (a
// student can reach the last question of a batch having answered
// nothing, e.g. by paging through without checking any of them; the table's
// own questions_answered > 0 check would reject that insert anyway). The
// caller uses this to decide whether to offer a "saved" link, so an empty
// batch is never claimed as saved.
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

  const { error } = await supabase.from("practice_checkpoints").insert({
    user_id: userId,
    section,
    session_id: sessionId,
    questions_answered: resolved.length,
    correct_count: correctCount,
    domain_breakdown: breakdown,
  });
  if (error) throw error;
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
  const { data, error } = await supabase
    .from("practice_checkpoints")
    .select("id, section, created_at, questions_answered, correct_count, domain_breakdown")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id as string,
    section: row.section as Section,
    createdAt: row.created_at as string,
    questionsAnswered: row.questions_answered as number,
    correctCount: row.correct_count as number,
    domainBreakdown: (row.domain_breakdown ?? {}) as DomainBreakdown,
  }));
}

"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import type { Section } from "@/lib/practice";

// Backs the new Performance sidebar section. See the practice_checkpoints
// migration's own header comment for why this exists and why Endless is the
// only session length that writes one - the 10/25/50 checkpoints
// (SessionSummary.tsx) stay purely in-memory, exactly as before.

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
// student can reach the last question of an Endless batch having answered
// nothing, e.g. by paging through without checking any of them; the table's
// own questions_answered > 0 check would reject that insert anyway). The
// caller uses this to decide whether to offer a "saved" link, so an empty
// batch is never claimed as saved.
export async function recordCheckpoint(
  section: Section,
  sessionId: string | null,
  entries: CheckpointEntry[]
): Promise<boolean> {
  if (entries.length === 0) return false;
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: questions, error: qErr } = await supabase
    .from("questions")
    .select("id, domain")
    .in(
      "id",
      entries.map((e) => e.questionId)
    );
  if (qErr) throw qErr;
  const domainById = new Map((questions ?? []).map((q) => [q.id as string, q.domain as string]));

  const breakdown: DomainBreakdown = {};
  let correctCount = 0;
  for (const entry of entries) {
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
    questions_answered: entries.length,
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

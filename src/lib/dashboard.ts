"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { Section } from "@/lib/practice";

export type SectionProgress = {
  section: Section;
  total: number;
  solved: number;
  solvedPercent: number | null; // null when total < 10, mirrors practice.ts's skill-level rule
};

export type DashboardStats = {
  sections: SectionProgress[];
  totalAnswered: number;
  totalCorrect: number;
  accuracyPercent: number | null; // null with no attempts yet
  savedCount: number;
  mistakeCount: number;
};

export async function getDashboardStats(): Promise<DashboardStats> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const [questions, attempts] = await Promise.all([
    fetchAllRows<{ id: string; section: Section }>((from, to) =>
      supabase.from("questions").select("id, section").range(from, to)
    ),
    fetchAllRows<{ question_id: string; is_correct: boolean | null; answered_at: string | null; saved: boolean }>(
      (from, to) =>
        supabase
          .from("question_attempts")
          .select("question_id, is_correct, answered_at, saved")
          .eq("user_id", userId)
          .range(from, to)
    ),
  ]);

  const sectionById = new Map(questions.map((q) => [q.id, q.section]));
  const totals = new Map<Section, { total: number; solved: number }>([
    ["math", { total: 0, solved: 0 }],
    ["rw", { total: 0, solved: 0 }],
  ]);
  for (const q of questions) {
    totals.get(q.section)!.total++;
  }

  let totalAnswered = 0;
  let totalCorrect = 0;
  let savedCount = 0;
  let mistakeCount = 0;
  for (const a of attempts) {
    if (a.saved) savedCount++;
    if (!a.answered_at) continue;
    totalAnswered++;
    if (a.is_correct) totalCorrect++;
    else mistakeCount++;
    const section = sectionById.get(a.question_id);
    if (section) totals.get(section)!.solved++;
  }

  const sections: SectionProgress[] = (["math", "rw"] as const).map((section) => {
    const t = totals.get(section)!;
    return {
      section,
      total: t.total,
      solved: t.solved,
      solvedPercent: t.total < 10 ? null : Math.round((t.solved / t.total) * 100),
    };
  });

  return {
    sections,
    totalAnswered,
    totalCorrect,
    accuracyPercent: totalAnswered === 0 ? null : Math.round((totalCorrect / totalAnswered) * 100),
    savedCount,
    mistakeCount,
  };
}

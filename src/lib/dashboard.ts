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
  streakDays: number;
  practicedToday: boolean;
  answeredLast7Days: number;
  last7Days: { day: string; practiced: boolean }[]; // oldest first
  // The section of the most recently answered question, so the dashboard can
  // offer one tap back into practice instead of making a returning student
  // walk the section screen and the filter screen again. null before the
  // student has answered anything.
  resumeSection: Section | null;
};

// Students are in Uzbekistan, so "today" means today in Tashkent (UTC+5),
// not UTC - otherwise an evening session rolls over to "tomorrow" at 7pm
// local and quietly breaks the streak the student just earned.
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

function tashkentDayKey(iso: string): string {
  return new Date(new Date(iso).getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(dayKey: string, delta: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

// Counts back from today; if the student hasn't practiced yet today the
// streak is still alive as long as they practiced yesterday - it only breaks
// once a full day passes with nothing.
function computeStreak(dayKeys: Set<string>, today: string): number {
  let cursor = dayKeys.has(today) ? today : addDays(today, -1);
  if (!dayKeys.has(cursor)) return 0;
  let streak = 0;
  while (dayKeys.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // The .order("id") on both reads is load-bearing, not tidiness. fetchAllRows
  // pages with .range(), which is OFFSET/LIMIT, and OFFSET without an ORDER BY
  // has no defined row order in Postgres: the same row can come back on two
  // pages while another never appears at all. Without it the section totals
  // below drifted between loads of unchanged data - "Math 11 of 1697" became
  // "Math 12 of 1697" on a reload with nothing answered in between. The
  // questions table is 3,287 rows against a 1,000-row page, so it has always
  // been in the range where this bites. id is the primary key of both tables,
  // so it is unique and the paging is stable.
  const [questions, attempts] = await Promise.all([
    fetchAllRows<{ id: string; section: Section }>((from, to) =>
      supabase.from("questions").select("id, section").order("id").range(from, to)
    ),
    fetchAllRows<{ question_id: string; is_correct: boolean | null; answered_at: string | null; saved: boolean }>(
      (from, to) =>
        supabase
          .from("question_attempts")
          .select("question_id, is_correct, answered_at, saved")
          .eq("user_id", userId)
          .order("id")
          .range(from, to)
    ),
  ]);

  // The whole questions table is read rather than two head:true count()
  // queries because every attempt still has to be attributed to a section
  // below - the rows are needed either way, so a count query would only add
  // round-trips on top of the same scan.
  const sectionById = new Map(questions.map((q) => [q.id, q.section]));
  const totals = new Map<Section, { total: number; solved: number }>([
    ["math", { total: 0, solved: 0 }],
    ["rw", { total: 0, solved: 0 }],
  ]);
  for (const q of questions) {
    totals.get(q.section)!.total++;
  }

  const today = tashkentDayKey(new Date().toISOString());
  const sevenDaysAgo = addDays(today, -6);
  const practiceDays = new Set<string>();

  let totalAnswered = 0;
  let totalCorrect = 0;
  let savedCount = 0;
  let mistakeCount = 0;
  let answeredLast7Days = 0;
  // Derived in this existing pass rather than with its own query: the rows are
  // already here, so "where was I?" costs one comparison per attempt and no
  // extra round-trip - which matters on the mobile connections our students use.
  let lastAnsweredAt: string | null = null;
  let resumeSection: Section | null = null;
  for (const a of attempts) {
    if (a.saved) savedCount++;
    if (!a.answered_at) continue;
    totalAnswered++;
    if (a.is_correct) totalCorrect++;
    else mistakeCount++;
    const section = sectionById.get(a.question_id);
    if (section) {
      totals.get(section)!.solved++;
      // ISO-8601 timestamps compare correctly as strings.
      if (lastAnsweredAt === null || a.answered_at > lastAnsweredAt) {
        lastAnsweredAt = a.answered_at;
        resumeSection = section;
      }
    }
    const day = tashkentDayKey(a.answered_at);
    practiceDays.add(day);
    if (day >= sevenDaysAgo) answeredLast7Days++;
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
    streakDays: computeStreak(practiceDays, today),
    practicedToday: practiceDays.has(today),
    answeredLast7Days,
    last7Days: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { day, practiced: practiceDays.has(day) };
    }),
    resumeSection,
  };
}

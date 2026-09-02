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

// One attempt row as the dashboard needs it: the student's own answer state,
// plus the section of the question it belongs to, resolved by Postgres.
type AttemptRow = {
  is_correct: boolean | null;
  answered_at: string | null;
  saved: boolean;
  // question_attempts.question_id is a NOT NULL foreign key to questions.id,
  // so PostgREST resolves this embed as a to-one object. It is typed to allow
  // an array too because PostgREST falls back to an array shape when its
  // schema cache cannot prove the relationship is to-one (right after a
  // migration, say) - reading both shapes means a cold cache degrades to a
  // correct dashboard instead of a crash.
  questions: { section: Section } | { section: Section }[] | null;
};

function sectionOf(row: AttemptRow): Section | null {
  const q = row.questions;
  if (!q) return null;
  return Array.isArray(q) ? (q[0]?.section ?? null) : q.section;
}

// Counts one section in Postgres and ships back an integer, not rows.
async function countSection(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  section: Section
): Promise<number> {
  const { count, error } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("section", section);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // This used to page the ENTIRE questions table - 3,287 rows over four
  // sequential round trips - on every dashboard load, purely to count each
  // section and to look up which section each of the student's attempts
  // belonged to. Both jobs belong in Postgres: two head-only count() queries
  // return the section totals as two integers, and embedding questions(section)
  // on the attempts read makes Postgres do the join, so the only rows that
  // cross the wire are the student's own attempts (tens, not thousands).
  //
  // The .order("id") on the attempts read is load-bearing, not tidiness.
  // fetchAllRows pages with .range(), which is OFFSET/LIMIT, and OFFSET
  // without an ORDER BY has no defined row order in Postgres: the same row can
  // come back on two pages while another never appears at all. Without it the
  // section totals drifted between loads of unchanged data - "Math 11 of 1697"
  // became "Math 12 of 1697" on a reload with nothing answered in between.
  // id is the primary key, so it is unique and the paging is stable.
  const [mathTotal, rwTotal, attempts] = await Promise.all([
    countSection(supabase, "math"),
    countSection(supabase, "rw"),
    fetchAllRows<AttemptRow>((from, to) =>
      supabase
        .from("question_attempts")
        .select("is_correct, answered_at, saved, questions(section)")
        .eq("user_id", userId)
        .order("id")
        .range(from, to)
    ),
  ]);

  const totals = new Map<Section, { total: number; solved: number }>([
    ["math", { total: mathTotal, solved: 0 }],
    ["rw", { total: rwTotal, solved: 0 }],
  ]);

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
    const section = sectionOf(a);
    // Guarded even though the foreign key makes a sectionless attempt
    // impossible: an unknown section must not throw on the totals lookup.
    if (section && totals.has(section)) {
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

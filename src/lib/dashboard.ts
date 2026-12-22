"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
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
  // The answer standing NOW is right. This and mistakeCount are not two halves
  // of totalAnswered: a question that was missed and then corrected is in both.
  // The filter screen's "correct" chip leaves those out and is smaller, which is
  // why the two have different names on screen - COUNT_NAMES in
  // practice-filters.ts.
  totalCorrect: number;
  // totalCorrect as a share of totalAnswered; null with no attempts yet.
  accuracyPercent: number | null;
  savedCount: number;
  // "Questions I have EVER got wrong", which is exactly what the Mistakes page
  // this number links to lists.
  mistakeCount: number;
  streakDays: number;
  practicedToday: boolean;
  // Question-bank questions only. A mock exam counts towards the streak and
  // the strip below, but its answers are not question-bank answers.
  answeredLast7Days: number;
  last7Days: { day: string; practiced: boolean }[]; // oldest first, mock days included
  // The section of the most recently answered question, so the dashboard can
  // offer one tap back into practice instead of making a returning student
  // walk the section screen and the filter screen again. null before the
  // student has answered anything.
  resumeSection: Section | null;
};

// THE WHOLE HOME SCREEN IS ONE ROW NOW.
//
// WHAT THIS USED TO DO. /app is the most-visited page in the product, and it
// read the student's ENTIRE answer history to produce about ten scalars:
// fetchAllRows over question_attempts with an embedded questions(section)
// join and no cap - up to 3,287 rows over four SERIAL pages at a measured 208
// bytes a row - then folded it in JavaScript. Two head-only count queries, two
// dependent mock reads and a past-paper read sat beside it, so a home screen
// was six round trips at best and nine as a student worked through the bank,
// on the mobile connections this app is built for. At 10,000 students that is
// the single heaviest read in the product, and it computes nothing Postgres
// could not have computed itself.
//
// dashboard_stats (migration 20260910190000) does the fold in SQL and returns
// one row of scalars. Every rule the JavaScript encoded moved with it, and the
// reasoning for each is written down beside it in the migration rather than
// duplicated here - the ever-wrong mistake rule, "correct" meaning the answer
// standing now, both ends of a mock module, Past Papers counting as practice,
// answered_days holding the days between the first and the last, and the
// Tashkent day boundary.
//
// VERIFIED BEFORE SWITCHING, which is the only reason to move a fold: the RPC
// was run against the three live accounts with the most history and compared
// field by field with the JavaScript it replaces. Every number matched -
// including the streak formula, which was checked separately against seven
// synthetic day sets because no live account currently has a streak.
//
// HOW IT CANNOT RETURN ANOTHER STUDENT'S ROWS (CLAUDE.md non-negotiable #3).
// Four things, and they are independent:
//   1. This function takes NO argument. There is no id a caller could
//      substitute; p_user_id is the one getCurrentUserId() got from Clerk.
//   2. Inside the RPC, all three user-owned tables - question_attempts,
//      mock_sessions, past_paper_attempts - carry `user_id = p_user_id` in
//      their own WHERE. mock_session_modules has no user_id at all and is
//      reachable only through a join to the filtered mock_sessions, which is
//      the same two-step this file used to do in two round trips.
//   3. It returns SCALARS. There is no row shape in the result that could
//      carry another student's answers even if a filter were missed.
//   4. It is `security invoker`, and EXECUTE is revoked from public, anon and
//      authenticated and granted to service_role alone, so the browser cannot
//      reach it even holding the public anon key.
//
// IF THE HOME SCREEN SAYS THE FUNCTION IS MISSING, migration 20260910190000
// has not been applied yet. That is the one place to look, and it is
// deliberately a loud error rather than a quiet fallback to the old read: a
// dashboard silently taking nine round trips per visit is exactly the failure
// this change exists to remove, and a fallback would hide it.

// One row of scalars, exactly as dashboard_stats returns them. bigint arrives
// as a string through PostgREST, so every count is cast to int in SQL AND run
// through Number() here - the same belt-and-braces question_choice_counts uses.
type DashboardStatsRow = {
  math_total: number | string;
  rw_total: number | string;
  math_solved: number | string;
  rw_solved: number | string;
  total_answered: number | string;
  total_correct: number | string;
  saved_count: number | string;
  mistake_count: number | string;
  answered_last_7_days: number | string;
  resume_section: Section | null;
  streak_days: number | string;
  practiced_today: boolean;
  // The Tashkent days inside the seven-day window on which this student did
  // anything at all. The strip is built from it below rather than in SQL, so
  // the shape the UI reads stays spelled out in TypeScript.
  recent_days: string[] | null;
};

// Students are in Uzbekistan, so "today" means today in Tashkent (UTC+5), not
// UTC - otherwise an evening session rolls over to "tomorrow" at 7pm local and
// quietly breaks the streak the student just earned. The RPC uses
// `at time zone 'Asia/Tashkent'` for the same reason and for the same days;
// Tashkent has no daylight saving, so the two agree by construction.
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

function tashkentToday(): string {
  return new Date(Date.now() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(dayKey: string, delta: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data, error } = await supabase
    .rpc("dashboard_stats", { p_user_id: userId })
    .single<DashboardStatsRow>();
  if (error) throw new Error(error.message);

  const n = (v: number | string | null | undefined): number => Number(v ?? 0);
  const totalAnswered = n(data.total_answered);
  const totalCorrect = n(data.total_correct);

  const sectionTotals: Record<Section, { total: number; solved: number }> = {
    math: { total: n(data.math_total), solved: n(data.math_solved) },
    rw: { total: n(data.rw_total), solved: n(data.rw_solved) },
  };

  const today = tashkentToday();
  const practisedDays = new Set(data.recent_days ?? []);

  return {
    sections: (["math", "rw"] as const).map((section) => {
      const t = sectionTotals[section];
      return {
        section,
        total: t.total,
        solved: t.solved,
        // Mirrors practice.ts's skill-level rule: a percentage of fewer than
        // ten questions is noise, so it is not shown at all.
        solvedPercent: t.total < 10 ? null : Math.round((t.solved / t.total) * 100),
      };
    }),
    totalAnswered,
    totalCorrect,
    accuracyPercent: totalAnswered === 0 ? null : Math.round((totalCorrect / totalAnswered) * 100),
    savedCount: n(data.saved_count),
    mistakeCount: n(data.mistake_count),
    streakDays: n(data.streak_days),
    practicedToday: data.practiced_today,
    answeredLast7Days: n(data.answered_last_7_days),
    // Oldest first, seven entries, mock and past-paper days included - the RPC
    // returns only the days inside this window that the student practised on,
    // so the shape the strip renders is built here where it can be read.
    last7Days: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { day, practiced: practisedDays.has(day) };
    }),
    resumeSection: data.resume_section,
  };
}

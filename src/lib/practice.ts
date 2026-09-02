import { createServerSupabaseClient } from "@/lib/supabase/server";
import { emptyMatrix, type Difficulty, type SkillMatrix } from "@/lib/practice-filters";

export type Section = "math" | "rw";
// Re-exported as types only (never as values) on purpose: this file is
// server-only (it imports the Supabase server client below), so a client
// component must pull countMatching/sumMatrices straight from
// practice-filters.ts instead of through here - see FilterTree.tsx.
export type { Difficulty, Status, SkillMatrix } from "@/lib/practice-filters";

export type SkillStat = {
  skill: string;
  total: number;
  solved: number;
  solvedPercent: number | null; // null when total < 10 - not meaningful yet
  incorrectCount: number;
  lastPracticedAt: string | null;
  matrix: SkillMatrix;
};

export type DomainGroup = {
  domain: string;
  skills: SkillStat[];
};

// One grouped aggregate, not two full table scans.
//
// This used to fetch EVERY question row in the section plus the student's
// ENTIRE question_attempts history and fold them in JavaScript. Math is 1,697
// rows against Supabase's 1,000-row page, so the questions read alone was two
// sequential round trips. And because the "N match" footer is a server action
// - and a Next server action re-renders the route that hosts it - the whole
// cost was paid again on every single filter chip tap.
//
// The database does the grouping now: one row per
// domain x skill x difficulty x answer-state x marked, which is 66 rows for
// math rather than 1,697, in one round trip. Migration 20260902030000 carries
// the full reasoning, including the OFFSET-without-ORDER-BY bug that the old
// paged read had and an aggregate cannot have.
export async function getFilterTree(userId: string, section: Section): Promise<DomainGroup[]> {
  const supabase = createServerSupabaseClient();

  const { data, error } = await supabase.rpc("question_filter_tree", {
    p_user_id: userId,
    p_section: section,
  });
  // A failure here would silently render an empty question bank, which reads
  // to a student as "there are no questions" rather than "something broke".
  if (error) throw error;

  type AggregateRow = {
    domain: string;
    skill: string;
    difficulty: Difficulty;
    primary_status: "unanswered" | "correct" | "incorrect";
    marked: boolean;
    n: number | string;
    last_answered_at: string | null;
  };

  type Accum = {
    total: number;
    solved: number;
    incorrectCount: number;
    lastPracticedAt: string | null;
    matrix: SkillMatrix;
  };

  const domains = new Map<string, Map<string, Accum>>();
  for (const row of (data ?? []) as AggregateRow[]) {
    if (!domains.has(row.domain)) domains.set(row.domain, new Map());
    const skills = domains.get(row.domain)!;
    if (!skills.has(row.skill)) {
      skills.set(row.skill, { total: 0, solved: 0, incorrectCount: 0, lastPracticedAt: null, matrix: emptyMatrix() });
    }
    const stat = skills.get(row.skill)!;

    // count(*) is a bigint, and PostgREST is entitled to hand a bigint back as
    // a string rather than a number - coerce rather than trust the shape.
    const n = Number(row.n);
    stat.total += n;

    const cell = stat.matrix[row.difficulty][row.primary_status];
    if (row.marked) cell.marked += n;
    else cell.unmarked += n;

    // "Answered" is a non-null selected_choice, which is precisely what the
    // aggregate's non-"unanswered" buckets mean - the same rule
    // getFilteredQuestionIds uses, so a status chip's count never disagrees
    // with what pressing Start actually draws.
    if (row.primary_status !== "unanswered") {
      stat.solved += n;
      if (row.primary_status === "incorrect") stat.incorrectCount += n;
      if (row.last_answered_at && (!stat.lastPracticedAt || row.last_answered_at > stat.lastPracticedAt)) {
        stat.lastPracticedAt = row.last_answered_at;
      }
    }
  }

  return [...domains.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([domain, skills]) => ({
      domain,
      skills: [...skills.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([skill, s]) => ({
          skill,
          total: s.total,
          solved: s.solved,
          solvedPercent: s.total < 10 ? null : Math.round((s.solved / s.total) * 100),
          incorrectCount: s.incorrectCount,
          lastPracticedAt: s.lastPracticedAt,
          matrix: s.matrix,
        })),
    }));
}

// "X of Y solved" percent, 4-tier per the build spec: 0-32 red, 33-64
// orange, 65-85 yellow, 86-100 green.
export function percentColor(percent: number): string {
  if (percent <= 32) return "text-red";
  if (percent <= 64) return "text-orange";
  if (percent <= 85) return "text-yellow";
  return "text-green";
}

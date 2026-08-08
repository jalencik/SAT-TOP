import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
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

// Fetches every question in a section (id/domain/skill/difficulty only -
// cheap columns) plus the signed-in user's attempts, and folds them into
// per-skill stats, including a small difficulty x status matrix. public.
// questions is small enough (a few thousand rows) that doing this in one
// pass beats N+1 queries per skill.
export async function getFilterTree(userId: string, section: Section): Promise<DomainGroup[]> {
  const supabase = createServerSupabaseClient();

  const [questions, attempts] = await Promise.all([
    fetchAllRows<{ id: string; domain: string; skill: string; difficulty: Difficulty }>((from, to) =>
      supabase.from("questions").select("id, domain, skill, difficulty").eq("section", section).range(from, to)
    ),
    fetchAllRows<{
      question_id: string;
      selected_choice: string | null;
      is_correct: boolean | null;
      answered_at: string | null;
      marked_for_review: boolean;
    }>((from, to) =>
      supabase
        .from("question_attempts")
        .select("question_id, selected_choice, is_correct, answered_at, marked_for_review")
        .eq("user_id", userId)
        .range(from, to)
    ),
  ]);

  const attemptByQuestion = new Map(attempts.map((a) => [a.question_id, a]));

  type Accum = {
    total: number;
    solved: number;
    incorrectCount: number;
    lastPracticedAt: string | null;
    matrix: SkillMatrix;
  };

  const domains = new Map<string, Map<string, Accum>>();
  for (const q of questions) {
    if (!domains.has(q.domain)) domains.set(q.domain, new Map());
    const skills = domains.get(q.domain)!;
    if (!skills.has(q.skill)) {
      skills.set(q.skill, { total: 0, solved: 0, incorrectCount: 0, lastPracticedAt: null, matrix: emptyMatrix() });
    }
    const stat = skills.get(q.skill)!;
    stat.total++;

    // "Answered" mirrors getFilteredQuestionIds' definition exactly (a
    // non-null selected_choice) - same rule, two files, so a status filter
    // never disagrees with the count shown while choosing it.
    const attempt = attemptByQuestion.get(q.id);
    const answered = !!attempt?.selected_choice;
    const marked = attempt?.marked_for_review ?? false;
    const primary: "unanswered" | "correct" | "incorrect" = !answered
      ? "unanswered"
      : attempt!.is_correct
        ? "correct"
        : "incorrect";
    const cell = stat.matrix[q.difficulty][primary];
    if (marked) cell.marked++;
    else cell.unmarked++;

    if (answered) {
      stat.solved++;
      if (primary === "incorrect") stat.incorrectCount++;
      if (attempt?.answered_at && (!stat.lastPracticedAt || attempt.answered_at > stat.lastPracticedAt)) {
        stat.lastPracticedAt = attempt.answered_at;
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

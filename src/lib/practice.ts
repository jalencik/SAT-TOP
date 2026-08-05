import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

export type Section = "math" | "rw";
export type Difficulty = "E" | "M" | "H";
export type Status = "unanswered" | "correct" | "incorrect" | "marked";

export type SkillStat = {
  skill: string;
  total: number;
  solved: number;
  solvedPercent: number | null; // null when total < 10 - not meaningful yet
};

export type DomainGroup = {
  domain: string;
  skills: SkillStat[];
};

// Fetches every question in a section (id/domain/skill/difficulty only -
// cheap columns) plus the signed-in user's attempts, and folds them into
// per-skill stats. public.questions is small enough (a few thousand rows)
// that doing this in one pass beats N+1 queries per skill.
export async function getFilterTree(userId: string, section: Section): Promise<DomainGroup[]> {
  const supabase = createServerSupabaseClient();

  const [questions, attempts] = await Promise.all([
    fetchAllRows<{ id: string; domain: string; skill: string }>((from, to) =>
      supabase.from("questions").select("id, domain, skill").eq("section", section).range(from, to)
    ),
    fetchAllRows<{ question_id: string; is_correct: boolean | null; answered_at: string | null }>((from, to) =>
      supabase
        .from("question_attempts")
        .select("question_id, is_correct, answered_at")
        .eq("user_id", userId)
        .range(from, to)
    ),
  ]);

  const attemptByQuestion = new Map(attempts.map((a) => [a.question_id, a]));

  const domains = new Map<string, Map<string, { total: number; solved: number; correct: number }>>();
  for (const q of questions) {
    if (!domains.has(q.domain)) domains.set(q.domain, new Map());
    const skills = domains.get(q.domain)!;
    if (!skills.has(q.skill)) skills.set(q.skill, { total: 0, solved: 0, correct: 0 });
    const stat = skills.get(q.skill)!;
    stat.total++;
    const attempt = attemptByQuestion.get(q.id);
    if (attempt?.answered_at) {
      stat.solved++;
      if (attempt.is_correct) stat.correct++;
    }
  }

  return [...domains.entries()].map(([domain, skills]) => ({
    domain,
    skills: [...skills.entries()].map(([skill, s]) => ({
      skill,
      total: s.total,
      solved: s.solved,
      solvedPercent: s.total < 10 ? null : Math.round((s.solved / s.total) * 100),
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

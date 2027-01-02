import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { questionCardHtml } from "@/lib/question-card-text";
import type { QuestionListItem } from "@/lib/practice-session";
import type { ReviewRow } from "@/lib/mock-review-grade";
import type { Section } from "@/lib/practice";

// THE MISTAKE NOTEBOOK (SAT TOP Pro). The rules live in the database, in
// migration 20270102170000: a wrong answer opens an entry, and two right
// answers in a row on the same skill close it. This file only reads the open
// entries, adds a finished mock's mistakes, and picks the similar questions a
// notebook sitting mixes in.
//
// THE TABLE ARRIVES SEPARATELY FROM THE CODE. Until the owner has run the SQL,
// every read here answers "not ready" rather than throwing, and nothing a
// student does elsewhere depends on it.

export type NotebookItem = QuestionListItem & {
  source: "practice" | "mock";
  rightInARow: number;
  addedAt: string;
};

export type Notebook = { ready: boolean; items: NotebookItem[] };

function notReady(error: { code?: string } | null): boolean {
  return ["PGRST205", "42P01", "PGRST202", "42883"].includes(error?.code ?? "");
}

type CardRow = {
  id: string;
  section: Section;
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  card_html: string;
  source: "practice" | "mock";
  right_in_a_row: number;
  added_at: string;
};

/** The student's open entries, oldest first. userId must be the signed-in student's. */
export async function readNotebook(userId: string): Promise<Notebook> {
  const { data, error } = await createServerSupabaseClient().rpc("notebook_question_cards", { p_user_id: userId });
  if (notReady(error)) return { ready: false, items: [] };
  if (error) throw error;
  return {
    ready: true,
    items: ((data ?? []) as CardRow[]).map((r) => ({
      id: r.id,
      section: r.section,
      domain: r.domain,
      skill: r.skill,
      difficulty: r.difficulty,
      cardHtml: questionCardHtml(r.card_html),
      wrongCount: 0,
      source: r.source,
      rightInARow: r.right_in_a_row,
      addedAt: r.added_at,
    })),
  };
}

/** How many entries are open, or null before the notebook exists. */
export async function countOpenNotebook(userId: string): Promise<number | null> {
  const { count, error } = await createServerSupabaseClient()
    .from("notebook_entries")
    .select("question_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("cleared_at", null);
  if (notReady(error)) return null;
  if (error) throw error;
  return count ?? 0;
}

/**
 * A finished mock's wrong and blank answers, into the notebook. Called with the
 * rows of a review that getMockReview has already proved is this student's.
 * An entry that is already there stays as it is. Never a reason for the
 * results screen to fail, so a failure is only logged.
 */
export async function addMockMistakes(userId: string, rows: readonly ReviewRow[]): Promise<void> {
  const missed = rows.filter((r) => !r.withheld && r.skill && (r.verdict === "incorrect" || r.verdict === "omitted"));
  if (missed.length === 0) return;
  const { error } = await createServerSupabaseClient()
    .from("notebook_entries")
    .upsert(
      missed.map((r) => ({
        user_id: userId,
        question_id: r.questionId,
        section: r.section,
        skill: r.skill,
        source: "mock",
      })),
      { onConflict: "user_id,question_id", ignoreDuplicates: true }
    );
  if (error && !notReady(error)) console.error("[notebook] a mock's mistakes were not added:", error);
}

// How many open entries a sitting takes, leaving room for a similar question
// beside each one inside the practice screen's 50.
const SITTING_ENTRIES = 25;

/**
 * The order of a notebook sitting: each open entry, oldest first, followed by
 * one question of the same skill the student has never answered - the
 * "similar question" that shows whether the method, and not the letter, was
 * learnt. A skill gets one similar question per sitting.
 */
export async function notebookSitting(userId: string): Promise<string[]> {
  const { items } = await readNotebook(userId);
  const entries = items.slice(0, SITTING_ENTRIES);
  if (entries.length === 0) return [];

  const skills = [...new Set(entries.map((e) => e.skill))];
  const similar = await similarQuestions(userId, skills, new Set(items.map((i) => i.id)));

  const order: string[] = [];
  const used = new Set<string>();
  for (const e of entries) {
    order.push(e.id);
    const extra = similar.get(e.skill);
    if (extra && !used.has(e.skill)) {
      order.push(extra);
      used.add(e.skill);
    }
  }
  return order;
}

async function similarQuestions(userId: string, skills: string[], exclude: Set<string>): Promise<Map<string, string>> {
  const supabase = createServerSupabaseClient();
  const found = await Promise.all(
    skills.map((skill) => supabase.from("questions").select("id").eq("skill", skill).order("id").limit(80))
  );
  const candidates = new Map<string, string[]>();
  found.forEach(({ data, error }, i) => {
    if (error) throw error;
    candidates.set(skills[i], ((data ?? []) as { id: string }[]).map((r) => r.id).filter((id) => !exclude.has(id)));
  });
  const all = [...candidates.values()].flat();
  if (all.length === 0) return new Map();

  // CLAUDE.md #3: this student's own attempts only.
  const { data: seen, error } = await supabase
    .from("question_attempts")
    .select("question_id")
    .eq("user_id", userId)
    .in("question_id", all.slice(0, 900));
  if (error) throw error;
  const answered = new Set(((seen ?? []) as { question_id: string }[]).map((r) => r.question_id));

  // A different one each day, so a second sitting is not the same set again.
  const day = Math.floor(Date.now() / 86_400_000);
  const picked = new Map<string, string>();
  for (const [skill, ids] of candidates) {
    const fresh = ids.filter((id) => !answered.has(id));
    if (fresh.length > 0) picked.set(skill, fresh[day % fresh.length]);
  }
  return picked;
}

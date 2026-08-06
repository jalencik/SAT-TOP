"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isAnswerCorrect } from "@/lib/answer-check";
import type { Section } from "@/lib/practice";

export type Choice = { label: string; html: string };
export type QuestionData = {
  id: string;
  section: Section;
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  questionType: "mcq" | "spr";
  stimulusHtml: string | null;
  stemHtml: string;
  choices: Choice[] | null;
  correctAnswer: string;
  rationaleHtml: string;
};

export type AttemptState = {
  selectedChoice: string | null;
  isCorrect: boolean | null;
  markedForReview: boolean;
  saved: boolean;
};

export type FilterParams = {
  skills?: string[];
  difficulty?: string[]; // 'E' | 'M' | 'H'
  status?: string[]; // 'unanswered' | 'correct' | 'incorrect' | 'marked'
};

export async function getFilteredQuestionIds(section: Section, filters: FilterParams): Promise<string[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  let ids = await fetchAllRows<{ id: string }>((from, to) => {
    let query = supabase.from("questions").select("id").eq("section", section);
    if (filters.skills?.length) query = query.in("skill", filters.skills);
    if (filters.difficulty?.length) query = query.in("difficulty", filters.difficulty);
    return query.range(from, to);
  }).then((rows) => rows.map((q) => q.id));

  if (filters.status?.length) {
    const attempts = await fetchAllRows<{
      question_id: string;
      selected_choice: string | null;
      is_correct: boolean | null;
      marked_for_review: boolean;
    }>((from, to) =>
      supabase
        .from("question_attempts")
        .select("question_id, selected_choice, is_correct, marked_for_review")
        .eq("user_id", userId)
        .range(from, to)
    );
    const byId = new Map(attempts.map((a) => [a.question_id, a]));
    const statuses = new Set(filters.status);
    ids = ids.filter((id) => {
      const a = byId.get(id);
      const answered = !!a?.selected_choice;
      if (statuses.has("unanswered") && !answered) return true;
      if (statuses.has("correct") && answered && a!.is_correct) return true;
      if (statuses.has("incorrect") && answered && a!.is_correct === false) return true;
      if (statuses.has("marked") && a?.marked_for_review) return true;
      return false;
    });
  }

  return ids;
}

export async function getQuestionWithAttempt(
  id: string
): Promise<{ question: QuestionData; attempt: AttemptState }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const [{ data: q, error: qErr }, { data: a, error: aErr }] = await Promise.all([
    supabase
      .from("questions")
      .select(
        "id, section, domain, skill, difficulty, question_type, stimulus_html, stem_html, choices, correct_answer, rationale_html"
      )
      .eq("id", id)
      .single(),
    supabase
      .from("question_attempts")
      .select("selected_choice, is_correct, marked_for_review, saved")
      .eq("user_id", userId)
      .eq("question_id", id)
      .maybeSingle(),
  ]);
  if (qErr) throw qErr;
  if (aErr) throw aErr;

  return {
    question: {
      id: q.id,
      section: q.section,
      domain: q.domain,
      skill: q.skill,
      difficulty: q.difficulty,
      questionType: q.question_type,
      stimulusHtml: q.stimulus_html,
      stemHtml: q.stem_html,
      choices: q.choices,
      correctAnswer: q.correct_answer,
      rationaleHtml: q.rationale_html,
    },
    attempt: {
      selectedChoice: a?.selected_choice ?? null,
      isCorrect: a?.is_correct ?? null,
      markedForReview: a?.marked_for_review ?? false,
      saved: a?.saved ?? false,
    },
  };
}

// Writes the instant an answer is picked - never held in memory until submit
// (CLAUDE.md non-negotiable #5, and the exact mechanism Phase 5's mock
// session runtime will reuse).
export async function submitAnswer(
  questionId: string,
  questionType: "mcq" | "spr",
  choice: string,
  correctAnswer: string
): Promise<{ isCorrect: boolean }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const isCorrect = isAnswerCorrect(questionType, choice, correctAnswer);

  // "How many times I have mistaken" is a running total across attempts, so it
  // has to be read before the upsert overwrites the row. A student can only
  // answer one question at a time, so a read-then-write is safe here.
  const { data: existing } = await supabase
    .from("question_attempts")
    .select("wrong_count")
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .maybeSingle();
  const wrongCount = (existing?.wrong_count ?? 0) + (isCorrect ? 0 : 1);

  const { error } = await supabase.from("question_attempts").upsert(
    {
      user_id: userId,
      question_id: questionId,
      selected_choice: choice,
      is_correct: isCorrect,
      wrong_count: wrongCount,
      answered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;

  return { isCorrect };
}

export async function setMarkedForReview(questionId: string, marked: boolean): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("question_attempts").upsert(
    { user_id: userId, question_id: questionId, marked_for_review: marked, updated_at: new Date().toISOString() },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;
}

export async function setSaved(questionId: string, saved: boolean): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("question_attempts").upsert(
    { user_id: userId, question_id: questionId, saved, updated_at: new Date().toISOString() },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;
}

export type QuestionListItem = {
  id: string;
  section: Section;
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  preview: string;
  wrongCount: number;
};

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const codePoint = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isNaN(codePoint) ? match : String.fromCodePoint(codePoint);
    }
    return HTML_ENTITIES[code.toLowerCase()] ?? match;
  });
}

// Flattening MathML into plain text produces garbage: a fraction like 3 over 2
// loses its bar and reads as "3 2", and "12x+28 over 4" became
// "12 x + 28 4". Whole <math> blocks are dropped instead, leaving the readable
// prose - a preview is for recognising the question, not for doing it.
function stripHtmlPreview(html: string, maxLen = 140): string {
  const withoutMath = html.replace(/<math[\s\S]*?<\/math>/gi, " ");
  const text = decodeHtmlEntities(withoutMath.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
  // Some questions are nothing but an equation; say so rather than show "".
  if (text.length < 12) return "Equation-only question — open to view it.";
  return text.length > maxLen ? `${text.slice(0, maxLen).trimEnd()}…` : text;
}

async function getQuestionsByAttemptFlag(
  userId: string,
  column: "saved" | "is_correct",
  value: boolean
): Promise<QuestionListItem[]> {
  const supabase = createServerSupabaseClient();
  const { data: attempts, error: aErr } = await supabase
    .from("question_attempts")
    .select("question_id, updated_at, wrong_count")
    .eq("user_id", userId)
    .eq(column, value)
    .order("updated_at", { ascending: false });
  if (aErr) throw aErr;
  const ids = (attempts ?? []).map((a) => a.question_id as string);
  if (ids.length === 0) return [];
  const wrongById = new Map((attempts ?? []).map((a) => [a.question_id as string, a.wrong_count as number]));

  const { data: questions, error: qErr } = await supabase
    .from("questions")
    .select("id, section, domain, skill, difficulty, stem_html")
    .in("id", ids);
  if (qErr) throw qErr;

  const byId = new Map((questions ?? []).map((q) => [q.id as string, q]));
  return ids
    .map((id) => byId.get(id))
    .filter((q): q is NonNullable<typeof q> => q != null)
    .map((q) => ({
      id: q.id,
      section: q.section,
      domain: q.domain,
      skill: q.skill,
      difficulty: q.difficulty,
      preview: stripHtmlPreview(q.stem_html),
      wrongCount: wrongById.get(q.id) ?? 0,
    }));
}

export async function getSavedQuestions(): Promise<QuestionListItem[]> {
  const userId = await getCurrentUserId();
  return getQuestionsByAttemptFlag(userId, "saved", true);
}

export async function getMistakeQuestions(): Promise<QuestionListItem[]> {
  const userId = await getCurrentUserId();
  return getQuestionsByAttemptFlag(userId, "is_correct", false);
}

// Community stat: % of students who currently have each choice selected.
// Only meaningful once a question has real volume - Phase 3 decides the
// display threshold; this just returns the raw counts.
export async function getChoiceStats(questionId: string): Promise<{ choice: string; count: number }[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("question_attempts")
    .select("selected_choice")
    .eq("question_id", questionId)
    .not("selected_choice", "is", null);
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const c = row.selected_choice as string;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()].map(([choice, count]) => ({ choice, count }));
}

// Phase 3, build spec: "the data is worthless until roughly 30 responses
// exist per question. Collect from the first student; show the percentages
// only once a question crosses the threshold. Nothing is more obviously fake
// than '100% of users chose B' on a sample of one." Returns null below the
// threshold - the caller must not render anything in that case, not a
// skeleton or a zeroed bar.
const COMMUNITY_STAT_THRESHOLD = 30;

export type CommunityChoiceStat = { choice: string; percent: number };

export async function getCommunityStats(questionId: string): Promise<CommunityChoiceStat[] | null> {
  const rows = await getChoiceStats(questionId);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total < COMMUNITY_STAT_THRESHOLD) return null;
  return rows
    .map((r) => ({ choice: r.choice, percent: Math.round((r.count / total) * 100) }))
    .sort((a, b) => a.choice.localeCompare(b.choice));
}

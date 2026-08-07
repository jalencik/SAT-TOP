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

export type PoolOptions = {
  // Drops every question this student has already answered, so a second
  // practice session does not hand back questions from the first.
  //
  // The caller decides when this is safe, and it is NOT always safe: the
  // `status` filter below offers correct / incorrect / marked, and every
  // question in those sets is by definition already answered. Switching this
  // on alongside them would return an empty list and quietly break mistake
  // review. See the guard in the practice route.
  excludeAnswered?: boolean;
};

export async function getFilteredQuestionIds(
  section: Section,
  filters: FilterParams,
  options: PoolOptions = {}
): Promise<string[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  let ids = await fetchAllRows<{ id: string }>((from, to) => {
    let query = supabase.from("questions").select("id").eq("section", section);
    if (filters.skills?.length) query = query.in("skill", filters.skills);
    if (filters.difficulty?.length) query = query.in("difficulty", filters.difficulty);
    // .order("id") is not decoration. fetchAllRows pages with .range(), which is
    // OFFSET/LIMIT, and OFFSET without an ORDER BY has no defined row order in
    // Postgres - the same row can come back on two pages while another never
    // appears at all. Math is 1,697 rows against a 1,000-row page, so this
    // query has always been in the range where that bites.
    return query.order("id").range(from, to);
  }).then((rows) => rows.map((q) => q.id));

  if (options.excludeAnswered) {
    // Paged, like every other read of this table: a student well into the
    // 3,287-question bank has more than 1,000 attempts, and an unbounded
    // select would silently return only the first 1,000 - which here would
    // mean handing back questions they had already answered.
    const answered = await fetchAllRows<{ question_id: string }>((from, to) =>
      supabase
        .from("question_attempts")
        .select("question_id")
        .eq("user_id", userId)
        .not("selected_choice", "is", null)
        .range(from, to)
    );
    const answeredIds = new Set(answered.map((a) => a.question_id));
    ids = ids.filter((id) => !answeredIds.has(id));
  }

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
        .order("question_id")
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

// ONE rule for "what does this filter actually give the student", in one place.
//
// Before this, the rule lived inline in the practice page and nothing else
// could see it - which is why the Start button's number was computed from a
// completely different sum and disagreed with the session it started.
// The page and the filter screen's live count both go through here now, so the
// number on the button and the questions behind it cannot drift apart.
//
// The status choice is authoritative. It already states which answered or
// unanswered set the student wants, so excludeAnswered must NOT also be applied
// on top of it: "Correct" plus "drop everything you have answered" is a
// guaranteed empty list, and "Unanswered" plus the same thing is a filter that
// silently does nothing because the default pool was already unanswered-only.
export type ResolvedPool = { ids: string[]; reusingAnswered: boolean };

export async function resolveFilteredPool(
  section: Section,
  filters: FilterParams
): Promise<ResolvedPool> {
  const hasStatus = (filters.status?.length ?? 0) > 0;

  let ids = await getFilteredQuestionIds(section, filters, { excludeAnswered: !hasStatus });

  // "Do not repeat completed questions unless necessary." Necessary means the
  // student has answered everything matching this filter - going over seen
  // questions beats a dead end, and the summary tells them that is what is
  // happening. Only applies when no status was chosen; a status filter that
  // matches nothing genuinely matches nothing.
  if (ids.length === 0 && !hasStatus) {
    ids = await getFilteredQuestionIds(section, filters, { excludeAnswered: false });
    return { ids, reusingAnswered: ids.length > 0 };
  }
  return { ids, reusingAnswered: false };
}

// How many questions the current filter matches, for the filter screen's live
// count. Returns a number and nothing else - the ids are not needed in the
// browser here, and 1,697 UUIDs is ~65 KB this student's phone should not pay
// for just to see a total.
export async function countFilteredQuestions(
  section: Section,
  filters: FilterParams
): Promise<number> {
  const { ids } = await resolveFilteredPool(section, filters);
  return ids.length;
}

// The mock exam deliberately never sends correct_answer or rationale_html to
// the browser - that would be an answer key. But practice mode reads the same
// questions table and does send them, so without this guard a student could
// sit an exam, copy a question id out of the page, and look the answer up
// through practice mode in a second tab. The exam's careful exclusion is only
// worth anything if this door is closed too.
async function assertNotInLiveExam(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string,
  questionId: string
): Promise<void> {
  const { data: sessions, error } = await supabase
    .from("mock_sessions")
    .select("mock_id")
    .eq("user_id", userId)
    .eq("status", "in_progress");
  if (error) throw error;
  // Fast path: no exam underway, which is the normal case.
  if (!sessions || sessions.length === 0) return;

  const mockIds = sessions.map((s) => s.mock_id as string);
  const { data: modules, error: moduleError } = await supabase
    .from("mock_modules")
    .select("id")
    .in("mock_id", mockIds);
  if (moduleError) throw moduleError;
  if (!modules || modules.length === 0) return;

  const { data: match, error: matchError } = await supabase
    .from("mock_questions")
    .select("question_id")
    .eq("question_id", questionId)
    .in(
      "mock_module_id",
      modules.map((m) => m.id as string)
    )
    .limit(1);
  if (matchError) throw matchError;
  if (match && match.length > 0) {
    throw new Error("This question is part of a mock exam you have in progress.");
  }
}

export async function getQuestionWithAttempt(
  id: string
): Promise<{ question: QuestionData; attempt: AttemptState }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  await assertNotInLiveExam(supabase, userId, id);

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
// The correct answer is read from the database here, never accepted from the
// caller. This is a public endpoint: when it took the answer key as an
// argument, a student could call it with their own key and record a perfect
// score, which then fed the dashboard, the Mistakes list and the accuracy an
// admin sees on the accounts screen.
export async function submitAnswer(
  questionId: string,
  choice: string
): Promise<{ isCorrect: boolean }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: key, error: keyError } = await supabase
    .from("questions")
    .select("question_type, correct_answer")
    .eq("id", questionId)
    .single();
  if (keyError) throw keyError;
  const isCorrect = isAnswerCorrect(key.question_type, choice, key.correct_answer);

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
  // Paged: a student working through a 3,287-question bank at 60% accuracy has
  // well over 1,000 incorrect attempts, and an unbounded select would silently
  // return only the first 1,000 - the Mistakes list would quietly stop showing
  // the rest with no error anywhere. This is the same truncation that already
  // shipped once on the dashboard.
  const attempts = await fetchAllRows<{
    question_id: string;
    updated_at: string;
    wrong_count: number;
  }>((from, to) =>
    supabase
      .from("question_attempts")
      .select("question_id, updated_at, wrong_count")
      .eq("user_id", userId)
      .eq(column, value)
      .order("updated_at", { ascending: false })
      .range(from, to)
  );
  const ids = attempts.map((a) => a.question_id);
  if (ids.length === 0) return [];
  const wrongById = new Map(attempts.map((a) => [a.question_id, a.wrong_count]));

  // .in() with several thousand ids also overflows the request URL, so the
  // lookup is chunked rather than sent as one enormous filter.
  const CHUNK = 400;
  const questions: { id: string; section: Section; domain: string; skill: string; difficulty: "E" | "M" | "H"; stem_html: string }[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const { data, error: qErr } = await supabase
      .from("questions")
      .select("id, section, domain, skill, difficulty, stem_html")
      .in("id", slice);
    if (qErr) throw qErr;
    questions.push(...((data ?? []) as typeof questions));
  }

  const byId = new Map(questions.map((q) => [q.id, q]));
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
// Not exported: it reads question_attempts with no user filter (by design -
// it is an aggregate across everyone) and it does not enforce the 30-response
// threshold. Exporting it from a "use server" file would publish both of those
// as an endpoint, letting a caller harvest the modal answer for every question
// in the bank. Only the threshold-enforcing getCommunityStats below is public.
async function getChoiceStats(questionId: string): Promise<{ choice: string; count: number }[]> {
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
  await getCurrentUserId();
  const rows = await getChoiceStats(questionId);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total < COMMUNITY_STAT_THRESHOLD) return null;
  return rows
    .map((r) => ({ choice: r.choice, percent: Math.round((r.count / total) * 100) }))
    .sort((a, b) => a.choice.localeCompare(b.choice));
}

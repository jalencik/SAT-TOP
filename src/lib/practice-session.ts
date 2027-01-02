"use server";

import { elapsedSecondsSince } from "@/lib/practice-elapsed";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { DEFAULT_TIMING_MODE, isTimingMode, type TimingMode } from "@/lib/practice-timing";
import { getAnnotations, type Annotation } from "@/lib/annotations";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows, idSlices } from "@/lib/supabase/fetch-all";
import { isAnswerCorrect } from "@/lib/answer-check";
import {
  answerOwnQuestion,
  pickOwnQuestion,
  flagOwnQuestion,
  getMarkedOwnIds,
  getOwnAttempts,
  getOwnQuestion,
  isBookOwnId,
  ownCard,
} from "@/lib/book-own-questions";
import type { DrawnSolution } from "@/lib/book-text";
import { renderableHtml } from "@/lib/mathml";
import { ATTEMPT_LIST, attemptAsShown, type AttemptListKind } from "@/lib/practice-filters";
import { questionCardHtml } from "@/lib/question-card-text";
import type { Section } from "@/lib/practice";
import {
  assertNotInLiveExam,
  isLiveExamLock,
  liveExamQuestionIds,
  liveMockIds,
  questionsOnMocks,
} from "@/lib/exam-containment";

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
  // Only on a question that stands in one of SAT TOP's books and not in the
  // bank (src/lib/book-own-questions.ts). It has no official explanation, so
  // rationaleHtml is empty and the book's own solution is what there is.
  own?: {
    // "SAT TOP HardBook, Practice 3, question 18"
    place: string;
    // How to type an answer that is not a plain number.
    hint: string | null;
    // Several numbers with a comma between them: the box keeps commas.
    takesList?: boolean;
    solution: DrawnSolution;
  };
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
      wrong_count: number | null;
      marked_for_review: boolean;
    }>((from, to) =>
      supabase
        .from("question_attempts")
        .select("question_id, selected_choice, is_correct, wrong_count, marked_for_review")
        .eq("user_id", userId)
        .order("question_id")
        .range(from, to)
    );
    const byId = new Map(attempts.map((a) => [a.question_id, a]));
    const statuses = new Set(filters.status);
    ids = ids.filter((id) => {
      const a = byId.get(id);
      const answered = !!a?.selected_choice;
      const everWrong = (a?.wrong_count ?? 0) > 0;
      if (statuses.has("unanswered") && !answered) return true;
      // "Correct" is now "right, and never wrong" - see the bucket definitions
      // in src/lib/practice-filters.ts. The wrong_count clause is not optional
      // decoration: correct and incorrect have to stay mutually exclusive, or
      // the client-side chip counts (which sum a matrix with one cell per
      // bucket) would count a re-picked question twice.
      if (statuses.has("correct") && answered && a!.is_correct === true && !everWrong) return true;
      // "Incorrect" means the same thing Mistakes means: a question this
      // student has EVER got wrong, not one whose latest answer happens to be
      // wrong. is_correct only ever holds the answer STANDING now, so a
      // question missed and then re-picked correctly used to fall out of this
      // chip entirely while still sitting in Mistakes - two screens telling a
      // student two different things about the same question. wrong_count
      // survives the re-pick (see submitAnswer), which is what makes the two
      // agree. Measured against the live table: 7 rows across 3 students join
      // this set, 0 leave it, and the result is row-for-row identical to what
      // getMistakeQuestions returns.
      //
      // `is_correct !== true` rather than `=== false` so a row that somehow
      // carries a null is_correct alongside a real answer lands in exactly one
      // bucket rather than none - the SQL below coalesces for the same reason.
      if (statuses.has("incorrect") && answered && (a!.is_correct !== true || everWrong)) return true;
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
// `ids` is now the DRAWN sample, not the whole matching pool, and poolSize is
// the size that sample came out of. They used to be the same array, with the
// caller slicing it - see the note on the RPC below for why that changed.
export type ResolvedPool = { ids: string[]; poolSize: number; reusingAnswered: boolean };

// Draws the session in ONE round trip, sampled in Postgres.
//
// This used to call getFilteredQuestionIds, which is the function 20260902060000
// measured at 2,355ms and replaced everywhere EXCEPT here: it pages every
// matching question id out of the database (RW is 1,590 rows against a
// 1,000-row page, so two sequential round trips and ~57 KB of UUID JSON into
// the Netlify function), then pages the student's ENTIRE question_attempts
// history on top of that, filters both in JavaScript, and keeps 25.
//
// So the "N match" number under the Start button was one fast RPC while the
// draw behind the same button was the slow original. That is the whole answer
// to "it is taking too much time to actually start those questions".
//
// question_filter_draw returns the sample and the pool size together from a
// single scan, so the two can never disagree - which matters, because the
// Start button promises the count and the session has to deliver it.
//
// WITHOUT THE QUESTIONS ON A MOCK THE STUDENT IS SITTING. Those cannot be
// opened in practice until the mock is over (exam-containment.ts), so drawn
// into a set they were cards that would not open: in a set of 25, usually one.
// The draw does not know about them, so it is asked for a few spares and the
// locked ones are dropped here. Which mocks are live is asked beside the draw,
// not before it, so Start waits no longer; a student sitting no mock, which is
// nearly everybody, stops there.
const MOCK_SPARES = 15;

async function drawPool(
  section: Section,
  filters: FilterParams,
  size: number,
  excludeAnswered: boolean
): Promise<{ ids: string[]; poolSize: number }> {
  const supabase = createServerSupabaseClient();
  const userId = await getCurrentUserId();
  const [{ data, error }, liveMocks] = await Promise.all([
    supabase.rpc("question_filter_draw", {
      p_user_id: userId,
      p_section: section,
      p_skills: filters.skills?.length ? filters.skills : null,
      p_difficulty: filters.difficulty?.length ? filters.difficulty : null,
      p_status: filters.status?.length ? filters.status : null,
      p_exclude_answered: excludeAnswered,
      p_size: size + MOCK_SPARES,
    }),
    liveMockIds(supabase, userId),
  ]);
  if (error) throw error;
  const rows = (data ?? []) as { question_id: string; pool_size: number }[];
  const drawn = rows.map((r) => r.question_id);
  const locked = await questionsOnMocks(supabase, liveMocks, drawn);
  const ids = drawn.filter((id) => !locked.has(id)).slice(0, size);
  return {
    ids,
    // No ids means nothing matched, or nothing the student may open now. Both
    // are an empty pool, so the caller falls back or says so - never a set
    // with no questions in it.
    poolSize: ids.length > 0 ? Number(rows[0].pool_size) : 0,
  };
}

export async function resolveFilteredPool(
  section: Section,
  filters: FilterParams,
  size: number
): Promise<ResolvedPool> {
  const hasStatus = (filters.status?.length ?? 0) > 0;

  const first = await drawPool(section, filters, size, !hasStatus);

  // "Do not repeat completed questions unless necessary." Necessary means the
  // student has answered everything matching this filter - going over seen
  // questions beats a dead end, and the summary tells them that is what is
  // happening. Only applies when no status was chosen; a status filter that
  // matches nothing genuinely matches nothing.
  if (first.poolSize === 0 && !hasStatus) {
    const retry = await drawPool(section, filters, size, false);
    return { ...retry, reusingAnswered: retry.poolSize > 0 };
  }
  return { ...first, reusingAnswered: false };
}

// How many questions the current filter matches, for the filter screen's live
// count. Returns a number and nothing else - the ids are not needed in the
// browser here, and 1,697 UUIDs is ~65 KB this student's phone should not pay
// for just to see a total.
export async function countFilteredQuestions(
  section: Section,
  filters: FilterParams
): Promise<number> {
  // Counted in Postgres, not by building the array and measuring it.
  //
  // This used to call resolveFilteredPool and return ids.length, which paged
  // every matching question id out of the database (math is 1,697 rows against
  // a 1,000-row page, so two sequential round trips), paged the student's whole
  // question_attempts history on top, filtered in JavaScript, and then threw
  // the array away. Measured in a real browser at 2,355ms - on every filter
  // interaction, because this is a server action the filter screen debounces
  // and re-fires as chips are tapped.
  //
  // question_filter_count (migration 20260902060000, and replaced in place
  // when the Incorrect chip was widened to mean Mistakes) mirrors
  // getFilteredQuestionIds' semantics exactly and returns one integer in one
  // round trip. THE TWO MOVE TOGETHER, ALWAYS: this number is a promise about
  // what pressing Start draws, so any change to the status predicate above has
  // to be made in that function in the same step, and in question_filter_tree
  // (which feeds the instant client-side chip counts) as well. Three places,
  // one rule - the rule itself is written down once, in
  // src/lib/practice-filters.ts.
  //
  // The fallback below mirrors resolveFilteredPool's: when nothing
  // unseen is left and no status chip was chosen, the run reuses answered
  // questions rather than dead-ending, so the number has to say so too.
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const hasStatus = (filters.status?.length ?? 0) > 0;

  const countWith = async (excludeAnswered: boolean): Promise<number> => {
    const { data, error } = await supabase.rpc("question_filter_count", {
      // Empty means "no restriction on that axis", which is null here - the
      // same thing the TS expressed by skipping the .in() call entirely.
      p_user_id: userId,
      p_section: section,
      p_skills: filters.skills?.length ? filters.skills : null,
      p_difficulty: filters.difficulty?.length ? filters.difficulty : null,
      p_status: filters.status?.length ? filters.status : null,
      p_exclude_answered: excludeAnswered,
    });
    if (error) throw error;
    // count() is a bigint and PostgREST may hand a bigint back as a string.
    return Number(data ?? 0);
  };

  const fresh = await countWith(!hasStatus);
  if (fresh === 0 && !hasStatus) return countWith(false);
  return fresh;
}

// --- Server-persisted practice sessions ------------------------------------
//
// Everything above resolves WHAT a filter matches. Everything below owns a
// single in-progress run through a drawn set of questions: which ids, in
// what order, how far in, which choices are crossed out, and how long the
// clock has run - the state a page refresh or a killed tab used to lose
// completely, because the draw was re-sampled with Math.random() on every
// request and position/timer/cross-outs lived in React state only. Backed by
// practice_sessions; see that migration for the shape and the reasoning.

export type ActiveSession = {
  id: string;
  questionIds: string[];
  currentIndex: number;
  eliminated: Record<string, string[]>;
  elapsedSeconds: number;
  filters: FilterParams;
  sessionLength: string;
  // The unseen-pool snapshot taken when this run was drawn - migration
  // 20260901120000 explains why it is stored rather than re-measured. Null
  // only for runs that predate those columns; the practice route falls back
  // to a live measurement for exactly those.
  poolSize: number | null;
  reusingAnswered: boolean | null;
  // The run's own start instant, straight off the row. elapsedSeconds above is
  // derived from it, but the raw value is needed too: it is what scopes "which
  // answers belong to THIS run" in getSessionAnsweredResults.
  //
  // practice_sessions.started_at is `not null default now()` and set on all 84
  // live rows, so this is in practice always a string. The nullable type is
  // defensive only - it lets that scoping fall back to an unscoped read rather
  // than to no results if the value ever fails to arrive.
  startedAt: string | null;
  // Which per-question clock this run was started under. Never null: a run
  // that predates the column, or one carrying a value this build does not
  // recognise, resolves to "without" (untimed) rather than dropping the
  // student into a timer they never chose.
  timingMode: TimingMode;
};



// Starts a new run. Any run already active in this section is retired first
// - practice_sessions_one_active_idx allows only one, so a stale one left
// over from an earlier visit (a refresh loop, an abandoned tab, a previous
// filter) would otherwise block the insert. Pressing Start is a deliberate
// "begin a new run" action, so replacing rather than resuming here is
// correct - the old run's answers are untouched in question_attempts either
// way, only its position in this table is given up.
//
// Two tabs pressing Start at the same instant both try this at once. The
// unique index turns the loser's insert into a 23505, and rather than
// surfacing that as an error, the loser is simply handed the winner's
// session - the same run both tabs now agree on, which is exactly what the
// index's own comment describes.
export async function createPracticeSession(
  section: Section,
  filters: FilterParams,
  sessionLength: string,
  questionIds: string[],
  // Taken from the same resolveFilteredPool() call that produced questionIds,
  // so the number is true as of this draw and never has to be measured again
  // while the run is in progress. See migration 20260901120000.
  poolSnapshot: { poolSize: number; reusingAnswered: boolean },
  // Fixed at draw time and never changed mid-run. Switching the clock on a
  // student halfway through a set would silently rescore the pace they had
  // already committed to, so a new mode means a new run.
  timingMode: TimingMode = DEFAULT_TIMING_MODE
): Promise<{ id: string }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // THE OLD SET MUST REALLY BE CLOSED BEFORE THE NEW ONE IS OPENED. This
  // result used to be ignored: when the update failed, the insert below hit
  // the one-open-set index, and the 23505 branch handed back the OLD set as if
  // it were the new one - the student's new topics and length ignored without
  // a word. Failing here lets them press Start again.
  const { error: closeError } = await supabase
    .from("practice_sessions")
    .update({ status: "finished", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("section", section)
    .eq("status", "active");
  if (closeError) throw closeError;

  const { data, error } = await supabase
    .from("practice_sessions")
    .insert({
      user_id: userId,
      section,
      question_ids: questionIds,
      current_index: 0,
      eliminated: {},
      filters,
      session_length: sessionLength,
      pool_size: poolSnapshot.poolSize,
      reusing_answered: poolSnapshot.reusingAnswered,
      timing_mode: timingMode,
      status: "active",
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      const { data: existing, error: raceError } = await supabase
        .from("practice_sessions")
        .select("id")
        .eq("user_id", userId)
        .eq("section", section)
        .eq("status", "active")
        .maybeSingle();
      if (!raceError && existing) return { id: existing.id as string };
    }
    throw error;
  }
  return { id: data.id as string };
}

// Reads a run back to resume it. Returns null for anything that is not a
// live, owned, in-progress run - an invalid, finished, or someone-else's id -
// so a bad id cannot dead-end the page.
//
// A READ THAT FAILED IS NOT A BAD ID, and it throws. It used to return null
// too, and the route answers null by sending the student away with "that set
// is finished": one database timeout, and a run they were in the middle of
// looked over. The page's own Try again is the honest answer.
//
// Null no longer means "start fresh". The practice route used to fall through
// to creating a new run, which meant reloading a FINISHED session's URL
// silently started an unfiltered, untimed 25-question set - the student
// pressed refresh and got a different exercise than the one they were
// looking at. The route now redirects to the section's filter screen with
// ?notice=finished instead. Only that route's own post-create redirect ever
// puts a sid in the URL, so a sid that does not resolve is always a stale
// one, never a legitimate request to begin something.
export async function getResumableSession(sessionId: string, section: Section): Promise<ActiveSession | null> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  // The pool snapshot columns arrive with migration 20260901120000, which is
  // applied by hand and therefore does NOT land at the same instant as this
  // code. Asking for a column the database does not have yet fails the whole
  // select, and a student mid-run could not get back into it. Too severe a
  // failure for a deploy-ordering accident, so the read degrades instead: ask
  // for the snapshot, and if Postgres says that column does not exist (42703),
  // ask again without it and carry on with nulls. Once the migration is
  // applied the retry never fires again.
  const BASE_COLUMNS = "id, question_ids, current_index, eliminated, started_at, paused_ms, last_seen_at, filters, session_length";
  const SNAPSHOT_COLUMNS = `${BASE_COLUMNS}, pool_size, reusing_answered, timing_mode`;

  const readRow = (columns: string) =>
    supabase
      .from("practice_sessions")
      .select(columns)
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("section", section)
      .eq("status", "active")
      .maybeSingle();

  let result = await readRow(SNAPSHOT_COLUMNS);
  if (result.error?.code === "42703") {
    result = await readRow(BASE_COLUMNS);
  }
  // 22P02 is a malformed id - a mistyped or cut-off address. No run has it.
  if (result.error && result.error.code !== "22P02") throw result.error;
  const data = result.data as Record<string, unknown> | null;
  if (!data) return null;

  const questionIds = (data.question_ids as string[]) ?? [];
  const currentIndex = data.current_index as number;
  // A run that has already been stepped past its own last question is stale
  // rather than resumable - finishSession should have closed it, but a
  // request that races or fails partway must not hand back an index the
  // question array cannot answer for.
  if (currentIndex < 0 || currentIndex >= questionIds.length) return null;

  return {
    id: data.id as string,
    questionIds,
    currentIndex,
    eliminated: (data.eliminated as Record<string, string[]>) ?? {},
    elapsedSeconds: elapsedSecondsSince(
      data.started_at as string,
      (data.paused_ms as number) ?? 0,
      (data.last_seen_at as string | null) ?? null
    ),
    startedAt: (data.started_at as string | null) ?? null,
    filters: (data.filters as FilterParams) ?? {},
    sessionLength: (data.session_length as string) ?? "25",
    // Deliberately passed through as null rather than defaulted to 0 - the
    // route has to be able to tell "this run predates the snapshot, measure
    // it live" apart from "the pool really is empty".
    poolSize: (data.pool_size as number | null) ?? null,
    reusingAnswered: (data.reusing_answered as boolean | null) ?? null,
    // Validated rather than cast. This value reaches a countdown that can end
    // a question on the student's behalf, and the column is only as trustworthy
    // as the last thing that wrote it - an unrecognised mode becomes untimed.
    timingMode: isTimingMode(data.timing_mode as string) ? (data.timing_mode as TimingMode) : DEFAULT_TIMING_MODE,
  };
}

// The run this student left open in this section, if there is one.
//
// WHY THIS EXISTS. An in-progress run can only be reopened from its exact
// ?sid= URL. Every other way back into practice - the section card, Start on
// the filter screen, the home screen's "Continue Math" button - arrives with
// no sid, which is the fresh-start branch of the practice route: it draws a
// new sample and createPracticeSession retires whatever was open. So a
// student who is 18 questions into 25 and closes the tab (or taps the app's
// own back arrow, or opens the dashboard for a second) has no route back to
// those 18 questions. Their ANSWERS are safe - every one of them is in
// question_attempts the instant it is given - but the run, its remaining
// questions, its clock and its cross-outs are gone.
//
// This is the server half of a "Continue where you left off" affordance: the
// one read a screen needs to offer that link. It deliberately does NOT change
// what Start does. Pressing Start is a deliberate "begin a new run" action and
// silently resuming instead would be its own surprise - see
// createPracticeSession's comment. The choice belongs to the student, which
// means it belongs on screen, next to Start.
//
// The position is read straight off current_index, so it is "the question you
// were last looking at" - the same number the run reopens on. It is not a
// count of answers and must not be labelled as one.
export type ResumableRun = {
  id: string;
  href: string;
  position: number; // 1-based, for "Question 12 of 25"
  total: number;
};

export async function getActiveSession(section: Section): Promise<ResumableRun | null> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("practice_sessions")
    .select("id, question_ids, current_index")
    .eq("user_id", userId)
    .eq("section", section)
    .eq("status", "active")
    // practice_sessions_one_active_idx allows only one per (user, section), so
    // this is belt and braces - and it makes the newest one win if that index
    // is ever relaxed.
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // A READ THAT FAILED IS NOT "NO OPEN SET", the same rule as
  // getResumableSession. Read as none, Home offered a new draw, and drawing
  // one ends the open set without a word. Callers decide what to show.
  if (error) throw error;
  if (!data) return null;

  const questionIds = (data.question_ids as string[] | null) ?? [];
  const currentIndex = (data.current_index as number) ?? 0;
  // The same staleness guard getResumableSession applies: a row whose index
  // has run past its own question array cannot be reopened, so it must not be
  // advertised either.
  if (questionIds.length === 0 || currentIndex < 0 || currentIndex >= questionIds.length) return null;

  return {
    id: data.id as string,
    // Built here rather than in the component, so the one URL shape that
    // resumes a run instead of drawing a new one lives beside the code that
    // reads it. `s` is the session counter the summary shows; a resumed run
    // has no way to know which number it was, and 1 is what the practice route
    // already falls back to.
    href: `/app/question-bank/${section}/practice?sid=${data.id as string}&s=1`,
    position: currentIndex + 1,
    total: questionIds.length,
  };
}

// Position sync, fired on every question change. Best-effort: this is what
// lets a refresh land back on the right question instead of question one,
// but it is not itself a student answer (CLAUDE.md non-negotiable #5 already
// covers those, via submitAnswer above) - so a transient failure here stays
// silent rather than breaking navigation over a sync that fires again on the
// very next move anyway.
//
// current_index is LAST VISITED, not a high-water mark, and that is on
// purpose: a backwards move writes the lower number because reopening the run
// has to land the student where they actually were. Nothing may read it as
// "how far through the run this student got". The practice route did exactly
// that - it seeded the summary from questionIds.slice(0, current_index + 1) -
// so a student who checked question 3 again near the end of a 25-question run
// reached a summary scored on three questions, while the Performance
// checkpoint (which asks the server) reported all 25. Two screens, one run,
// two answers. That route now seeds from the whole run; see its comment.
export async function advanceSessionIndex(sessionId: string, section: Section, newIndex: number): Promise<void> {
  try {
    const userId = await getCurrentUserId();
    const supabase = createServerSupabaseClient();
    await supabase
      .from("practice_sessions")
      .update({
        current_index: newIndex,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("section", section)
      .eq("status", "active");
  } catch {
    // Scratch state, not an answer - see the comment above.
  }
}

// Cross-outs for one question, replacing that question's entry in the run's
// eliminated map. The caller sends the full current list for that question
// rather than a single add/remove, so this is one overwrite of one jsonb
// key - not a read-modify-write race with itself across quick clicks.
export async function toggleSessionEliminated(
  sessionId: string,
  section: Section,
  questionId: string,
  labels: string[]
): Promise<void> {
  try {
    const userId = await getCurrentUserId();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from("practice_sessions")
      .select("eliminated")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("section", section)
      .eq("status", "active")
      .maybeSingle();
    if (error || !data) return;
    const next = { ...((data.eliminated as Record<string, string[]>) ?? {}), [questionId]: labels };
    await supabase
      .from("practice_sessions")
      .update({ eliminated: next, updated_at: new Date().toISOString() })
      .eq("id", sessionId)
      .eq("user_id", userId);
  } catch {
    // Cross-outs are scratch work, not an answer - losing a sync here must
    // never surface as an error over an otherwise perfectly readable question.
  }
}

// Marks a run complete so the next Start or Continue does not have to wait
// on it - see the retirement step in createPracticeSession. Also best-effort:
// if this call fails, the run is simply retired a moment later, the next
// time one begins.
export async function finishSession(sessionId: string, section: Section): Promise<void> {
  try {
    const userId = await getCurrentUserId();
    const supabase = createServerSupabaseClient();
    await supabase
      .from("practice_sessions")
      .update({ status: "finished", updated_at: new Date().toISOString() })
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("section", section)
      .eq("status", "active");
  } catch {
    // Self-heals on the next createPracticeSession - see its comment.
  }
}

// Rebuilds the summary's results for questions answered before a resume -
// without this, a student who refreshes on question 15 of 25 would reach the
// summary scored only on questions 15-25, undercounting a session answered
// entirely honestly. question_attempts already has is_correct for each; only
// skill (for the "where your next points are" breakdown) needs a second read.
// Per-question time cannot be recovered across a resume and is reported as
// 0, which only softens the summary's Time/Per-question stats - it never
// touches accuracy or the skill breakdown.
//
// This list is not just cosmetic. The route feeds it to QuestionScreen as
// initialResults, and that array is what handleAdvance eventually writes to
// practice_checkpoints - a permanent row on the Performance page. Anything
// this function gets wrong becomes a scoring record the student cannot see is
// wrong.
//
// SCOPED TO THE RUN. `startedAt` is the session's own started_at, and without
// it this read answers "has this student ever answered these questions",
// not "did they answer them in this run". A filter that reuses answered
// questions (or a Mistakes-style status filter, where every drawn question is
// answered by definition) would sweep a month-old attempt into a run the
// student has barely begun - and that number becomes the summary AND a
// permanent checkpoint row. recordCheckpoint's entriesFromSession already
// scopes exactly this way; this is the same rule on the other read.
// Null startedAt means the row was never formally started, and there is
// nothing to scope by - the unscoped read is then better than no results.
export async function getSessionAnsweredResults(
  questionIds: string[],
  startedAt: string | null
): Promise<{ questionId: string; skill: string; correct: boolean; seconds: number }[]> {
  if (questionIds.length === 0) return [];
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // THE SIXTH DOOR. This action reports, for each id it is given, whether the
  // student answered it correctly - and mock questions come from the same
  // questions table, so a question on a student's live exam can be one they
  // practised weeks ago. Mid-sitting, "you got this one right last time" plus
  // remembering what they answered last time IS the answer, arrived at without
  // the exam screen ever sending correct_answer.
  //
  // It is a server action, so the ids are whatever the caller sends, not
  // whatever the practice UI would ask for.
  //
  // FILTERED, NOT REFUSED, and that distinction is the whole fix. This runs
  // during the render of the practice page with the entire sitting's ids, so a
  // guard that threw took the whole screen down over a single overlapping
  // question - measured on the live database as a 25-question session sharing
  // exactly ONE question with a 147-question live mock, and the student got
  // "This page did not load" for all twenty-five. Withholding the one is the
  // containment; refusing the other twenty-four was collateral damage.
  let attemptQuery = supabase
    .from("question_attempts")
    .select("question_id, is_correct, selected_choice")
    .eq("user_id", userId)
    .in("question_id", questionIds);
  if (startedAt) attemptQuery = attemptQuery.gte("answered_at", startedAt);
  // THE CHECK AND THE READ GO OUT TOGETHER. Both need only the ids, and the
  // check used to be awaited on its own first - a whole database round trip,
  // back to back with the read, on every Start, resume and refresh of the
  // practice page. Running them side by side does not loosen the containment:
  // nothing below returns until both have settled, the blocked set is applied
  // to every row before anything leaves this function, and a check that fails
  // still throws exactly as it did when it ran alone.
  const [blocked, { data: attempts, error: aErr }] = await Promise.all([
    liveExamQuestionIds(supabase, userId, questionIds),
    attemptQuery,
  ]);
  // A failed ATTEMPTS read used to be folded in with the rest and returned as
  // an empty array, which does not mean "the read failed" to any caller - it
  // means "this student answered nothing". A student who resumed a 25-question
  // run mid-way then reached the summary scored on only the questions they
  // answered AFTER the resume, and the checkpoint written to Performance
  // recorded that short number permanently. Silently under-reporting a score
  // is worse than failing loudly, so this one throws: the route can retry, and
  // a wrong number cannot be retried once it is a row.
  if (aErr) throw aErr;
  if (!attempts) return [];

  // THE SKILLS READ IS NOW EARNED, NOT PAID FOR UP FRONT.
  //
  // The two reads used to run together in a Promise.all, which meant the
  // practice route paid for both on EVERY render of a session - and the most
  // common render by far is the one immediately after Start, where the run was
  // created milliseconds ago and cannot possibly have an answer in it yet. That
  // render sent a select over the whole run's 25 ids purely to label a summary
  // seeded from an empty list.
  //
  // Nothing about the whole-run semantics changes: the ANSWERS read above is
  // still unconditional and still spans every id in the run (see the comment
  // block on this function for why a prefix of the run was wrong). Only the
  // skill labels are deferred until there is at least one answer to label, and
  // then asked for only for the questions actually answered rather than for all
  // 25 - a resumed run three questions in reads three ids, not twenty-five.
  // The withholding happens HERE, before anything about these questions is
  // read or returned. A question on the student's live exam is simply not in
  // the summary: no correctness, no skill label, no row. The rest of the
  // sitting is unaffected.
  const answered = attempts.filter(
    (a) => a.selected_choice !== null && !blocked.has(a.question_id as string)
  );
  if (answered.length === 0) return [];

  const { data: questions, error: qErr } = await supabase
    .from("questions")
    .select("id, skill")
    .in(
      "id",
      answered.map((a) => a.question_id as string)
    );
  // The questions read is NOT load-bearing the same way - skill only labels the
  // summary's "where your next points are" breakdown, so losing it degrades one
  // panel rather than corrupting the score. It stays soft, exactly as before.
  const skillById = new Map((qErr ? [] : (questions ?? [])).map((q) => [q.id as string, q.skill as string]));
  const order = new Map(questionIds.map((id, i) => [id, i]));
  return answered
    .map((a) => ({
      questionId: a.question_id as string,
      skill: skillById.get(a.question_id as string) ?? "",
      // KNOWN AND DELIBERATE: this is "the answer standing is right", so a
      // question the student missed and then re-picked correctly scores here
      // as correct, which inflates a resumed run's summary and checkpoint.
      // wrong_count makes the real first attempt recoverable (see submitAnswer)
      // and this could read `!!a.is_correct && wrong_count === 0` instead - but
      // NOT on its own. QuestionScreen's own in-memory recordResult overwrites
      // a miss with the re-pick the same way, so tightening only this half
      // would score a RESUMED run lower than an identical uninterrupted one and
      // put two more screens into disagreement. Both halves have to move
      // together; QuestionScreen is where the other half lives.
      correct: !!a.is_correct,
      seconds: 0,
    }))
    .sort((a, b) => (order.get(a.questionId) ?? 0) - (order.get(b.questionId) ?? 0));
}

export async function getQuestionWithAttempt(
  id: string
): Promise<{ question: QuestionData; attempt: AttemptState }> {
  // The book asks at its own door, and looks out for a live mock there too.
  if (isBookOwnId(id)) return getOwnQuestion(id);

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // assertNotInLiveExam used to be awaited on its own before the two reads
  // below even started - a second full server round trip, back to back with
  // theirs, on every single question a student opens. On the slow mobile
  // connections this app is built for, that is real, felt latency: this
  // function runs on every Next/Previous tap, and Next/Previous gave no
  // visual feedback of its own while waiting, so the whole wait read as "the
  // app is slow to turn pages." Running it alongside the two reads instead of
  // before them does not weaken the guard - Promise.all rejects as soon as
  // any one of the three does, so a live-exam question still never reaches
  // the return below with its answer key attached; it only stops being paid
  // for twice.
  const [, { data: q, error: qErr }, { data: a, error: aErr }] = await Promise.all([
    assertNotInLiveExam(supabase, userId, id),
    supabase
      .from("questions")
      .select(
        "id, section, domain, skill, difficulty, question_type, stimulus_html, stem_html, choices, correct_answer, rationale_html"
      )
      .eq("id", id)
      .single(),
    supabase
      .from("question_attempts")
      .select("selected_choice, is_correct, picked_choice, marked_for_review, saved")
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
      // Repaired on the way out, never in the database. Two repairs, both in
      // src/lib/mathml.ts and both CLAUDE.md #8 - fix the renderer, not the
      // question data:
      //
      //   expandMfenced      a quarter of this bank uses <mfenced>, which
      //                      browsers no longer render at all, so "f(x)"
      //                      reached the student as "fx" and an absolute value
      //                      vanished entirely - a different equation from the
      //                      one being graded.
      //   stripEmbeddedStyles 137 questions carry a <style> block inside their
      //                      figure's <defs>. A <style> in an HTML document is
      //                      never scoped to the SVG it sits in, so its
      //                      `*{stroke-linecap:butt}` restyled every icon in
      //                      the app for as long as that question was open.
      stimulusHtml: renderableHtml(q.stimulus_html),
      stemHtml: renderableHtml(q.stem_html),
      choices: (q.choices as Choice[] | null)?.map((c) => ({ ...c, html: renderableHtml(c.html) })) ?? null,
      correctAnswer: q.correct_answer,
      rationaleHtml: renderableHtml(q.rationale_html),
    },
    attempt: {
      ...attemptAsShown(a),
      markedForReview: a?.marked_for_review ?? false,
      saved: a?.saved ?? false,
    },
  };
}

// Everything one question needs, in ONE round trip.
//
// MEASURED: rendering a question used to cost three SEPARATE server actions -
// getQuestionWithAttempt, getAnnotations and getMarkedQuestionIds - fired from
// three separate effects. They look concurrent in the client, but Next.js
// SERIALISES server actions per router, so they queue. Wall clock is the sum,
// not the max: 882ms + 554ms + 442ms of server time, one after another, every
// time a student pressed Next. That is the multi-second pause between
// questions.
//
// Calling getAnnotations from in here is a plain function call, not a second
// action - the two reads genuinely run in parallel now, so the bundle costs
// about what its slowest half costs.
//
// Annotations still cannot fail the question. They are an aid; a highlight
// service having a bad moment must not stop a student answering, so a failure
// yields an empty list and the question renders regardless. That preserves
// exactly what the old separate .catch() on the client guaranteed.
export type QuestionBundle = {
  question: QuestionData;
  attempt: AttemptState;
  annotations: Annotation[];
};

// A QUESTION ON THE MOCK THE STUDENT IS SITTING COMES BACK AS { locked: true },
// and nothing else about it. That is an answer, not a failure: thrown, Next
// hid the reason from the screen and wrote it to the Errors page as a fault
// (see isLiveExamLock). Anything else that goes wrong is still thrown.
export async function getQuestionBundle(id: string): Promise<QuestionBundle | { locked: true }> {
  try {
    const [core, annotations] = await Promise.all([
      getQuestionWithAttempt(id),
      // Highlights belong to bank questions; a book's own question has none.
      isBookOwnId(id) ? [] : getAnnotations(id).catch(() => [] as Annotation[]),
    ]);
    return { ...core, annotations };
  } catch (error) {
    if (isLiveExamLock(error)) return { locked: true };
    throw error;
  }
}

// Writes the instant an answer is picked - never held in memory until submit
// (CLAUDE.md non-negotiable #5, and the exact mechanism Phase 5's mock
// session runtime will reuse).
// The correct answer is read from the database here, never accepted from the
// caller. This is a public endpoint: when it took the answer key as an
// argument, a student could call it with their own key and record a perfect
// score, which then fed the dashboard, the Mistakes list and the accuracy an
// admin sees on the accounts screen.
//
// THE VERDICT, since 2026-12-23: Check, or leaving a question with a pick made
// in this visit standing. A tap before that is savePick below, which judges
// nothing. `count` is false for a wrong answer the screen has already judged
// in this visit, so the same wrong answer checked twice is one miss.
export async function submitAnswer(
  questionId: string,
  choice: string,
  count = true
): Promise<{ isCorrect: boolean }> {
  if (isBookOwnId(questionId)) return answerOwnQuestion(questionId, choice, count === true);

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // THE COUNT THAT COULD BE LOST, and how it stopped being losable.
  //
  // This used to read wrong_count, add one to it in JavaScript, and write it
  // back in an upsert. The only serialisation was a queue ref inside ONE React
  // component, so two tabs - or a client retry after a timeout whose first
  // write actually landed - both read the same stored value and both wrote the
  // same incremented one. One of the two misses simply vanished.
  //
  // wrong_count carries more weight than its name suggests. is_correct only
  // ever holds the answer STANDING right now, so once a student who missed a
  // question re-picks and gets it right, is_correct flips to true and every
  // trace of the miss is gone from that column - the question leaves Mistakes
  // and stops counting against accuracy. wrong_count is the one field that
  // survives the re-pick, which makes it the ONLY way first-attempt
  // correctness is recoverable at all. Measured against the live table:
  // 41 rows have is_correct = false while 48 have wrong_count > 0, and 0 rows
  // have is_correct = false with wrong_count = 0.
  //
  // record_question_answer (migration 20260910190000) does the increment in
  // one INSERT ... ON CONFLICT DO UPDATE that computes the new value FROM THE
  // STORED ONE, inside the row lock that statement takes - the same shape as
  // claim_rate_limit_slot. There is no read here any more, so there is also
  // nothing left that could fail a read and reset a student's history to zero,
  // which is what the old `wrongCountPatch` had to defend against.
  //
  // THE SAME DOOR getQuestionWithAttempt CLOSES, which this function left open.
  //
  // getQuestionWithAttempt refuses to hand over a question that belongs to a
  // mock the student is sitting, because it returns correct_answer and
  // rationale_html. But this function is a server action too - its id ships in
  // the JS bundle every student downloads, because QuestionScreen.tsx imports
  // it - and it returns { isCorrect } for ANY question id it is given.
  //
  // That is an answer key in three calls. A student sitting a mock already has
  // every live question id in the browser (getExamState returns them so the
  // exam can render), so from devtools they could call submitAnswer(id, "A"),
  // read the boolean, and settle any multiple-choice question in at most three
  // tries - one for a grid-in. Reading the answer was blocked; asking whether
  // an answer was right was not.
  //
  // Alongside the key read rather than before it, for the reason spelled out
  // in getQuestionWithAttempt: Promise.all rejects as soon as either does, so
  // the guard still completes before isCorrect can be returned, and a student
  // on a slow phone does not pay for two sequential round trips on every tap.
  const [, { data: key, error: keyError }] = await Promise.all([
    assertNotInLiveExam(supabase, userId, questionId),
    supabase
      .from("questions")
      .select("question_type, correct_answer")
      .eq("id", questionId)
      .single(),
  ]);
  if (keyError) throw keyError;
  const isCorrect = isAnswerCorrect(key.question_type, choice, key.correct_answer);

  // ONE call, and the increment happens inside Postgres. See the long note at
  // the top of this function for why a JavaScript read-then-write was losable
  // and why this is not. The answer still reaches the server the moment it is
  // given (CLAUDE.md non-negotiable #5) - this is the same single round trip
  // the upsert was, not a batch and not a deferred write.
  //
  // record_question_verdict (migration 20261223140000) is record_question_answer
  // with two more rules: no miss when `count` is false, and none when the same
  // choice arrives again already judged (a save repeated after a lost reply).
  const { error } = await supabase.rpc("record_question_verdict", {
    p_user_id: userId,
    p_question_id: questionId,
    p_choice: choice,
    p_is_correct: isCorrect,
    p_count: count === true,
  });
  if (error) throw error;

  return { isCorrect };
}

// A PICK IS NOT A VERDICT. A tap on an option in the question bank and the
// books used to be saved WITH its verdict, and a wrong tap added a miss before
// the student pressed Check: tapping A and then the right C left the question
// in Mistakes for good, and a double tap on a wrong option was two misses. The
// tap is still saved at once (CLAUDE.md #5), into picked_choice, which no
// count, filter or list reads. Nothing is judged and nothing is returned, but
// it stays behind the live-exam lock like every other write here.
export async function savePick(questionId: string, choice: string): Promise<void> {
  if (isBookOwnId(questionId)) return pickOwnQuestion(questionId, choice);
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  await assertNotInLiveExam(supabase, userId, questionId);
  const { error } = await supabase.rpc("record_question_pick", {
    p_user_id: userId,
    p_question_id: questionId,
    p_choice: choice,
  });
  if (error) throw error;
}

export async function setMarkedForReview(questionId: string, marked: boolean): Promise<void> {
  if (isBookOwnId(questionId)) return flagOwnQuestion(questionId, { marked_for_review: marked });

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("question_attempts").upsert(
    { user_id: userId, question_id: questionId, marked_for_review: marked, updated_at: new Date().toISOString() },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;
}

export async function setSaved(questionId: string, saved: boolean): Promise<void> {
  if (isBookOwnId(questionId)) return flagOwnQuestion(questionId, { saved });

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("question_attempts").upsert(
    { user_id: userId, question_id: questionId, saved, updated_at: new Date().toISOString() },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;
}

// Bulk marked-for-review lookup for a whole run's question ids at once.
// getQuestionWithAttempt above already returns this per question, but only
// for the one question currently on screen - a resumed session that opens
// straight into question 15 of 25 has never asked the server about 1-14 at
// all, so QuestionNavigator (the "go to question" grid) had nothing to show
// for them. This is what feeds that grid's marked badge; see its own
// comment.
export async function getMarkedQuestionIds(questionIds: string[]): Promise<string[]> {
  const [bank, own] = await Promise.all([
    getMarkedBankIds(questionIds.filter((id) => !isBookOwnId(id))),
    getMarkedOwnIds(questionIds.filter(isBookOwnId)),
  ]);
  return [...bank, ...own];
}

async function getMarkedBankIds(questionIds: string[]): Promise<string[]> {
  if (questionIds.length === 0) return [];
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // Chunked like getQuestionsByAttemptFlag below: the Saved and Mistakes
  // lists can carry well over 1,000 ids, and .in() with that many overflows
  // the request URL.
  const CHUNK = 400;
  const marked: string[] = [];
  for (let i = 0; i < questionIds.length; i += CHUNK) {
    const slice = questionIds.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from("question_attempts")
      .select("question_id")
      .eq("user_id", userId)
      .eq("marked_for_review", true)
      .in("question_id", slice);
    if (error) throw error;
    marked.push(...(data ?? []).map((r) => r.question_id as string));
  }
  return marked;
}

export type QuestionListItem = {
  id: string;
  section: Section;
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  // Ready to draw: words and whole formulas, from src/lib/question-card-text.ts.
  cardHtml: string;
  wrongCount: number;
};

// Saved and Mistakes are one function on purpose - two lists that must never
// drift in shape, ordering or paging - so the only thing that varies is which
// rows of this student's own attempts they select.
//
// "mistakes" means "questions I have got wrong", NOT "questions whose current
// answer is wrong". Those stopped being the same thing the moment a student was
// allowed to re-pick: submitAnswer overwrites is_correct with whatever answer
// is standing, so missing a question and then finding the right option flipped
// is_correct to true and the question silently vanished from this screen,
// taking the miss with it - the student lost the one place they go to review
// exactly the questions they need to review. wrong_count survives that
// overwrite (see submitAnswer), so the list keys on either signal.
//
// Measured against the live table before changing it: this predicate returns a
// strict SUPERSET of the old one - across all five students with attempts,
// 0 rows dropped and 7 added, every one of them a real miss that a correct
// re-pick had erased from the list.
type AttemptRow = { question_id: string; updated_at: string; wrong_count: number };

// WHICH OF THIS STUDENT'S ATTEMPTS BELONG TO THE LIST - the only copy.
//
// Two callers below need the same answer and must never disagree about it:
// getAttemptQuestionList, which the Saved and Mistakes SCREENS render, and
// getAttemptQuestionIds, which /app/practice turns into a sitting. A second
// copy of "which questions count as mistakes" is exactly the drift that would
// show a student one list and then practise a different one, so the predicate,
// the paging and the ordering all live here and nowhere else.
async function fetchAttemptRows(userId: string, kind: AttemptListKind): Promise<AttemptRow[]> {
  const supabase = createServerSupabaseClient();
  // Paged: a student working through a 3,287-question bank at 60% accuracy has
  // well over 1,000 incorrect attempts, and an unbounded select would silently
  // return only the first 1,000 - the Mistakes list would quietly stop showing
  // the rest with no error anywhere. This is the same truncation that already
  // shipped once on the dashboard.
  return fetchAllRows<AttemptRow>((from, to) => {
    const mine = supabase
      .from("question_attempts")
      .select("question_id, updated_at, wrong_count")
      // CLAUDE.md non-negotiable #3. .or() below is ANDed with the filters
      // already applied, so this stays `user_id = X AND (... OR ...)` and can
      // never widen past this student - verified against the live table, where
      // the OR predicate alone matches 49 rows while each student's own count
      // stays at their own 1-18.
      .eq("user_id", userId);
    const scoped = mine.or(ATTEMPT_LIST[kind]);
    // question_id is a tiebreaker, not decoration. updated_at is not unique and
    // .range() is OFFSET/LIMIT, so two rows sharing a timestamp can straddle a
    // page boundary - one comes back on both pages while another is never
    // returned at all. Same reasoning as the .order("id") calls above.
    return scoped
      .order("updated_at", { ascending: false })
      .order("question_id")
      .range(from, to);
  });
}

// A student's list is one list, wherever a question stands: the bank's rows and
// the books' (src/lib/book-own-questions.ts), newest first. Two rows of the same
// moment keep the order they came in.
function newestFirst<T extends { updated_at: string }>(rows: T[]): T[] {
  return rows.sort((a, b) => (a.updated_at === b.updated_at ? 0 : a.updated_at > b.updated_at ? -1 : 1));
}

// THE WIDE SIBLING: everything the Saved and Mistakes screens draw in a row -
// the question's first words, the domain, the skill, the difficulty chip. It pays for a
// second read of the bank because it renders what that read returns.
async function getAttemptQuestionList(
  userId: string,
  kind: AttemptListKind
): Promise<QuestionListItem[]> {
  const [attempts, own] = await Promise.all([fetchAttemptRows(userId, kind), getOwnAttempts(kind)]);
  const cards = new Map([...(await bankCards(userId, attempts)), ...own.map(ownCard)].map((card) => [card.id, card]));
  return newestFirst<{ question_id: string; updated_at: string }>([...attempts, ...own])
    .map((row) => cards.get(row.question_id))
    .filter((card) => card !== undefined);
}

async function bankCards(userId: string, attempts: AttemptRow[]): Promise<QuestionListItem[]> {
  const supabase = createServerSupabaseClient();
  const ids = attempts.map((a) => a.question_id);
  if (ids.length === 0) return [];
  const wrongById = new Map(attempts.map((a) => [a.question_id, a.wrong_count]));

  // ONE round trip, and the bank stays in the database.
  //
  // WHAT THIS USED TO DO. It selected stem_html for every attempt and then
  // truncated it to 140 characters on the line below. stem_html averages
  // 2,557 bytes across the live bank's 3,287 rows and reaches 108,015 on its
  // worst; a 400-id chunk measured 400,947 bytes. A student with 1,500
  // mistakes paid for four of those - about 6 MB - to render 1,500 short
  // strings. The harder they had worked, the longer they waited.
  //
  // AND IT DID NOT MERELY COST TIME. The chunking above was sized at 400 to
  // stay under the request-URL limit, and 400 is over it: measured on
  // 2026-09-10, 400 uuids build a 14,876-byte request line and Node's HTTP
  // client refuses it with HeadersOverflowError before it leaves the machine.
  // The Mistakes screen did not get slow at 400 mistakes, it threw. An RPC is
  // a POST with a JSON body, so the ids travel where no such limit applies and
  // the chunk loop is gone with it.
  //
  // The RPC is scoped to this student as well as to these ids (CLAUDE.md
  // non-negotiable #3): it joins question_attempts, so a question this student
  // has never attempted cannot come back through it.
  //
  // IN SLICES OF AT MOST 1,000 IDS. A function's rows are capped at 1,000
  // too, without an error, so one call for a student with more than 1,000
  // mistakes dropped the rest from the list and its count (idSlices). One row
  // per id, so a slice can never be cut; the slices go out together.
  const answers = await Promise.all(
    idSlices(ids).map((slice) =>
      supabase.rpc("attempt_question_cards", {
        p_user_id: userId,
        p_question_ids: slice,
      })
    )
  );
  for (const { error: qErr } of answers) if (qErr) throw qErr;
  const cardRows = answers.flatMap(({ data }) => data ?? []);
  const questions = cardRows as {
    id: string;
    section: Section;
    domain: string;
    skill: string;
    difficulty: "E" | "M" | "H";
    card_html: string;
  }[];

  return questions.map((q) => ({
    id: q.id,
    section: q.section,
    domain: q.domain,
    skill: q.skill,
    difficulty: q.difficulty,
    cardHtml: questionCardHtml(q.card_html),
    wrongCount: wrongById.get(q.id) ?? 0,
  }));
}

// THE NARROW SIBLING: the same rows, decided by the same predicate, minus the
// second read entirely.
//
// /app/practice loaded the wide one and then used nothing but `.id`. That read
// asks Postgres for stem_html, which averages 2,565 bytes across the real bank
// and reaches 108,015 on its worst row, so a student tapping "Practice them
// all (183)" waited on the server detoasting and JSON-shipping hundreds of KB
// it discarded on the next line - and the harder they had worked, the longer
// they waited.
//
// Dropping the lookup is safe rather than merely cheaper: question_attempts
// .question_id is `references public.questions(id)` with no ON DELETE clause
// (supabase/migrations/20260806002000_create_question_attempts_table.sql), so
// Postgres refuses to delete a question any attempt points at. An id from this
// list always resolves; the wide sibling's `.filter(q => q != null)` is
// defending against a row the schema cannot produce.
async function getAttemptQuestionIds(userId: string, kind: AttemptListKind): Promise<string[]> {
  const [attempts, own] = await Promise.all([fetchAttemptRows(userId, kind), getOwnAttempts(kind)]);
  return newestFirst<{ question_id: string; updated_at: string }>([...attempts, ...own]).map((a) => a.question_id);
}

export async function getSavedQuestions(): Promise<QuestionListItem[]> {
  const userId = await getCurrentUserId();
  return getAttemptQuestionList(userId, "saved");
}

export async function getMistakeQuestions(): Promise<QuestionListItem[]> {
  const userId = await getCurrentUserId();
  return getAttemptQuestionList(userId, "mistakes");
}

// The ids-only pair, for callers that build a sitting rather than a screen.
// No argument, so - like the two above - this endpoint can only ever return
// the signed-in student's own rows (CLAUDE.md non-negotiable #3).
export async function getSavedQuestionIds(): Promise<string[]> {
  const userId = await getCurrentUserId();
  return getAttemptQuestionIds(userId, "saved");
}

export async function getMistakeQuestionIds(): Promise<string[]> {
  const userId = await getCurrentUserId();
  return getAttemptQuestionIds(userId, "mistakes");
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
  // Counted in SQL (question_choice_counts, migration 20260905120000), not by
  // selecting every attempt row and folding here. The old select was
  // unbounded, and Supabase caps an unbounded select at 1,000 rows without
  // saying so - so past 1,000 attempts on a question the percentages would
  // have gone quietly wrong. At 10,000 students that is every popular
  // question. One GROUP BY on question_attempts_question_idx instead.
  //
  // FIRST answers, not standing ones (migration 20270102150000): a student who
  // misses keeps trying until right, so the standing answer is mostly the
  // right one and would inflate it. Until that file has been run on the
  // database the function is missing, and the old count is used instead.
  let { data, error } = await supabase.rpc("question_first_choice_counts", { p_question_id: questionId });
  if (error && (error.code === "PGRST202" || error.code === "42883")) {
    ({ data, error } = await supabase.rpc("question_choice_counts", { p_question_id: questionId }));
  }
  if (error) throw error;
  return ((data ?? []) as { choice: string; n: number | string }[]).map((row) => ({
    choice: row.choice,
    // bigint arrives as a string through PostgREST.
    count: Number(row.n),
  }));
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
  if (isBookOwnId(questionId)) return null;

  const userId = await getCurrentUserId();
  // THE FIFTH DOOR INTO A LIVE EXAM'S ANSWER KEY, and the one that was left
  // open. getChoiceStats below is deliberately private because it would let a
  // caller harvest the modal answer for the whole bank - but the reasoning
  // beside it treats the 30-response threshold as the entire mitigation and
  // never considers a student sitting a mock, who already holds every live
  // question id in the browser because getExamState has to return them.
  //
  // The distribution is not a vague hint. submitAnswer upserts selected_choice
  // on every call and a student re-picks until they are right, so the stored
  // choice for most of them IS the correct one; a question over the threshold
  // typically returns one choice at 70-90%. For a grid-in it is not even
  // probabilistic - handleCheck submits the typed string as the choice, so the
  // modal value is the answer spelled out.
  //
  // Runs alongside the read rather than before it, the same shape as
  // getQuestionWithAttempt and submitAnswer: Promise.all rejects as soon as
  // either does, so the guard still completes before anything is returned, and
  // a student on slow mobile data does not pay for two sequential round trips.
  const supabase = createServerSupabaseClient();
  const [, rows] = await Promise.all([
    assertNotInLiveExam(supabase, userId, questionId),
    getChoiceStats(questionId),
  ]);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total < COMMUNITY_STAT_THRESHOLD) return null;
  return rows
    .map((r) => ({ choice: r.choice, percent: Math.round((r.count / total) * 100) }))
    .sort((a, b) => a.choice.localeCompare(b.choice));
}

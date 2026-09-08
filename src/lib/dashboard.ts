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
  // "Right, and never wrong" - NOT "the answer standing now is right". See the
  // long note on the counting loop below; these two and mistakeCount are a
  // partition of totalAnswered, and they match the Incorrect/Correct chips on
  // the filter screen and the Mistakes page rather than contradicting them.
  totalCorrect: number;
  accuracyPercent: number | null; // null with no attempts yet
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
  // The one column that survives a correct re-pick. is_correct only ever holds
  // the answer STANDING now, so a question missed and then re-picked correctly
  // has is_correct = true and wrong_count = 1. Every other screen in the app
  // keys "incorrect" on this column - see the rule written down once in
  // src/lib/practice-filters.ts - and until now the dashboard did not.
  wrong_count: number | null;
  answered_at: string | null;
  // Every Tashkent day this attempt was answered on, appended by a trigger
  // (migration 20260906200000). Append-only, so it holds the days BETWEEN the
  // first and the last - which is exactly what answered_at cannot, because a
  // re-pick overwrites it. Optional in the type for the same reason
  // first_answered_at is: the column arrives with a hand-applied migration, so
  // the code can be live before it is, and the fallback select below must keep
  // working in the meantime.
  answered_days?: string[] | null;
  // When this question was FIRST answered, pinned by a trigger so it can never
  // move (migration 20260906183000). Optional in the type because the column
  // arrives with a hand-applied migration: a build can be live before it is.
  first_answered_at?: string | null;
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

// What the attempts read asks for, and what it falls back to.
//
// first_answered_at arrives with migration 20260906183000, which is applied by
// hand and therefore does NOT land at the same instant as this code. Asking
// Postgres for a column it does not have yet fails the WHOLE select, and this
// select is the dashboard - so the read degrades instead of dying: ask for the
// column, and if Postgres says it does not exist (42703), ask again without it
// and carry on with a heatmap that is exactly as wrong as it was yesterday.
// Same shape as the retry in getResumableSession, and for the same reason.
const ATTEMPT_COLUMNS =
  "is_correct, wrong_count, answered_at, first_answered_at, answered_days, saved, questions(section)";
const ATTEMPT_COLUMNS_WITHOUT_FIRST_ANSWERED = "is_correct, wrong_count, answered_at, saved, questions(section)";

// fetchAllRows throws a plain Error carrying PostgREST's message and not its
// code, so the fallback matches on the message. It is deliberately narrow: any
// other failure still propagates, because a dashboard that quietly shows the
// wrong totals is worse than one that errors.
const MISSING_FIRST_ANSWERED = /first_answered_at/;

// The two column lists are spelled out at both call sites rather than passed
// in as a string: supabase-js parses the select list from its LITERAL type to
// type the rows it hands back, and a `string` variable throws that away and
// types every row as an error placeholder.
//
// The .order("id") is load-bearing, not tidiness. fetchAllRows pages with
// .range(), which is OFFSET/LIMIT, and OFFSET without an ORDER BY has no
// defined row order in Postgres: the same row can come back on two pages while
// another never appears at all. Without it the section totals drifted between
// loads of unchanged data - "Math 11 of 1697" became "Math 12 of 1697" on a
// reload with nothing answered in between. id is the primary key, so it is
// unique and the paging is stable.
function readAttempts(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string,
  withFirstAnswered: boolean
): Promise<AttemptRow[]> {
  return fetchAllRows<AttemptRow>((from, to) =>
    withFirstAnswered
      ? supabase
          .from("question_attempts")
          .select(ATTEMPT_COLUMNS)
          .eq("user_id", userId)
          .order("id")
          .range(from, to)
      : supabase
          .from("question_attempts")
          .select(ATTEMPT_COLUMNS_WITHOUT_FIRST_ANSWERED)
          .eq("user_id", userId)
          .order("id")
          .range(from, to)
  );
}

// Which days this student sat a mock exam, in Tashkent days.
//
// Sitting a full 2h14m mock earned NO streak credit and did not count as
// practising today, because activity was derived from question_attempts alone
// and a mock writes to mock_answers instead. Two hours of the hardest work the
// app asks for, and the home screen said the student had done nothing.
//
// The timestamps come from mock_session_modules rather than from
// mock_sessions: mock_sessions.started_at exists but is null on all 28 live
// rows - nothing ever writes it - while mock_session_modules.started_at is set
// the moment a module begins (54 of 61 live rows have one). Both ends of each
// module are read, so an exam that starts at 23:50 and is submitted after
// midnight credits both days the student was actually sitting it.
//
// Two reads rather than an embed: mock_answers carries no user_id and the
// modules table reaches its owner only through mock_sessions, so the ids are
// fetched first (CLAUDE.md non-negotiable #3 - this is the filter by the
// signed-in user's id, and the second read can only see rows under those ids).
// A student has tens of sessions, not thousands, so neither read pages.
//
// Any failure yields an empty list rather than throwing: a mock table having a
// bad moment must cost the streak a day, never the whole home screen.
async function mockPracticeDays(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string
): Promise<string[]> {
  const { data: sessions, error } = await supabase.from("mock_sessions").select("id").eq("user_id", userId);
  if (error || !sessions || sessions.length === 0) return [];

  const { data: modules, error: moduleError } = await supabase
    .from("mock_session_modules")
    .select("started_at, submitted_at")
    .in(
      "session_id",
      sessions.map((s) => s.id as string)
    );
  if (moduleError || !modules) return [];

  const days = new Set<string>();
  for (const m of modules) {
    if (m.started_at) days.add(tashkentDayKey(m.started_at as string));
    if (m.submitted_at) days.add(tashkentDayKey(m.submitted_at as string));
  }
  return [...days];
}

// PAST PAPERS IS PRACTICE, AND THE HOME SCREEN DID NOT KNOW IT.
//
// Activity was built from question_attempts, then extended to mocks when it
// turned out that sitting a 2h14m exam earned a student nothing here. Past
// Papers writes to a third table and was never added, so a student who spent a
// week on the printed papers saw a streak of zero, a dark seven-day strip and
// a home screen telling them they had not practised at all.
//
// One read, not two: past_paper_attempts carries user_id directly, unlike
// mock_answers, so the filter by the signed-in student (CLAUDE.md
// non-negotiable #3) is on the row itself.
//
// WHAT THIS CAN AND CANNOT SEE. The table holds one row per (student,
// question) - unique (user_id, question_id) - so answering the same question
// again on a later day moves answered_at rather than inserting a row. Three
// timestamps are therefore read and all three are kept: created_at is the day
// the question was first opened, answered_at the last day it was answered, and
// checked_at the last day the student asked to be told whether they were right
// (migration 20260907120000). Days BETWEEN the first and the last are not
// recoverable from the row, exactly as they were not for question_attempts
// before answered_days was added.
//
// That gap is much smaller here than it was there. Mistakes practice re-picks
// the same bank question across weeks by design, which is what made the middle
// days matter; a past paper is worked through once, in order, and its
// questions are rarely revisited on a third separate day. Closing it properly
// would mean the same append-only column and trigger on this table - worth
// doing, not worth blocking a launch on, and it would leave the streak at zero
// until the migration was applied by hand.
//
// Any failure yields an empty list rather than throwing: one table having a
// bad moment must cost the streak a day, never the whole home screen.
async function pastPaperPracticeDays(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string
): Promise<string[]> {
  const { data, error } = await supabase
    .from("past_paper_attempts")
    .select("created_at, answered_at, checked_at")
    .eq("user_id", userId);
  if (error || !data) return [];

  const days = new Set<string>();
  for (const row of data) {
    const r = row as { created_at: string | null; answered_at: string | null; checked_at: string | null };
    // created_at is NOT NULL on this table, but a row is only evidence of
    // practice once an answer was actually given - opening a paper and reading
    // it is not a practice day, which is the rule migration 20260906250000
    // established for the question bank.
    if (!r.answered_at) continue;
    days.add(tashkentDayKey(r.answered_at));
    if (r.created_at) days.add(tashkentDayKey(r.created_at));
    if (r.checked_at) days.add(tashkentDayKey(r.checked_at));
  }
  return [...days];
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
  // The mock read is a fourth arm of the same Promise.all rather than a step
  // after it: it is two dependent round trips of its own, and running them
  // beside the others costs the dashboard nothing on the mobile connections
  // this app is built for.
  const [mathTotal, rwTotal, attempts, mockDays, paperDays] = await Promise.all([
    countSection(supabase, "math"),
    countSection(supabase, "rw"),
    readAttempts(supabase, userId, true).catch((err: unknown) => {
      if (!MISSING_FIRST_ANSWERED.test(String((err as Error)?.message ?? ""))) throw err;
      return readAttempts(supabase, userId, false);
    }),
    mockPracticeDays(supabase, userId),
    // Beside the others rather than after them, for the same reason the mock
    // read is: it is one more round trip, and a fifth arm of a Promise.all
    // costs the dashboard nothing on a slow mobile connection.
    pastPaperPracticeDays(supabase, userId),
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
    // THE RULE, and it is the same rule everywhere else in the app.
    //
    // This used to be `is_correct ? correct : mistake`, i.e. "the answer
    // standing right now". Every other screen had already moved on: the
    // Mistakes page (getAttemptQuestionList), the Incorrect chip on the filter
    // screen, question_filter_tree, question_filter_draw and question_item_stats
    // all mean "I have EVER got this wrong", because is_correct is overwritten
    // by a re-pick and wrong_count is not. src/lib/practice-filters.ts is where
    // that rule is written down; this file was the one place still disagreeing.
    //
    // What the student saw. Measured on the live table on 2026-09-06:
    // user_3IuINjdyr8LE9PF9Y1PLWOBA2vd - tile 3, Mistakes list 8.
    // user_3HfTDHNJvCJwNrTOjAPJhJ63gXz - tile 13, list 17.
    // user_3HVmobYp7PKarJgL8JFufiU67tQ - tile 15, list 18. And the same wrong
    // number was printed twice on the home screen, once on the tile and once
    // in the orange "You have N questions to review" banner that links
    // straight to the list that disagrees with it.
    //
    // totalCorrect moved WITH it, deliberately. The home screen prints
    // "N of M correct" beside the mistakes tile, and leaving accuracy on
    // "standing now" while mistakes counts "ever wrong" makes the two
    // arithmetically incompatible: user_3Is6R77jC272Iz04MHHuTlNVqW1 has 5
    // answered, 4 standing correct and 4 ever wrong, so the screen would have
    // read "4 of 5 correct" directly above "4 mistakes". The three numbers now
    // partition - correct + ever-wrong = answered - and "correct" means what
    // practice-filters.ts and question_item_stats already made it mean: right,
    // and never wrong. It is also the more honest reading of accuracy, because
    // the old one rose every time a student clicked another option until the
    // banner turned green.
    // TWO SEPARATE QUESTIONS, DELIBERATELY NOT A PARTITION.
    //
    // "Is this a mistake?" is the ever-wrong rule, because that is what the
    // Mistakes list this tile links to actually contains (getAttemptQuestionList,
    // question_filter_draw) and the two disagreeing is the bug that was fixed.
    //
    // "Is this correct?" stays the answer STANDING NOW, because that is what
    // both other readers of the word mean: performance.ts builds every
    // checkpoint entry as Boolean(a.is_correct), and admin_account_stats
    // filters on is_correct is true. Making them partition moved accuracy and
    // left those two behind - one live student's home read "2 of 10 correct,
    // 20%" while the Performance page one tap away read "7 of 10, 70%", off
    // the same ten rows. A student who gets a question wrong and then right
    // has both a mistake to review AND a question they can now do; the tile
    // prints the two numbers separately and they were never required to sum.
    if (a.is_correct === false || (a.wrong_count ?? 0) > 0) mistakeCount++;
    if (a.is_correct) totalCorrect++;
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
    // first_answered_at, not answered_at, because answered_at MOVES. submitAnswer
    // upserts it on every re-pick, so re-answering an old question drags that
    // attempt's day forward - and if it was the only attempt on the original
    // day, a day the student really practised goes dark and a streak they
    // really earned shortens after the fact. One live row already does this
    // (see migration 20260906183000). first_answered_at is pinned by a trigger
    // and cannot move; ?? answered_at covers rows the backfill has not reached
    // and databases where the migration has not been applied yet.
    // BOTH days, not one of them. question_attempts holds one row per
    // (student, question), so a re-answer never creates a new row - it moves
    // answered_at on the existing one. Keying the day off first_answered_at
    // alone therefore gave a student who spent today entirely on Mistakes
    // practice NO credit for today, which is precisely the work this product
    // exists to encourage. A live account had 2026-09-03 disappear from its
    // day set that way. Adding first_answered_at keeps what migration
    // 20260906183000 was written for - a day once earned can never be taken
    // back by a later re-answer - and adding answered_at restores credit for
    // the day the work actually happened. It is a Set: a row whose two dates
    // fall on one day still contributes one day.
    // EVERY day, not only the first and the last.
    //
    // The two lines below record exactly two days per row, because that is all
    // the row itself remembers: answered_at is overwritten on every re-pick.
    // A student who answered a question on Monday, again on Wednesday and
    // again on Friday left Monday and Friday - so Wednesday vanished from the
    // heatmap and broke a streak they had genuinely earned, with nothing on
    // screen to explain it.
    //
    // answered_days (migration 20260906200000) is append-only and written by a
    // database trigger, so it holds the middle days too. The two lines are
    // kept beneath it deliberately: the column is backfilled only as far back
    // as the row could prove, and a Set makes the overlap free.
    for (const day of a.answered_days ?? []) practiceDays.add(day);
    practiceDays.add(tashkentDayKey(a.first_answered_at ?? a.answered_at));
    practiceDays.add(tashkentDayKey(a.answered_at));
    // Counted off answered_at on purpose, unlike the day above: this is
    // "N questions in the last 7 days" (StreakCard.tsx), a measure of recent
    // work, so a question answered again this week is work done this week.
    if (tashkentDayKey(a.answered_at) >= sevenDaysAgo) answeredLast7Days++;
  }

  // A mock exam is practice. Added to the same Set, so a day carrying both a
  // mock module and a practice answer stays ONE day - the streak and the strip
  // read days, never a count of things done. answeredLast7Days is deliberately
  // untouched here: it counts question-bank questions, and a mock's answers
  // live in mock_answers and are not among them.
  for (const day of mockDays) practiceDays.add(day);

  // Past Papers is practice too. Same Set, so a day carrying a bank question, a
  // mock module and a past-paper answer stays ONE day. answeredLast7Days is
  // deliberately untouched for the same reason it is untouched above: it counts
  // question-bank questions, and past-paper questions are not among them.
  for (const day of paperDays) practiceDays.add(day);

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

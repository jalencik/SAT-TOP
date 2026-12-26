import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// The numbers on the home screen, pinned.
//
// Every rule below was WRONG on the live database on 2026-09-06, and every one
// of them was wrong in a way a student could see without being able to explain:
//
//   * the Mistakes tile counted "the answer standing now is wrong" while the
//     Mistakes page it links to counts "I have EVER got this wrong". Measured:
//     user_3IuINjdyr8LE9PF9Y1PLWOBA2vd saw 3 on the tile and 8 in the list;
//     user_3HfTDHNJvCJwNrTOjAPJhJ63gXz saw 13 and 17. The same wrong number
//     was printed twice, on the tile and in the orange review banner.
//   * sitting a full 2h14m mock exam earned no streak credit at all, because
//     activity came only from question_attempts.
//   * a day a student really practised could be UN-marked later, because
//     submitAnswer overwrites answered_at on a re-pick. One live row proves it:
//     user_3HVmobYp7PKarJgL8JFufiU67tQ has an attempt created 2026-08-06 whose
//     answered_at now reads 2026-09-03.
//
// dashboard.ts is a "use server" module, so its pure helpers cannot be
// exported (Next allows only async exports from such a file) and cannot be
// imported here under the react-server condition either. The rules are
// therefore asserted from source text with comments stripped, which is the
// house pattern - see tests/seo.test.ts and tests/practice-page.test.ts.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true on this repo, so the same file is LF in one checkout and
// CRLF in the next. Every assertion here is on source text, so a regex written
// with \n has to be given \n.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
// SQL comments open with "--", not "//", so they need their own stripper - and
// they matter more here than usual, because the migration below writes out the
// reason for each rule in prose directly above the line that encodes it. An
// assertion that matched the prose would keep passing over a gutted function.
const stripSql = (src: string) => src.replace(/^\s*--.*$/gm, "");

const dashboard = stripComments(read("src/lib/dashboard.ts"));

// ---------------------------------------------------------------------------
// WHY HALF OF THIS FILE NOW READS SQL.
//
// On 2026-09-10 the home screen stopped being a JavaScript fold. /app used to
// read the student's ENTIRE answer history - up to 3,287 rows over four serial
// pages - plus two counts, two dependent mock reads and a past-paper read, and
// reduce all of it to about ten scalars in dashboard.ts. It is one RPC now:
// dashboard_stats(text), defined in the migration named below and already
// applied to the live database.
//
// NOT ONE RULE IN THIS FILE WAS DROPPED. Every assertion below still asserts
// the same thing it asserted on 2026-09-06 - the ever-wrong mistake rule,
// "correct" meaning the answer standing now, a day that can never be un-marked,
// mock modules and past papers counting as practice, and CLAUDE.md
// non-negotiable #3 on every user-owned table. What changed is only WHERE each
// one is written down, so each ported test says so in its own comment. A test
// about SQL living in a file named after a TypeScript module is confusing
// exactly once; a rule quietly deleted because its file moved is confusing for
// ever.
//
// Written a second time on 2026-12-22, with the answers to the books' own
// questions beside the bank's, and a third time on 2026-12-23, with every day of
// Past Papers. The database runs the last one, so that is the one read here.
const COUNTING_MIGRATION = "20261223150000_a_past_paper_day_is_kept.sql";
const counting = stripSql(read(`supabase/migrations/${COUNTING_MIGRATION}`));

function sqlFunction(name: string): string {
  const found = counting.match(
    new RegExp(`create or replace function public\\.${name}[\\s\\S]*?\\$\\$;`, "i")
  );
  if (!found) throw new Error(`${name} is not in ${COUNTING_MIGRATION} any more`);
  return found[0];
}

const statsFn = sqlFunction("dashboard_stats");

// The CTE the streak, the heatmap and "practised today" are all counted from.
// Sliced rather than matched: it is a UNION of eight selects across four
// tables, and no single readable pattern describes the whole of it.
const daysCte = statsFn.slice(statsFn.indexOf("days as ("), statsFn.indexOf("streak_anchor as ("));

// One scalar out of dashboard_stats's final select list, by the name it is
// returned under. Each item of that list begins at column 4 with "(" or
// "case"; every continuation line is indented further, which is what makes the
// last such start before "as <name>" the beginning of that expression.
function scalarExpr(name: string): string {
  const at = statsFn.indexOf(` as ${name}`);
  assert.notEqual(at, -1, `dashboard_stats no longer returns ${name}`);
  const before = statsFn.slice(0, at);
  const starts = [...before.matchAll(/\n {4}(?=\(|case\b)/g)];
  const last = starts[starts.length - 1];
  assert.ok(last, `could not find where the expression for ${name} begins`);
  return before.slice(last.index);
}

const countOf = (src: string, needle: string) => src.split(needle).length - 1;

describe("the Mistakes tile counts what the Mistakes page counts", () => {
  test("the attempts read asks for wrong_count", () => {
    // MOVED to SQL. dashboard.ts selects no columns at all any more; the read
    // is the `mine` CTE inside dashboard_stats. The rule is untouched: without
    // this column in the payload the ever-wrong rule cannot be evaluated at
    // all, and the select it replaced asked only for is_correct.
    const mine = statsFn.slice(statsFn.indexOf("mine as ("), statsFn.indexOf("answered as ("));
    assert.match(
      mine,
      /a\.wrong_count/,
      "dashboard_stats must read wrong_count - it is the only column that survives a correct re-pick"
    );
  });

  test("mistakeCount uses the ever-wrong rule, so it matches the page it links to", () => {
    // The rule, written once in src/lib/practice-filters.ts:
    //   incorrect = answered AND (is_correct is not true OR wrong_count > 0)
    // Asserted on the increment itself rather than on a named variable: the
    // first version of this test pinned `const everWrong = ...` and an
    // `else if`, which made it a test of the SHAPE of the code. It passed
    // while the numbers were wrong and failed when they were fixed, which is
    // the wrong way round.
    //
    // MOVED to SQL: the counting loop is a `count(*) where <predicate>` inside
    // dashboard_stats now, so the predicate is asserted where it is written -
    // and for the same reason as before, on the counted expression itself
    // rather than on any name given to it.
    const expr = scalarExpr("mistake_count");
    assert.match(expr, /wrong_count/, "must consider wrong_count - it is what survives a correct re-pick");
    assert.match(expr, /is_correct/);
    assert.match(expr, /count\(\*\)/, "mistake_count must still be a count of this student's answers");
  });

  // THE TEST THAT WOULD HAVE CAUGHT BOTH BUGS.
  //
  // "Correct" is computed in three places and a student is shown two of them
  // one tap apart. First the dashboard used a different rule from the Mistakes
  // list (tile said 3, page listed 8). Then the fix moved the dashboard's
  // totalCorrect too, and the SAME student's home read "2 of 10 correct, 20%"
  // while Performance read "7 of 10, 70%" off the same ten rows.
  //
  // So this asserts across files: whatever "correct" means on the dashboard
  // must be what it means to the checkpoint writer feeding the Performance
  // page. Both are "the answer standing now".
  test("`correct` means the same thing on the dashboard as on the Performance page", () => {
    const performance = read("src/lib/performance.ts");
    // performance.ts: correct: Boolean(a.is_correct) - standing now, no wrong_count.
    // Still TypeScript, still the same line; only the dashboard's half moved.
    assert.match(
      performance,
      /correct:\s*Boolean\(\s*a\.is_correct\s*\)/,
      "performance.ts is expected to define correct as the answer standing now"
    );
    // MOVED to SQL. dashboard_stats must therefore NOT qualify total_correct
    // with wrong_count.
    assert.doesNotMatch(
      scalarExpr("total_correct"),
      /wrong_count/,
      "total_correct must stay on `standing now` unless performance.ts and admin_account_stats move with it - otherwise the Accuracy tile and the page it links to disagree"
    );
    // And they are deliberately not a partition, which is worth stating. In
    // JavaScript that was an `else if` this asserted was absent; in SQL it is
    // the shape of the expression - mistake_count is its own count over the
    // same rows, never total_answered minus total_correct.
    assert.doesNotMatch(
      scalarExpr("mistake_count"),
      /total_correct|total_answered/,
      "mistake_count and total_correct are independent questions, not two halves of one"
    );
  });
});

describe("a day once practised is never un-marked", () => {
  test("practice days come from first_answered_at before answered_at", () => {
    // MOVED to SQL: tashkentDayKey(a.first_answered_at ?? a.answered_at) is
    // now a coalesce inside the days CTE, with the same fallback in the same
    // order and the same time zone.
    assert.match(
      daysCte,
      /coalesce\(first_answered_at, answered_at\) at time zone 'Asia\/Tashkent'/,
      "the pinned first day must still be preferred to the overwritable one"
    );
  });

  test("the column cannot be missing when the fold runs", () => {
    // MOVED, AND HARDENED - this is the one rule in the file whose SHAPE
    // changed, so read this before assuming the old assertion was dropped.
    //
    // dashboard.ts used to carry ATTEMPT_COLUMNS_WITHOUT_FIRST_ANSWERED, a
    // second column list to retry with, because the code could ship before the
    // hand-applied migration did and asking Postgres for a column that does
    // not exist fails the WHOLE select - a dead home screen, which is far
    // worse than a heatmap that is briefly as wrong as it was yesterday.
    //
    // There is no column list here to fall back FROM any more, and there is
    // also nothing left to fall back from: a `language sql` body is parsed and
    // its column references resolved when the function is CREATED, so
    // 20260910190000 simply cannot be applied to a database that lacks
    // first_answered_at. The window the fallback existed to cover is closed by
    // ordering instead - the migration that adds the column sorts first, so it
    // is applied first - and the failure it guarded against now surfaces at
    // apply time, to whoever is applying it, instead of at 3am to a student.
    assert.match(statsFn, /language sql/i, "a plpgsql body would defer the check to run time");
    assert.match(statsFn, /first_answered_at/);
    const adder = readdirSync(path.join(ROOT, "supabase/migrations")).filter((f) =>
      f.includes("first_answered_at")
    );
    assert.equal(adder.length, 1, "expected exactly one migration adding first_answered_at");
    assert.ok(
      adder[0] < COUNTING_MIGRATION,
      `${adder[0]} must sort before ${COUNTING_MIGRATION}, or the fold can be applied to a database without the column`
    );
  });

  test("a migration pins first_answered_at in the database", () => {
    const dir = path.join(ROOT, "supabase/migrations");
    const sql = readdirSync(dir)
      .filter((f) => f.includes("first_answered_at"))
      .map((f) => readFileSync(path.join(dir, f), "utf8"))
      .join("\n");
    assert.ok(sql.length > 0, "expected a migration adding question_attempts.first_answered_at");
    assert.match(sql, /add column if not exists first_answered_at/i);
    // Backfilled from created_at, or every historic day is lost the moment
    // the column ships.
    assert.match(sql, /update public\.question_attempts/i);
    // A trigger, not application code: every write path to this table has to
    // be covered, including ones this repo does not own yet.
    assert.match(sql, /create trigger/i);
    assert.match(sql, /before insert or update/i);
  });
});

describe("a mock exam counts as practising", () => {
  test("the dashboard reads mock activity", () => {
    // MOVED to SQL: the two dependent round trips dashboard.ts used to make
    // are two selects inside the days CTE.
    assert.match(statsFn, /public\.mock_sessions/);
    assert.match(statsFn, /public\.mock_session_modules/);
    // Both ends of each module, so an exam started at 23:50 and submitted
    // after midnight credits both days.
    assert.match(daysCte, /m\.started_at at time zone 'Asia\/Tashkent'/);
    assert.match(daysCte, /m\.submitted_at at time zone 'Asia\/Tashkent'/);
  });

  test("mock days feed the streak set, so they cannot be double-counted", () => {
    // MOVED to SQL. practiceDays was a Set and its replacement is a UNION -
    // the same guarantee spelled a different way: a day with both a mock
    // module and a practice answer is one day, not two. UNION ALL here would
    // be the bug, so it is asserted absent.
    assert.ok(
      daysCte.includes("public.mock_session_modules"),
      "mock modules must feed the same day set the streak is counted from"
    );
    assert.doesNotMatch(daysCte, /union\s+all/i, "UNION ALL would let one day be counted twice");
    assert.match(daysCte, /\bunion\b/i);
    // ...and what actually reads it counts DISTINCT days, never rows.
    assert.match(statsFn, /select distinct d from days/);
  });

  test("mock days do NOT inflate the question count in the 7-day strip", () => {
    // answeredLast7Days is "N questions in the last 7 days" (StreakCard.tsx)
    // and mock answers are not question-bank questions. MOVED to SQL, where
    // the line is drawn by which CTE the count reads: `answered`, which is
    // question_attempts alone, and never `days`.
    const expr = scalarExpr("answered_last_7_days");
    assert.match(expr, /from answered\b/, "the 7-day count must stay on question-bank answers");
    assert.doesNotMatch(expr, /mock/i, "mock days must not be added to answered_last_7_days");
    assert.doesNotMatch(expr, /from days\b/, "counting the day set here would count mock days as questions");
  });
});

describe("every day a student practised is kept, not only the first and the last", () => {
  // question_attempts holds ONE row per (student, question) and submitAnswer
  // overwrites answered_at on every re-pick, so the row itself remembers only
  // two days. Answer a question on Monday, again on Wednesday, again on
  // Friday, and the row says Monday and Friday - Wednesday is gone. If
  // Wednesday's whole day of work was re-answered later, the day vanished from
  // the heatmap and broke a streak the student had genuinely earned, with
  // nothing on screen to explain it.
  //
  // Live proof the two-day shape is real, from the row this file already
  // documents: answered_days for that attempt backfilled to
  // {2026-08-06, 2026-09-03} - a created date and a much later re-answer, with
  // everything between unrecorded.

  test("the read asks for answered_days", () => {
    // MOVED to SQL: the `mine` CTE is the read now.
    const mine = statsFn.slice(statsFn.indexOf("mine as ("), statsFn.indexOf("answered as ("));
    assert.match(mine, /a\.answered_days/);
  });

  test("every recorded day joins the streak set", () => {
    // MOVED to SQL. The JavaScript spread each row's array into practiceDays;
    // the SQL unnests it into the same UNION the streak counts from.
    assert.match(
      daysCte,
      /select unnest\(answered_days\) as d from answered/,
      "the append-only day list must feed the same set the streak is counted from"
    );
  });

  test("the first/last pair is kept alongside it, not replaced", () => {
    // answered_days is backfilled only as far back as each row could prove, so
    // the two derived days stay as the floor. MOVED to SQL, where UNION does
    // for free what the Set did - the overlap costs nothing and the floor
    // still holds.
    assert.match(daysCte, /coalesce\(first_answered_at, answered_at\) at time zone 'Asia\/Tashkent'\)::date\s+from answered/);
    assert.match(daysCte, /select \(answered_at at time zone 'Asia\/Tashkent'\)::date\s+from answered/);
  });

  test("this column cannot be missing when the fold runs either", () => {
    // MOVED AND HARDENED, exactly as first_answered_at above - read that
    // comment for why the fallback column list is gone rather than dropped.
    // Same hazard, same closure: a `language sql` body resolves answered_days
    // at CREATE time, and the migration that adds the column sorts first.
    assert.match(statsFn, /answered_days/);
    const adder = readdirSync(path.join(ROOT, "supabase/migrations")).filter((f) =>
      f.includes("record_every_practice_day")
    );
    assert.equal(adder.length, 1, "expected exactly one migration adding answered_days");
    assert.ok(
      adder[0] < COUNTING_MIGRATION,
      `${adder[0]} must sort before ${COUNTING_MIGRATION}, or the fold can be applied to a database without the column`
    );
  });

  test("a migration records the days in the database, by trigger", () => {
    const dir = path.join(ROOT, "supabase/migrations");
    const sql = readdirSync(dir)
      .filter((f) => f.includes("record_every_practice_day"))
      .map((f) => readFileSync(path.join(dir, f), "utf8"))
      .join("\n");
    assert.ok(sql.length > 0, "expected a migration adding question_attempts.answered_days");
    assert.match(sql, /add column if not exists answered_days/i);
    // A trigger, not application code: every write path has to be covered,
    // including ones this repo does not own yet.
    assert.match(sql, /create trigger/i);
    assert.match(sql, /before insert or update/i);
    // Tashkent, not UTC - a student answering at 01:00 is practising today.
    assert.match(sql, /Asia\/Tashkent/);
    // Append-only: a day already recorded is never removed.
    assert.match(sql, /not \(today = any \(new\.answered_days\)\)/);
  });
});

// ---------------------------------------------------------------------------
// TWO ACCURACY FIGURES THAT MEASURE DIFFERENT THINGS MUST NOT SHARE A NAME.
//
// The home screen's Accuracy tile counts EVERY answer, including practice from
// Saved and Mistakes. The Performance page totals the checkpoints written when
// a Question Bank session is finished - and Saved/Mistakes practice never
// writes one. Both numbers are worth having and neither was wrong; what was
// wrong was that both were called "accuracy" and the tile linked straight to
// the other one. A student who tapped 78% could land on a different figure, or
// - having only ever practised from Saved or Mistakes - on a screen saying
// they had done nothing. The app disagreeing with itself about how a student
// is doing is the kind of thing they stop trusting permanently.

describe("the Performance screen says what it is measuring", () => {
  const perfPage = stripComments(read("src/app/app/performance/page.tsx"));

  test("its accuracy is scoped to sessions in the label itself", () => {
    // Not in a tooltip, not in a paragraph further down - in the label a
    // student reads at the same moment they read the number.
    assert.match(perfPage, /label=\{t\("Accuracy in finished sets"\)\}/);
    assert.doesNotMatch(perfPage, /label=(?:\{t\()?"Overall accuracy"/);
  });

  test('the topic breakdown does not claim to be "all-time"', () => {
    // It is built from checkpoints alone, so calling it all-time was a claim
    // about data it does not contain. The heading right over the bars says what
    // they count, whatever a domain is called there.
    const bars = perfPage.indexOf("sortedDomainEntries(mathBreakdown)");
    assert.notEqual(bars, -1, "the breakdown is gone, or is drawn some other way");
    const heading = [...perfPage.slice(0, bars).matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].at(-1)?.[1] ?? "";
    assert.match(heading, /\bacross your sessions\b/, `"${heading}" does not say which answers it counts`);
    assert.doesNotMatch(perfPage, /\ball[- ]time\b/i);
  });

  test("the empty state explains why it can be empty while the tile is not", () => {
    // The one sentence that stops the two screens simply contradicting each
    // other for a student who practises from Saved or Mistakes.
    assert.match(perfPage, /Saved or Mistakes does not create a session/);
  });

  test("checkpoints are paged, so old sessions are not silently dropped", () => {
    // PostgREST caps an unbounded select at 1000 rows and reports no error.
    // Ordered created_at DESC, the rows lost would be the OLDEST - so accuracy,
    // questions reviewed and the whole domain breakdown would quietly start
    // describing only recent history with nothing on screen saying so.
    const perf = stripComments(read("src/lib/performance.ts"));
    const fn = perf.slice(perf.indexOf("export async function getUserCheckpoints"));
    assert.match(fn, /fetchAllRows/);
    assert.match(fn, /\.range\(from, to\)/);
  });
});

// ---------------------------------------------------------------------------
// A DAY A STUDENT DID NOT PRACTISE MUST NOT EXTEND THEIR STREAK.
//
// 20260906200000 added answered_days to fix the mirror-image bug - a day a
// student really practised being dropped out of the middle of a streak. That
// fix is right. What it got wrong was WHEN the day gets appended: the trigger
// fired on every insert or update and appended today unconditionally, and
// answering is not the only thing that writes to question_attempts.
// setSaved() and setMarkedForReview() both upsert the same row and neither
// touches answered_at. So a student who answered a question on Monday and then
// merely BOOKMARKED that old question on Thursday - without answering anything
// - had Thursday added to their streak and heatmap.
//
// The streak is the one number in this product whose whole value is that it is
// true. One a student did not earn teaches them the number means nothing.
//
// Proven against the live database on 2026-09-06, inside a transaction that
// was rolled back: a bookmark-shaped update added today = FALSE, an
// answered_at update added today = TRUE.

describe("only an answer marks a practice day", () => {
  const migration = read(
    "supabase/migrations/20260906250000_only_an_answer_marks_a_practice_day.sql"
  );

  test("the trigger asks whether this write was actually an answer", () => {
    assert.match(migration, /is_an_answer/);
    // An upsert that omits answered_at leaves the stored value alone, so it
    // arrives here unchanged - that is exactly what the two bookmark paths do,
    // and exactly what this comparison catches.
    assert.match(migration, /new\.answered_at is distinct from old\.answered_at/);
    assert.match(migration, /if not is_an_answer then\s*\n\s*return new;/);
  });

  test("a first answer on a row created by a bookmark still counts", () => {
    // `is distinct from` rather than <> so null -> a timestamp counts. A row
    // can exist before it is ever answered, and that answer is a real
    // practice day.
    assert.match(migration, /tg_op = 'INSERT'/);
    assert.match(migration, /new\.answered_at is not null/);
  });

  test("it cleans up only the days that cannot possibly be real", () => {
    // A row that has NEVER been answered has no practice day, by definition,
    // and 20260906200000's backfill was scoped to answered rows - so anything
    // there came from the unconditional trigger.
    assert.match(migration, /where answered_at is null/);
    // And deliberately does NOT guess at rows that HAVE been answered: a
    // bookmark day and a practice day are indistinguishable in what was
    // stored, and deleting a real one is the very bug 20260906200000 exists to
    // prevent.
    assert.doesNotMatch(migration, /where answered_at is not null[\s\S]{0,200}answered_days = '\{\}'/);
  });
});

// ---------------------------------------------------------------------------
// PAST PAPERS IS PRACTICE TOO.
//
// The streak and the seven-day strip were built from question_attempts, then
// extended to mock_answers when it turned out that sitting a 2h14m mock earned
// a student nothing on the home screen. Past Papers writes to a third table,
// past_paper_attempts, and was never added - so a student who spent a week
// working through the printed papers had a streak of zero, a dark seven-day
// strip, and a home screen telling them they had not practised at all.
//
// That is the same failure the mock fix was written for, on the section of the
// app the owner asked for by name.

describe("past papers count as practising", () => {
  test("the dashboard reads past-paper activity", () => {
    // MOVED to SQL: the separate round trip is three selects in the days CTE.
    assert.match(statsFn, /public\.past_paper_attempts/);
  });

  test("past-paper days feed the same Set, so a day is never counted twice", () => {
    // One day carrying a bank question, a mock module and a past-paper answer
    // is ONE day. The streak reads days, never a count of things done. MOVED
    // to SQL: the Set became the same UNION the mock days join.
    assert.ok(
      daysCte.includes("public.past_paper_attempts"),
      "past-paper days must feed the same day set as bank answers and mock modules"
    );
    assert.doesNotMatch(daysCte, /union\s+all/i, "UNION ALL would let one day be counted twice");
  });

  test("past-paper days do NOT inflate the question count in the 7-day strip", () => {
    // answeredLast7Days is "N questions in the last 7 days" (StreakCard.tsx),
    // and it counts question-bank questions. Past-paper questions live in
    // past_paper_questions and are not among them - the same line the mock fix
    // was careful not to cross. MOVED to SQL, and drawn the same way: the
    // count reads `answered`, which is question_attempts alone.
    const expr = scalarExpr("answered_last_7_days");
    assert.match(expr, /from answered\b/);
    assert.doesNotMatch(expr, /past_paper/i, "past-paper days must not be added to answered_last_7_days");
  });

  test("a past-paper row with no usable date costs a day, never the whole home screen", () => {
    // MOVED, AND ITS SHAPE CHANGED - the second of the two rules in this file
    // that is not a like-for-like port, so read this before assuming it was
    // weakened.
    //
    // The old rule was about a FAILED ROUND TRIP: pastPaperPracticeDays caught
    // its own error and returned [], because the home screen is the first
    // thing every student sees and one struggling table must not blank it.
    // There is no separate round trip left to fail - the whole home screen is
    // one statement - and a past_paper_attempts that did not exist could not
    // reach a student at all, because the function would fail to be created.
    //
    // What survives, and is still worth pinning, is the smaller version of the
    // same rule: a row that yields no usable date is dropped rather than
    // carried into the day set as a null...
    assert.match(daysCte, /where d is not null/, "a null date must be dropped, not counted as a day");
    // ...and a student with nothing in past_paper_attempts at all still gets a
    // seven-day strip, not a null one.
    assert.match(
      statsFn,
      /coalesce\(\s*\(select array_agg\(distinct d order by d\) from days/,
      "an empty day set must come back as an empty array, not null"
    );
  });

  // D9: Monday, the same questions on Tuesday, once more on Wednesday. The row
  // held its first and its last day, and Tuesday broke the streak.
  test("a day between the first and the last answer to a question is kept", () => {
    assert.match(
      daysCte,
      /select unnest\(p\.answered_days\)\s+from public\.past_paper_attempts p\s+where p\.user_id = p_user_id/,
      "the days between are not read"
    );
    // The database adds the day itself, on every new answer and on nothing
    // else: showing an answer or re-marking it is no practice.
    const trigger = sqlFunction("past_paper_attempts_record_day");
    assert.match(trigger, /new\.answered_at is not distinct from old\.answered_at then\s+return new;/);
    assert.match(trigger, /new\.answered_days := new\.answered_days \|\| today;/);
    assert.match(trigger, /at time zone 'Asia\/Tashkent'/);
    assert.match(counting, /before insert or update on public\.past_paper_attempts/);
  });

  test("the days still known are given back once, and none is invented", () => {
    const backfill = counting.slice(counting.indexOf("update public.past_paper_attempts a"), counting.indexOf("create or replace function public.dashboard_stats"));
    assert.match(backfill, /unnest\(p\.answered_days\)/, "running it again would drop the days added since");
    assert.match(backfill, /array\[p\.created_at, p\.answered_at, p\.checked_at\]/);
    assert.match(backfill, /from public\.past_paper_attempt_events e/);
    assert.doesNotMatch(backfill, /generate_series|now\(\)/);
  });

  test("the past-paper read is filtered by the signed-in student", () => {
    // CLAUDE.md non-negotiable #3. past_paper_attempts carries user_id on the
    // row itself, so each of these is one read and one filter. MOVED to SQL,
    // and asserted on EVERY read of the table rather than on one function, so
    // a fourth select added later cannot slip through unfiltered.
    const reads = daysCte.split("public.past_paper_attempts").slice(1);
    assert.ok(reads.length >= 1, "expected past_paper_attempts to be read");
    for (const read of reads) {
      assert.match(
        read,
        /^\s*p\s+where p\.user_id = p_user_id/,
        "every read of past_paper_attempts must filter by p_user_id"
      );
    }
  });
});

// ---------------------------------------------------------------------------
// NO READ IN THE FOLD CAN REACH ANOTHER STUDENT'S ROWS (CLAUDE.md #3).
//
// Its own block because it is now the thing this migration could get most
// catastrophically wrong. While the home screen was JavaScript, each of these
// reads was a separate `.eq("user_id", userId)` sitting next to the function
// that made it, and the three tests above each carried their own copy of the
// rule. They are one statement over five tables now, so the rule is one thing
// and belongs in one place.
//
// tests/scale-under-load.test.ts pins the grants and counts the filters. This
// block pins them read by read, so a missing one names the table it is missing
// from.
describe("no read in the home-screen fold can reach another student's rows", () => {
  // THE SUBTLE ONE.
  //
  // Of the five tables dashboard_stats touches, four carry user_id and are
  // filtered in their own WHERE. mock_session_modules carries NO user_id: a
  // module row knows only which session it belongs to. So it is the one read
  // in the whole fold that cannot be checked by reading its own WHERE clause,
  // and the one a later edit could widen to every student in the product
  // without looking wrong. The TypeScript did this as two round trips - read
  // my sessions, then read those sessions' modules - and a join is the same
  // two-step, but only for as long as the join is actually there.
  test("mock_session_modules is only ever reached through a filtered join", () => {
    const reads = daysCte.split("public.mock_session_modules").slice(1);
    assert.ok(reads.length >= 2, "expected both ends of a mock module to be read");
    for (const read of reads) {
      assert.match(
        read,
        /^\s*m\s+join public\.mock_sessions s on s\.id = m\.session_id\s+where s\.user_id = p_user_id/,
        "mock_session_modules has no user_id - it must be joined to a mock_sessions filtered by p_user_id, never read on its own"
      );
    }
    // ...and it is read nowhere else in the fold, joined or otherwise.
    assert.equal(countOf(statsFn, "public.mock_session_modules"), reads.length);
  });

  test("the answer history itself is filtered by the signed-in student", () => {
    // The first and largest of the reads, and the one every count above is
    // derived from. It is two tables now: the bank's answers and the books'.
    const mine = statsFn.slice(statsFn.indexOf("mine as ("), statsFn.indexOf("answered as ("));
    assert.match(mine, /from public\.question_attempts a/);
    assert.match(mine, /where a\.user_id = p_user_id/);
    // The bank it joins is shared content and deliberately unfiltered, so the
    // only unfiltered read in this body is public.questions.
    assert.match(mine, /join public\.questions q on q\.id = a\.question_id/);
    assert.match(mine, /from public\.book_attempts b\s+join public\.book_own_questions o on o\.id = b\.question_id\s+where b\.user_id = p_user_id/);
    assert.equal(countOf(statsFn, "public.book_attempts"), 1, "the books' answers are read somewhere without the filter");
  });

  test("a book's own question is work done, and never one of the bank's", () => {
    // "312 of 1,697 done" is about the question bank. A question that is not in
    // it has to count for the streak and for "answered", and not for that.
    assert.match(scalarExpr("math_solved"), /where section = 'math' and in_bank\)/);
    assert.match(scalarExpr("rw_solved"), /where section = 'rw' and in_bank\)/);
    for (const name of ["total_answered", "total_correct", "saved_count", "mistake_count"]) {
      assert.doesNotMatch(scalarExpr(name), /in_bank/, `${name} leaves the books out`);
    }
  });

  test("and the id it filters on is never the caller's to choose", () => {
    // p_user_id is a parameter, so the filters above are only worth anything
    // if the server is what fills it in. getDashboardStats takes no argument
    // and passes the id Clerk verified; the browser cannot call the function
    // at all. (tests/scale-under-load.test.ts pins the grants; this pins the
    // one line that connects them to this file's rules.)
    assert.match(dashboard, /export async function getDashboardStats\(\s*\)/);
    assert.match(dashboard, /"dashboard_stats",\s*\{\s*p_user_id:\s*userId\s*\}/);
    assert.match(dashboard, /const userId = await getCurrentUserId\(\)/);
  });
});

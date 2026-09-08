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
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const dashboard = stripComments(read("src/lib/dashboard.ts"));

describe("the Mistakes tile counts what the Mistakes page counts", () => {
  test("the attempts read asks for wrong_count", () => {
    // Without this column in the payload the ever-wrong rule cannot be
    // evaluated at all - the old select asked only for is_correct.
    assert.match(dashboard, /select\(\s*ATTEMPT_COLUMNS|wrong_count/);
    assert.ok(
      /wrong_count/.test(dashboard),
      "dashboard.ts must read wrong_count - it is the only column that survives a correct re-pick"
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
    // Greedy up to the last ")" on the line: the predicate itself contains
    // parentheses - `(a.wrong_count ?? 0) > 0` - so a [^)]* class stops short.
    const line = dashboard.match(/if\s*\((.*)\)\s*mistakeCount\+\+/);
    assert.ok(line, "expected a single predicate that increments mistakeCount");
    assert.match(line[1], /wrong_count/, "must consider wrong_count - it is what survives a correct re-pick");
    assert.match(line[1], /is_correct/);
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
    assert.match(
      performance,
      /correct:\s*Boolean\(\s*a\.is_correct\s*\)/,
      "performance.ts is expected to define correct as the answer standing now"
    );
    // dashboard.ts must therefore NOT qualify totalCorrect with wrong_count.
    const totalCorrect = dashboard.match(/if\s*\((.*)\)\s*totalCorrect\+\+/);
    assert.ok(totalCorrect, "expected a single predicate that increments totalCorrect");
    assert.doesNotMatch(
      totalCorrect[1],
      /wrong_count/,
      "totalCorrect must stay on `standing now` unless performance.ts and admin_account_stats move with it - otherwise the Accuracy tile and the page it links to disagree"
    );
    // And they are deliberately not a partition, which is worth stating.
    assert.doesNotMatch(
      dashboard,
      /else\s+if\s*\(.*\)\s*totalCorrect\+\+/,
      "mistakeCount and totalCorrect are independent questions, not two halves of one"
    );
  });
});

describe("a day once practised is never un-marked", () => {
  test("practice days come from first_answered_at before answered_at", () => {
    assert.match(dashboard, /tashkentDayKey\(\s*a\.first_answered_at\s*\?\?\s*a\.answered_at\s*\)/);
  });

  test("the read degrades if the column is not there yet", () => {
    // The column arrives with a hand-applied migration, so the code can be
    // live before the column is. Asking for a column that does not exist
    // fails the whole select, and a dead dashboard is far worse than a
    // heatmap that is briefly as wrong as it was yesterday.
    assert.ok(
      /ATTEMPT_COLUMNS_WITHOUT_FIRST_ANSWERED/.test(dashboard),
      "expected a fallback column list for the pre-migration database"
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
    assert.match(dashboard, /mock_sessions/);
    assert.match(dashboard, /mock_session_modules/);
  });

  test("mock days feed the streak set, so they cannot be double-counted", () => {
    // practiceDays is a Set: a day with both a mock module and a practice
    // answer is one day, not two.
    assert.match(dashboard, /for\s*\(const day of mockDays\)\s*practiceDays\.add\(day\)/);
  });

  test("mock days do NOT inflate the question count in the 7-day strip", () => {
    // answeredLast7Days is "N questions in the last 7 days" (StreakCard.tsx)
    // and mock answers are not question-bank questions.
    const loop = dashboard.match(/for\s*\(const day of mockDays\)[\s\S]{0,200}/);
    assert.ok(loop);
    assert.ok(
      !/answeredLast7Days/.test(loop[0]),
      "mock days must not be added to answeredLast7Days"
    );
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
    assert.match(dashboard, /answered_days/);
  });

  test("every recorded day joins the streak set", () => {
    assert.match(
      dashboard,
      /for \(const day of a\.answered_days \?\? \[\]\) practiceDays\.add\(day\)/,
      "the append-only day list must feed the same Set the streak is counted from"
    );
  });

  test("the first/last pair is kept alongside it, not replaced", () => {
    // answered_days is backfilled only as far back as each row could prove, so
    // the two derived days stay as the floor. A Set makes the overlap free.
    assert.match(dashboard, /practiceDays\.add\(tashkentDayKey\(a\.first_answered_at \?\? a\.answered_at\)\)/);
    assert.match(dashboard, /practiceDays\.add\(tashkentDayKey\(a\.answered_at\)\)/);
  });

  test("the read still degrades if the column is not there yet", () => {
    // Same hazard as first_answered_at: the column arrives with a hand-applied
    // migration, so the code can be live before it is, and asking for a column
    // that does not exist fails the WHOLE select - a dead dashboard is far
    // worse than a heatmap that is briefly as wrong as it was yesterday.
    assert.match(dashboard, /ATTEMPT_COLUMNS_WITHOUT_FIRST_ANSWERED/);
    const fallback = dashboard.match(/const ATTEMPT_COLUMNS_WITHOUT_FIRST_ANSWERED = "([^"]*)"/);
    assert.ok(fallback);
    assert.doesNotMatch(fallback[1], /answered_days/, "the fallback list must not ask for the new column");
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
    assert.match(perfPage, /label="Accuracy in sessions"/);
    assert.doesNotMatch(perfPage, /label="Overall accuracy"/);
  });

  test('the domain breakdown no longer claims to be "all-time"', () => {
    // It is built from checkpoints alone, so calling it all-time was a claim
    // about data it does not contain.
    assert.doesNotMatch(perfPage, /All-time, by domain/);
    assert.match(perfPage, /By domain, across your sessions/);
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
    assert.match(dashboard, /past_paper_attempts/);
  });

  test("past-paper days feed the same Set, so a day is never counted twice", () => {
    // One day carrying a bank question, a mock module and a past-paper answer
    // is ONE day. The streak reads days, never a count of things done.
    assert.match(dashboard, /for\s*\(const day of paperDays\)\s*practiceDays\.add\(day\)/);
  });

  test("past-paper days do NOT inflate the question count in the 7-day strip", () => {
    // answeredLast7Days is "N questions in the last 7 days" (StreakCard.tsx),
    // and it counts question-bank questions. Past-paper questions live in
    // past_paper_questions and are not among them - the same line the mock fix
    // was careful not to cross.
    const loop = dashboard.match(/for\s*\(const day of paperDays\)[\s\S]{0,200}/);
    assert.ok(loop);
    assert.ok(
      !/answeredLast7Days/.test(loop[0]),
      "past-paper days must not be added to answeredLast7Days"
    );
  });

  test("a past-paper read that fails costs a day, never the whole home screen", () => {
    // Same rule mockPracticeDays follows: the home screen is the first thing
    // every student sees, and one struggling table must not blank it.
    const fn = dashboard.slice(dashboard.indexOf("async function pastPaperPracticeDays"));
    assert.ok(fn.length > 0, "pastPaperPracticeDays not found");
    const body = fn.slice(0, fn.indexOf("\n}"));
    assert.match(body, /return \[\]/);
  });

  test("the past-paper read is filtered by the signed-in student", () => {
    // CLAUDE.md non-negotiable #3. past_paper_attempts carries user_id
    // directly, so this is one read and one filter.
    const fn = dashboard.slice(dashboard.indexOf("async function pastPaperPracticeDays"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    assert.match(body, /\.eq\("user_id", userId\)/);
  });
});

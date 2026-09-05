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

  test("mistakeCount keys on wrong_count, not only on is_correct", () => {
    // The rule, written once in src/lib/practice-filters.ts:
    //   incorrect = answered AND (is_correct is not true OR wrong_count > 0)
    const everWrong = dashboard.match(/const\s+everWrong\s*=\s*([^;]+);/);
    assert.ok(everWrong, "expected an explicit `everWrong` predicate in the attempts loop");
    assert.match(everWrong[1], /wrong_count/);
    assert.match(everWrong[1], /is_correct/);
  });

  test("mistakeCount is incremented from that predicate", () => {
    assert.match(dashboard, /if\s*\(\s*everWrong\s*\)\s*mistakeCount\+\+/);
  });

  test("totalCorrect means right AND never wrong, so the two tiles partition", () => {
    // Deliberate: with mistakeCount on the ever-wrong rule and totalCorrect
    // still on "standing now", the home screen could print "4 of 5 correct"
    // beside "4 mistakes" for the same five questions.
    assert.match(dashboard, /else\s+if\s*\(\s*a\.is_correct\s*\)\s*totalCorrect\+\+/);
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

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE RESULTS GRID FINISHES ITS BOTTOM EDGE, AT BOTH WIDTHS.
//
// The defect this pins, measured at 375px on 2026-09-10: fifteen published
// students in a two-column ruled grid put one card alone on the last row and
// left a 171 x 71px hole beside it. A grid drawn in hairlines is read as a
// table, and a table whose bottom edge stops half way across reads as
// unfinished - which is the single most common reason a page that is
// otherwise careful looks cheap.
//
// It is pinned as ARITHMETIC rather than as a class name because that is what
// the fault actually is. The count is not a constant anybody can eyeball: the
// owner publishes a new student whenever one agrees to be listed, so the
// remainder changes under the page. Fifteen happens to be clean at three
// columns and short by one at two; sixteen is clean at two and short by TWO
// at three. Any check that only looked at today's fifteen would pass through
// the next student.
//
// WHY THE FUNCTION IS IMPORTED AND NOT GREPPED. ScoreExplorer.tsx is a client
// component, so under `--conditions=react-server` the file itself cannot be
// loaded - React's server build has no useState to bind. The helper is a pure
// function of one number with no React in it, so this file asserts on the
// source text for the parts that are markup (the three Tailwind strings must
// survive verbatim) and re-implements nothing: the arithmetic is checked by
// running the exported function through a plain transpile-free evaluation of
// its own source. See loadFillers below.

const root = process.cwd();
const source = readFileSync(
  path.join(root, "src/components/landing/ScoreExplorer.tsx"),
  "utf8"
  // core.autocrlf=true, so the working copy has CRLF line endings and every
  // regex below would need \r\n?. Normalised once, here.
).replace(/\r\n/g, "\n");

/**
 * Lifts `scoreGridFillers` out of the component source and evaluates it.
 *
 * The function is deliberately written in the file with no imports, no JSX
 * and no TypeScript beyond its annotations, so stripping the annotations is
 * enough to run it. That keeps the arithmetic under test as THE arithmetic
 * that ships, rather than a copy of it in this file that could drift.
 */
function loadFillers(): (count: number) => string[] {
  const match = source.match(
    /export function scoreGridFillers\(count: number\): string\[\] \{[\s\S]*?\n\}/
  );
  assert.ok(match, "ScoreExplorer no longer exports scoreGridFillers");
  const js = match[0]
    .replace("export function", "function")
    .replace("(count: number): string[]", "(count)")
    .replace("const fillers: string[] = []", "const fillers = []")
    .replace("(columns: number)", "(columns)");
  assert.ok(
    !/:\s*(number|string)\b/.test(js),
    "scoreGridFillers grew a type annotation this loader does not strip"
  );
  return new Function(`${js}; return scoreGridFillers;`)() as (
    count: number
  ) => string[];
}

const COLUMNS_NARROW = 2; // below sm
const COLUMNS_WIDE = 3; // sm and up

describe("the published-scores grid never leaves a half-drawn row", () => {
  const fillers = loadFillers();

  // The two class strings that hide a filler at one width have to reach the
  // stylesheet, and Tailwind only finds what it can read as text.
  test("the breakpoint classes are written out whole, not assembled", () => {
    assert.match(source, /"sm:hidden"/, "the narrow-only filler class is missing");
    assert.match(
      source,
      /"hidden sm:block"/,
      "the wide-only filler class is missing"
    );
  });

  test("a filler cell is inert - no tab stop, nothing read out", () => {
    const cell = source.match(/\{scoreGridFillers\([\s\S]*?\/>\s*\)\)\}/);
    assert.ok(cell, "the filler cells are no longer rendered from the helper");
    assert.match(cell[0], /aria-hidden/, "a filler cell is exposed to a screen reader");
    assert.ok(
      !/<button/.test(cell[0]),
      "a filler cell is focusable, so the keyboard now stops on an empty square"
    );
  });

  test("a filler is drawn with the same hairlines as a real cell", () => {
    const cell = source.match(/\{scoreGridFillers\([\s\S]*?\/>\s*\)\)\}/);
    assert.ok(cell);
    assert.match(
      cell[0],
      /border-r border-b border-divider/,
      "a filler does not continue the rule, so the hole is now an outline"
    );
  });

  // The real assertion. Every count the owner could publish, at both widths.
  for (let count = 1; count <= 40; count++) {
    test(`${count} student${count === 1 ? "" : "s"}: both rows close`, () => {
      const out = fillers(count);

      const drawnAt = (breakpoint: "narrow" | "wide") =>
        out.filter((cls) =>
          breakpoint === "narrow" ? cls !== "hidden sm:block" : cls !== "sm:hidden"
        ).length;

      const narrowTotal = count + drawnAt("narrow");
      const wideTotal = count + drawnAt("wide");

      assert.equal(
        narrowTotal % COLUMNS_NARROW,
        0,
        `at 375px, ${count} students plus ${drawnAt("narrow")} fillers is ${narrowTotal} cells in 2 columns - one is stranded`
      );
      assert.equal(
        wideTotal % COLUMNS_WIDE,
        0,
        `from sm, ${count} students plus ${drawnAt("wide")} fillers is ${wideTotal} cells in 3 columns - the last row is short`
      );
    });
  }

  test("a grid that is already square gets no fillers at all", () => {
    // 6, 12, 18... divide by both 2 and 3, so there is nothing to fill and an
    // empty cell would be a hole rather than a repair.
    for (const count of [6, 12, 18, 24, 30, 36]) {
      assert.deepEqual(
        fillers(count),
        [],
        `${count} divides by 2 and by 3, so it should need no filler`
      );
    }
  });

  test("never more fillers than a single row could need", () => {
    // Two is the ceiling: a three-column row can be short by at most two.
    // More than that and the grid would grow a whole empty row.
    for (let count = 1; count <= 40; count++) {
      assert.ok(
        fillers(count).length <= COLUMNS_WIDE - 1,
        `${count} students asked for ${fillers(count).length} fillers`
      );
    }
  });

  test("today's fifteen students need exactly one, and only on a phone", () => {
    // The measured case. 15 % 3 is 0, so the desktop grid was already square
    // and must not change; 15 % 2 is 1, so the phone was short by one.
    assert.deepEqual(fillers(15), ["sm:hidden"]);
  });

  test("the next student published breaks the OTHER width", () => {
    // Guards the reasoning above, not the code: sixteen is clean in two
    // columns and short by two in three, so a fix aimed only at the phone
    // would have shipped the same hole to the desktop a student later.
    assert.deepEqual(fillers(16), ["hidden sm:block", "hidden sm:block"]);
  });
});

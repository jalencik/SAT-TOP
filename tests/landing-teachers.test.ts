import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module from "node:module";

// The teachers section of the landing page, and the one sentence in the
// footer that contradicted it.
//
// Both faults pinned here are the same fault in different clothes: the page
// said something about the mentors that the mentor list itself did not
// support. In the footer it was a number - "built by 1500+ scorers", while
// the list two sections above publishes SAT 1550, SAT 1530, SAT 1470 and SAT
// EBRW 710+, so two of the four are not 1500+ totals and one is not a total
// at all. A visitor could disprove the footer by scrolling. In the grid it
// was a shape: three tidy cards and a fourth stranded alone. Measured on
// production at 1280px wide - three cards at y=4036, the fourth at y=4550,
// with two thirds of that second row empty.
//
// HOW THIS FILE REACHES THE COMPONENT, since every other source-level test in
// this repo deliberately does not. Under `--conditions=react-server` React
// has no createContext, so importing anything that pulls in next/image throws
// before a single assertion runs, and the house answer has been to assert
// against source TEXT instead. That answer is not good enough here: the grid
// rule is arithmetic - how many cards are left over on the last row - and
// arithmetic that is only spot-checked by grepping for class names is not
// tested at all. So this file replaces the one import that throws with a
// component that renders nothing, and then runs the real function. Nothing
// else in the module is stubbed, and node:test gives every test file its own
// process, so the swap cannot leak into another file's run.

type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const cjs = Module as unknown as { _load: Loader };
const realLoad = cjs._load;
cjs._load = function (this: unknown, request: string, ...rest: unknown[]) {
  if (request === "next/image") return { __esModule: true, default: () => null };
  return realLoad.call(this, request, ...rest);
};

const loadTeachers = () => import("@/components/landing/Teachers");

const ROOT = path.resolve(__dirname, "..");
// CRLF on disk (git autocrlf on Windows) would defeat any regex below that
// spans a line break, and would make a verbatim class-string comparison fail
// for a reason that has nothing to do with the page.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
// This codebase quotes the copy it removed while explaining why it removed
// it, so a comment recording "this used to say 1500+" must not itself trip
// the check that nothing says 1500+.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Tailwind's breakpoints cascade: an unprefixed class applies at every width,
// `sm:` overrides it from 640px, `lg:` overrides that from 1024px. So "the
// columns at lg" is the last declaration at or below lg, which is what a
// browser actually lays the cards out in.
function columnsAt(className: string): { base: number; sm: number; lg: number } {
  // Literal patterns rather than a RegExp built from a template string: a
  // template loses its backslashes, so `\d` silently becomes `d`, the pattern
  // matches nothing, and every count below reads NaN - a test that compares
  // NaN never fails and therefore never tells you anything.
  const base = Number(/(?:^| )grid-cols-(\d+)\b/.exec(className)?.[1] ?? 1);
  const sm = Number(/ sm:grid-cols-(\d+)\b/.exec(className)?.[1] ?? base);
  const lg = Number(/ lg:grid-cols-(\d+)\b/.exec(className)?.[1] ?? sm);
  return { base, sm, lg };
}

// The whole rule, in one line: a card is stranded when the last row of a
// multi-column grid holds exactly one of it.
const leavesOneAlone = (count: number, columns: number) =>
  columns > 1 && count % columns === 1;

function strandedAt(count: number, className: string): string[] {
  const cols = columnsAt(className);
  return (["base", "sm", "lg"] as const)
    .filter((bp) => leavesOneAlone(count, cols[bp]))
    .map((bp) => `${bp} (${cols[bp]} columns)`);
}

describe("no teacher is left alone on a row", () => {
  test("the four mentors the site actually publishes fill every row they start", async () => {
    // The live site_content row holds four teachers; the seed in
    // site-content.ts still holds three. Four in a three-column grid is the
    // defect that was measured on production.
    const { teacherGridClass } = await loadTeachers();
    const className = teacherGridClass(4);
    assert.deepEqual(
      strandedAt(4, className),
      [],
      `four teachers are stranded by "${className}"`,
    );
  });

  test("the three seeded mentors do too, if the database is ever unreachable", async () => {
    const { teacherGridClass } = await loadTeachers();
    const className = teacherGridClass(3);
    assert.deepEqual(strandedAt(3, className), [], `three teachers are stranded by "${className}"`);
  });

  test("and so does every teacher count an admin could plausibly publish", async () => {
    const { teacherGridClass } = await loadTeachers();
    for (let count = 1; count <= 24; count++) {
      const stranded = strandedAt(count, teacherGridClass(count));
      // 13 is the one count in this range that no arrangement can save; the
      // test below proves that is arithmetic rather than an oversight.
      if (count % 12 === 1 && count > 1) continue;
      assert.deepEqual(
        stranded,
        [],
        `${count} teachers are stranded at ${stranded.join(", ")}`,
      );
    }
  });

  test("the one count that cannot be saved is arithmetic, not an oversight", () => {
    // 13 teachers leave exactly one card over in two columns, in three, and
    // in four alike, so there is nothing to choose between and the grid keeps
    // its ordinary three-up shape. 25 and 37 are the same case; they are the
    // counts that are one more than a multiple of twelve.
    for (const columns of [2, 3, 4]) assert.equal(13 % columns, 1);
  });

  test("the phone gets one column, whatever the count", async () => {
    // CLAUDE.md: 375px first. A second column at 375px would put two portrait
    // cards in 343px of width.
    const { teacherGridClass } = await loadTeachers();
    for (let count = 1; count <= 24; count++) {
      assert.equal(columnsAt(teacherGridClass(count)).base, 1, `${count} teachers split the phone`);
    }
  });
});

describe("the grid classes are ones Tailwind can actually see", () => {
  test("every class the component can return is a whole literal in the file", async () => {
    // Tailwind scans source text for complete class names. A class assembled
    // from a template literal is invisible to it, ships with no CSS behind
    // it, and the grid silently falls back to one column - which looks like a
    // layout bug rather than a build one, so it is worth pinning.
    const { TEACHER_GRIDS, SOLO_GRID } = await loadTeachers();
    const source = read("src/components/landing/Teachers.tsx");
    const classNames = [SOLO_GRID, ...TEACHER_GRIDS.map((g) => g.className)];
    assert.ok(classNames.length >= 3, "the grid options have disappeared");
    for (const className of classNames) {
      assert.ok(
        source.includes(`"${className}"`),
        `"${className}" is not written out as a literal string in Teachers.tsx`,
      );
    }
  });

  test("no class name on this page is built by interpolation", async () => {
    const source = stripComments(read("src/components/landing/Teachers.tsx"));
    assert.doesNotMatch(source, /className=\{`/);
    assert.doesNotMatch(source, /grid-cols-\$\{/);
  });

  test("each option's declared columns are the columns its classes produce", async () => {
    // The table states the column counts so the selection rule can do
    // arithmetic on them; the class string is what the browser obeys. If the
    // two ever disagree, every count above is checked against a number no
    // visitor sees.
    const { TEACHER_GRIDS } = await loadTeachers();
    for (const option of TEACHER_GRIDS) {
      const cols = columnsAt(option.className);
      assert.equal(cols.sm, option.sm, `"${option.className}" declares sm: ${option.sm}`);
      assert.equal(cols.lg, option.lg, `"${option.className}" declares lg: ${option.lg}`);
    }
  });
});

describe("a teacher card stays usable on a phone", () => {
  const source = stripComments(read("src/components/landing/Teachers.tsx"));

  test("Book a lesson keeps its 44px touch target", () => {
    // CLAUDE.md: every interactive element is at least 44x44 CSS pixels.
    // min-h-11 is 2.75rem and min-h-12 is 3rem, and the link is a full-width
    // block, so the width half is satisfied by the card.
    //
    // The destination changed in September 2026 - the button used to open
    // Telegram with a pre-written message (buildTelegramLink) and now goes to
    // /book-a-lesson carrying this teacher's slug. The rule this test is
    // about did not change, so only the anchor it looks for did. Where that
    // link now points, and that it still carries the teacher, is pinned in
    // tests/lesson-signup.test.ts.
    const link = /<a\b[\s\S]*?bookALessonHref[\s\S]*?<\/a>/.exec(source);
    assert.ok(link, "the booking link has gone from the card");
    assert.match(link[0], /min-h-1[1-9]\b/);
  });

  test("the text never lies over a face", () => {
    // It used to be one plate laid over the photograph from the bottom up, so a
    // longer text climbed to the chin: with a four-line text it covered the
    // mouth of the first teacher on a phone. Now the photograph keeps a height
    // of its own and the text overlaps its foot by a fixed amount.
    assert.match(source, /relative aspect-5\/6/, "the photograph no longer has a height of its own");
    const plate = source.match(/className="relative -mt-(\d+) [^"]*bg-surface\/85/);
    assert.ok(plate, "the text no longer overlaps the photograph by a fixed amount");
    // On a 375px phone the photograph is 402px high; 80px is its lowest fifth.
    assert.ok(Number(plate[1]) * 4 <= 80, `the text covers ${Number(plate[1]) * 4}px of the photograph`);
    assert.doesNotMatch(source, /absolute inset-x-0 bottom-0/, "the text is laid over the photograph again");
  });
});

describe("the footer claims no score the teachers list has not proved", () => {
  const footer = () => stripComments(read("src/components/landing/Footer.tsx"));

  test("no SAT-shaped number is typed into the footer at all", () => {
    // The same guard tests/truth.test.ts puts on the hero and the features
    // grid, now covering the third place on this page that printed a mentor
    // score. It shipped "built by 1500+ scorers" long after the hero's copy
    // of that sentence was removed, because no test looked here.
    assert.doesNotMatch(footer(), /\b1[0-6]\d0\+?\b/);
  });

  test("it still says what SAT TOP is", () => {
    // Deleting the sentence rather than replacing it would leave the wordmark
    // sitting on its own above three link columns.
    const strapline = /<p className="mt-4[^"]*">\s*([^<]+)</.exec(footer());
    assert.ok(strapline, "the footer's strapline has gone entirely");
    assert.ok(
      strapline[1].trim().length > 20,
      `the strapline is down to "${strapline[1].trim()}"`,
    );
  });

  test("and says it in the same words the hero uses when it has no number", () => {
    // The hero prints a real number when it can read one out of the teachers
    // row, and drops to this wording when it cannot. The footer has no such
    // read, so it always says the fallback - one claim, phrased one way, in
    // both places a visitor meets it.
    // Whitespace collapsed first: JSX wraps a sentence across source lines and
    // the browser prints it as one, so the words a visitor reads are the words
    // to compare - not the way Prettier happened to break the line.
    const collapse = (src: string) => src.replace(/\s+/g, " ");
    const fallback = /sat this exam themselves/;
    assert.match(collapse(stripComments(read("src/components/landing/Hero.tsx"))), fallback);
    assert.match(collapse(footer()), fallback);
  });
});

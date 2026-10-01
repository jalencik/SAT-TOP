import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THREE SMALL THINGS A PHONE GOT WRONG, EACH PINNED AS THE RULE IT BROKE.
//
//   1. The Mistakes "Sort by:" bar is a column on a phone, and a fully round
//      corner on a 150px-tall column cut through its own label and controls.
//   2. Home spent three yellows for a student in the 65-85% band.
//   3. The two text fields inside the practice screen were 14px, which makes
//      iPhone Safari zoom in on focus - on the one surface where pinch-zoom is
//      withdrawn, so the student could not zoom back out.
//
// Source-text assertions, the house pattern (tests/a11y.test.ts,
// tests/responsiveness.test.ts): these are client components and a page, and
// cannot be imported under `node --conditions=react-server`. Where the rule is
// arithmetic, the numbers are read out of the source and the arithmetic is
// done here, so the test checks the geometry rather than a spelling.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Tailwind v4 spacing is 0.25rem a step, and the root font size is the
// browser's 16px (globals.css never sets one).
const spacing = (cls: string, prefix: string): number | null => {
  const m = new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`).exec(cls);
  return m ? Number(m[1]) * 4 : null;
};

// ---------------------------------------------------------------------------
// 1 - the Mistakes sort bar keeps its round corners AND its contents
// ---------------------------------------------------------------------------

describe("the Mistakes sort bar is rounded without cutting through what it holds", () => {
  const SORTED = "src/components/practice/SortedQuestionList.tsx";
  const src = stripComments(read(SORTED));

  // The bar's own className: a template literal whose ternary picks the pill
  // classes for Mistakes and the 2px radius for Saved.
  const bar = /className=\{`(flex flex-col[^`$]*)\$\{\s*pill \? "([^"]*)" : "([^"]*)"\s*\}`\}/.exec(src);

  test("the bar and its pill switch can still be found", () => {
    assert.ok(bar, `${SORTED}: the sort bar's className is no longer \`... \${pill ? "..." : "..."}\``);
  });

  const base = (bar?.[1] ?? "").trim().split(/\s+/);
  const pill = (bar?.[2] ?? "").trim().split(/\s+/);
  const saved = (bar?.[3] ?? "").trim().split(/\s+/);

  // The arithmetic of a rounded box: a point inset `x` across and `y` down
  // from a corner sits inside the curve when it is past the corner's circle
  // on either axis, or within the circle itself. The inner edge of a 1px
  // border is a circle of radius r - 1 about the same centre, and the content
  // must stay inside THAT, or the border is drawn across it.
  const insideCurve = (r: number, x: number, y: number) => {
    if (x >= r || y >= r) return true;
    return Math.hypot(r - x, r - y) <= r - 1;
  };

  // Measured from the source, not assumed: p-3 all round on a phone, and the
  // sm:px-* the pill adds when it becomes a row.
  const pad = base.map((c) => spacing(c, "p")).find((n) => n !== null) ?? NaN;
  const smPadX = pill.map((c) => spacing(c.replace(/^sm:/, ""), "px")).find((n, i) => n !== null && pill[i].startsWith("sm:")) ?? pad;
  const BORDER = 1;
  const CONTROL = 44; // min-h-11 on each native select
  const LABEL_LINE = 20; // text-sm "Sort by:"
  const GAP = 8; // gap-2

  test("on a phone the bar is a column, which is what makes it tall", () => {
    assert.ok(base.includes("flex-col"), "the bar is no longer a column below sm - re-measure this test");
    assert.ok(base.includes("sm:flex-row"), "the bar no longer becomes a row from sm - re-measure this test");
    assert.ok(!Number.isNaN(pad), "the bar's padding is not a p-* class any more");
  });

  test("the owner's rounded bar is still rounded on a phone, where he looks", () => {
    // He asked for this bar to be fully rounded (mistakes/page.tsx). Taking
    // the rounding away below 640px would reverse that on the screen this
    // audience actually uses.
    const phoneRadius = pill.find((c) => /^rounded-/.test(c));
    assert.ok(phoneRadius, "the pill has no phone radius at all");
    assert.notEqual(phoneRadius, "rounded-[2px]", "the pill is a plain 2px box on phones - the owner asked for round");
    assert.ok(pill.includes("sm:rounded-full"), "from sm up, where it is one row, it is a true pill");
  });

  test("on a phone, the label and both selects sit inside the curve", () => {
    const phoneRadius = pill.find((c) => /^rounded-/.test(c)) ?? "";
    const height = 2 * BORDER + 2 * pad + LABEL_LINE + GAP + CONTROL + GAP + CONTROL;
    const width = 343; // 375 minus the 16px gutter each side
    // rounded-full clamps to half the short side; a bracketed radius is what
    // it says, also clamped.
    const m = /^rounded-\[(\d+)px\]$/.exec(phoneRadius);
    const r =
      phoneRadius === "rounded-full"
        ? Math.min(width, height) / 2
        : m
          ? Math.min(Number(m[1]), Math.min(width, height) / 2)
          : NaN;
    assert.ok(!Number.isNaN(r), `cannot read a radius out of "${phoneRadius}"`);
    // The content box's corner is the worst point: the label's first glyph
    // at the top, the second select's corners at the bottom (both span the
    // full width of a column).
    const inset = BORDER + pad;
    assert.ok(
      insideCurve(r, inset, inset),
      `a ${r}px corner on a ${height}px-tall bar cuts ${inset}px-inset content - the curve crosses the label and the Skill select`,
    );
  });

  test("from sm up, the one-row pill still clears its content too", () => {
    const height = 2 * BORDER + 2 * pad + CONTROL; // one row, the selects are the tallest thing in it
    const r = height / 2;
    assert.ok(
      insideCurve(r, BORDER + smPadX, BORDER + pad),
      `the ${height}px pill needs more horizontal padding than ${smPadX}px`,
    );
  });

  test("Saved keeps the 2px radius every other control uses", () => {
    assert.deepEqual(saved, ["rounded-[2px]"]);
  });
});

// ---------------------------------------------------------------------------
// 2 - Home spends at most two yellows
// ---------------------------------------------------------------------------

describe("Home never shows more than two yellows (CLAUDE.md design tokens)", () => {
  const HOME = "src/app/app/page.tsx";
  const PRACTICE = "src/lib/practice.ts";
  const home = stripComments(read(HOME));
  const lib = stripComments(read(PRACTICE));

  test("the worst case - a student in the yellow accuracy band with saved questions - is two", () => {
    // Every literal yellow class on the page can be on screen at once: the
    // stat tiles stack in one column at 375px.
    const literal = [...home.matchAll(/\b(?:text|bg|border|fill|stroke|ring|outline|decoration)-yellow\b/g)].length;
    // percentColor is the Accuracy tile's colour, and it returns yellow for
    // the 65-85% band. Read out of the library rather than assumed, so if the
    // bands ever stop using yellow this stops counting it.
    const percentBody = lib.slice(lib.indexOf("export function percentColor("));
    const scaleCanBeYellow =
      /percentColor\(/.test(home) && /"text-yellow"/.test(percentBody.slice(0, percentBody.indexOf("\n}")));
    const worst = literal + (scaleCanBeYellow ? 1 : 0);
    assert.ok(
      worst <= 2,
      `Home can show ${worst} yellows (${literal} literal + ${scaleCanBeYellow ? 1 : 0} from percentColor)`,
    );
  });

  test("the Saved tile's icon is neutral like the Accuracy tile's, the count carries the colour", () => {
    // One tile spending two yellows (number AND icon) is what tipped Home
    // over. The count stays yellow; the icon reads as a label, so it takes
    // the same quiet ink as the Accuracy tile's target.
    assert.match(home, /<SavedIcon className="h-4 w-4 text-text-3" \/>/);
    assert.match(home, /<TargetIcon className="h-4 w-4 text-text-3" \/>/);
  });
});

// ---------------------------------------------------------------------------
// 3 - no iPhone zoom-on-focus inside the practice screen
// ---------------------------------------------------------------------------

describe("text fields on the practice screen are 16px, so iOS does not zoom on focus", () => {
  // iOS Safari zooms the whole page when a field under 16px takes focus.
  // maximum-scale=1 used to suppress that, but it also blocked zoom for
  // low-vision students and was removed (src/app/app/layout.tsx). Both of
  // these fields render inside .exam-surface, where touch-action withdraws
  // pinch - so the zoom could not be pinched back out. A 16px field is the
  // fix that costs nobody anything.
  //
  // Every size class counts, breakpoint-prefixed ones too: an iPad is iOS
  // Safari at sm and md widths.
  const SIZE: Record<string, number> = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20 };
  const sizeOf = (cls: string): number | null => {
    const bare = cls.replace(/^[a-z0-9-]+:/, "");
    const named = /^text-(xs|sm|base|lg|xl)$/.exec(bare);
    if (named) return SIZE[named[1]];
    const px = /^text-\[(\d+(?:\.\d+)?)px\]$/.exec(bare);
    return px ? Number(px[1]) : null;
  };

  for (const file of ["src/components/practice/NotesPanel.tsx", "src/components/practice/AiExplainPanel.tsx"]) {
    const src = stripComments(read(file));
    const fields = [
      ...src.matchAll(/<(textarea|input)\b[\s\S]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/g),
    ].map((m) => ({ tag: m[1], classes: (m[2] ?? m[3]).trim().split(/\s+/) }));

    test(`${file} has a text field to check`, () => {
      assert.ok(fields.length > 0, "no <textarea> or <input> found - the parser or the file changed");
    });

    test(`${file}: every text field is at least 16px at every width`, () => {
      for (const { tag, classes } of fields) {
        const sizes = classes.map(sizeOf).filter((n): n is number => n !== null);
        assert.ok(sizes.length > 0, `a <${tag}> sets no font size, so it inherits whatever is around it`);
        for (const s of sizes) {
          assert.ok(s >= 16, `a <${tag}> is ${s}px somewhere - iOS zooms the page when it takes focus`);
        }
      }
    });
  }

  test("the owner's autosave line is untouched", () => {
    const notes = stripComments(read("src/components/practice/NotesPanel.tsx"));
    assert.match(notes, />Notes are saved automatically\.</);
  });
});

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// TWO WAYS THE QUESTION SCREEN GAVE ITS VERTICAL BUDGET AWAY ON A PHONE.
//
// ---------------------------------------------------------------------------
// 1. TIMED PRACTICE SHREDDED THE QUESTION'S OWN METADATA.
//
// The panel above the stem holds two things: the question's credentials
// (Math/English chip, Easy/Medium/Hard chip, "Topic <domain> > <skill>",
// Question ID) and, in a timed run, the countdown. They were laid out as
//
//     <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
//       <div className="min-w-0 flex-1">          <- credentials
//       <LiveTimingChip ... />                    <- countdown, shrink-0
//
// with a comment above it saying "two columns that collapse to two rows on a
// phone". They never collapsed. `flex-1` is `flex: 1 1 0%`, so the credentials
// column's flex BASE size is 0, and its outer hypothetical main size - the
// number flexbox uses to decide where a flex line breaks - is 0 too, because
// `min-w-0` removes the automatic min-content floor that would otherwise raise
// it. A zero-wide item can never push a sibling onto a second line, so
// flex-wrap had nothing to act on and the countdown stayed on line 1 for ever.
//
// The credentials then get whatever the clock leaves. Every width below is
// arithmetic off the classes, not an estimate:
//
//   row inner width = viewport
//                   - 48  QuestionBody's answer pane, px-6, no md: variant
//                   - 32  this panel, px-4
//                   -  2  this panel's 1px border, both sides
//
//     375px phone -> 293px row -> 293 - 16 (gap-x-4) - ~211 (clock) =  ~66px
//     320px phone -> 238px row -> 238 - 16          - ~211        =  ~11px
//
// The launch audit measured the same box in a browser against production CSS
// and got 62.8px at 375 and 11.3px at 320 (the clock measured 210.7px there).
// Into ~62px go a "Medium" chip that is `whitespace-nowrap` and ~76px wide,
// and a topic label whose worst real value in the bank is 105 characters -
// which `break-words` then shatters mid-word, 12 lines at 375px and 68 lines
// at 320px, for a panel 385px and 1473px tall respectively. Nothing of the
// question is on screen until the student scrolls past it.
//
// Timing is one tap on the filter screen, so this is the very next screen a
// student who picks Easy/Normal/Hard sees.
//
// THE FIX IS A REAL FLEX BASIS, NOT A BREAKPOINT. `sm:` would be wrong: at
// md+ the Reading & Writing screen splits into two panes and the answer pane's
// panel is ~302px wide there too, so a viewport-keyed rule would re-create the
// bug on a laptop. A basis makes the break depend on the width actually
// available, which is the thing that varies.
//
// ---------------------------------------------------------------------------
// 2. EVERY ANSWER CHOICE CARRIED 13.5px OF MARGIN NOBODY ASKED FOR.
//
// `.prose-question p { margin-bottom: 0.75em }` gives paragraphs inside
// question HTML their separation, and it has to. But it also fired on the LAST
// paragraph of every block, where there is no next paragraph to separate from.
// At the 18px `.prose-question` sets, 0.75em = 13.5px.
//
// 9,828 of the bank's 9,916 answer choices are `<p>`-wrapped (9,767 are a
// single `<p>` around the whole option), and the choice text is a flex item of
// the option button, so that margin is included in the row's height rather
// than collapsing out of it. Four choices = 54px, plus 13.5px under the stem:
// 67.5px of a 667px phone, on every question in the product.
//
// The stylesheet already patches this exact mechanism one rule lower down -
// `.prose-question li > p { margin-bottom: 0 }`, added because "every bullet
// gained a blank line under it and a six-note list grew a whole screen taller
// on a phone". Same bug, one level up.
//
// ---------------------------------------------------------------------------
// Source-text and CSS-rule checks, for the reason tests/a11y.test.ts and
// tests/question-image-perf.test.ts give: under the --conditions=react-server
// this runner imposes, a module that calls useState cannot be imported, so
// QuestionScreen is read rather than run.

const ROOT = path.resolve(__dirname, "..");

// NORMALISED. This repo is core.autocrlf=true, so whether a file is on disk
// with \n or \r\n depends on when git last materialised it, not on the file's
// history. tests/question-image-perf.test.ts went red once for exactly that
// reason with the stylesheet byte-identical in git's eyes.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const questionScreen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
const questionChips = stripComments(read("src/components/practice/QuestionChips.tsx"));

// The className literals immediately before `anchor`, nearest last. Comments
// are already gone, so a failure here means the markup moved rather than that
// the parser was outsmarted.
function classNamesBefore(src: string, anchor: string, count: number): string[] {
  const at = src.indexOf(anchor);
  assert.notEqual(at, -1, `QuestionScreen.tsx no longer contains ${anchor}`);
  const found = [...src.slice(0, at).matchAll(/className="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(found.length >= count, `fewer than ${count} className literals before ${anchor}`);
  return found.slice(-count);
}

const [metaRow, metaColumn] = classNamesBefore(questionScreen, "<QuestionChips", 2);

// ---------------------------------------------------------------------------
// Widths, all derived from the classes above rather than measured by eye.

const PANE_PX = 48; // QuestionBody's answer pane: px-6, no responsive variant
const PANEL_PX = 32; // the metadata panel: px-4
const PANEL_BORDER = 2; // border border-divider, 1px each side
const GAP_X = 16; // gap-x-4 on the metadata row
const SPACING = 4; // Tailwind v4 default --spacing: 0.25rem; globals.css does not override it

// The countdown chip is `shrink-0` with a `whitespace-nowrap` second line
// ("Normal mode - 1:40 for this one"), so it takes its content width whatever
// happens. The audit measured 210.7px at 375px; 200 is a deliberate
// under-estimate so nothing here rests on the exact glyph metrics.
const TIMER_MIN_W = 200;

// "Math" + gap-1.5 + "Medium", both `whitespace-nowrap`, both unshrinkable.
// This is the floor under which the credentials row cannot render as a row.
const CHIPS_MIN_W = 146;

const rowInner = (viewport: number) => viewport - PANE_PX - PANEL_PX - PANEL_BORDER;

// `basis-64` -> calc(var(--spacing) * 64) = 16rem = 256px. Arbitrary values
// (`basis-[17rem]`) are read too, so the rule below cannot be dodged by one.
function basisPx(className: string): number | null {
  const arbitrary = className.match(/(?:^|\s)basis-\[([^\]]+)\]/);
  if (arbitrary) {
    const rem = arbitrary[1].match(/^([\d.]+)rem$/);
    if (rem) return Number(rem[1]) * 16;
    const px = arbitrary[1].match(/^([\d.]+)px$/);
    if (px) return Number(px[1]);
    return null;
  }
  const scale = className.match(/(?:^|\s)basis-(\d+(?:\.\d+)?)(?:\s|$)/);
  return scale ? Number(scale[1]) * SPACING : null;
}

describe("timed practice: the metadata row can actually wrap", () => {
  test("the row is still allowed to wrap at all", () => {
    assert.match(metaRow, /\bflex-wrap\b/, "the metadata row must stay a wrapping flex row");
    assert.match(metaRow, /\bgap-y-3\b/, "wrapped rows need their vertical gap back");
  });

  test("the credentials column declares a real flex basis", () => {
    // `flex-1` is `flex: 1 1 0%`. With a 0 basis the column's outer
    // hypothetical main size is 0 and flex-wrap can never break the line -
    // which is the whole defect. A grow value is still wanted so the column
    // fills the row once it IS on its own line.
    assert.doesNotMatch(
      metaColumn,
      /\bflex-1\b/,
      "flex-1 sets flex-basis:0%, so the row can never wrap and the credentials collapse beside the clock"
    );
    assert.match(metaColumn, /\bgrow\b/, "the column must still fill the row it lands on");
    assert.notEqual(
      basisPx(metaColumn),
      null,
      "the column needs a real flex-basis (e.g. basis-64) for flexbox to see it"
    );
  });

  test("that basis breaks the line at 375px and at 320px", () => {
    const basis = basisPx(metaColumn);
    assert.notEqual(basis, null);
    for (const viewport of [375, 320]) {
      const needed = basis! + GAP_X + TIMER_MIN_W;
      assert.ok(
        needed > rowInner(viewport),
        `at ${viewport}px the row is ${rowInner(viewport)}px and the two columns want ${needed}px - ` +
          `they still fit side by side, so the clock stays on line 1 and the credentials get squeezed`
      );
    }
  });

  test("once wrapped, the credentials get the whole row instead of a sliver", () => {
    const basis = basisPx(metaColumn);
    assert.notEqual(basis, null, "no flex basis, so nothing wraps and there is no full row to get");
    for (const viewport of [375, 320]) {
      const before = rowInner(viewport) - GAP_X - 211; // 211px = the audit's measured clock
      const after = Math.min(rowInner(viewport), Math.max(basis!, rowInner(viewport)));
      assert.ok(
        before < CHIPS_MIN_W,
        `${viewport}px: the pre-fix column was ${before}px, which is meant to be under the ${CHIPS_MIN_W}px ` +
          `the two unshrinkable chips need - if this stops being true the arithmetic above has drifted`
      );
      assert.ok(
        after >= CHIPS_MIN_W,
        `${viewport}px: the column is ${after}px after wrapping and the Math + Medium chips need ${CHIPS_MIN_W}px`
      );
      assert.equal(
        after,
        rowInner(viewport),
        `${viewport}px: a wrapped column should occupy the full ${rowInner(viewport)}px row`
      );
    }
  });

  test("the fix is width-driven, not viewport-driven", () => {
    // At md+ the Reading & Writing screen splits and this panel is ~302px wide
    // inside the answer pane. A `sm:` or `md:` variant here would put the bug
    // straight back on a laptop.
    assert.doesNotMatch(
      metaRow,
      /\b(sm|md|lg):/,
      "the row must break on available width, not on viewport - the split pane is narrow at md too"
    );
    assert.doesNotMatch(metaColumn, /\b(sm|md|lg):/, "same for the credentials column");
  });

  test("the arithmetic's assumptions about the clock still hold", () => {
    // Read-only guards on QuestionChips, which this file does not own: if the
    // chip ever became shrinkable or its subtitle wrappable, the widths above
    // would stop describing the screen.
    const timing = questionChips.slice(questionChips.indexOf("export function TimingChip"));
    assert.match(timing, /shrink-0/, "the countdown is assumed to take its content width");
    assert.match(timing, /whitespace-nowrap/, "the countdown's subtitle is assumed not to wrap");
  });
});

describe("question prose does not pay for a margin after its last paragraph", () => {
  const RESET = ".prose-question > *:last-child";

  // Specificity as (ids, classes+attributes+pseudo-classes, types) - the only
  // thing that decides which of two rules on the same element wins.
  function specificity(selector: string): [number, number, number] {
    const inner = selector.replace(/:not\(([^)]*)\)/g, "$1");
    const ids = inner.match(/#[\w-]+/g)?.length ?? 0;
    const classes =
      (inner.match(/\.[\w-]+/g)?.length ?? 0) +
      (inner.match(/\[[^\]]*\]/g)?.length ?? 0) +
      (inner.match(/:(?!not\b)[\w-]+/g)?.length ?? 0);
    const types = inner.match(/(^|[\s>+~])[a-z][\w-]*/gi)?.length ?? 0;
    return [ids, classes, types];
  }
  const beats = (a: [number, number, number], b: [number, number, number]) =>
    a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];

  function declarations(selector: string): string {
    const at = css.indexOf(selector);
    assert.notEqual(at, -1, `globals.css has no rule whose selector list contains "${selector}"`);
    const open = css.indexOf("{", at);
    const close = css.indexOf("}", open);
    assert.ok(open !== -1 && close !== -1, `unterminated rule for "${selector}"`);
    return css.slice(open + 1, close);
  }

  test("the last block in a .prose-question block has no bottom margin", () => {
    assert.match(declarations(RESET), /margin-bottom:\s*0/);
  });

  test("it outranks every rule that would otherwise put one there", () => {
    // Direct children of a .prose-question block can be p, ul, ol, figure,
    // table or block math. Each of the first five carries a bottom margin from
    // a rule in this file; the reset has to beat all of them on the SAME
    // element, and it cannot rely on source order to do it.
    for (const loser of [
      ".prose-question p",
      ".prose-question ul,\n.prose-question ol",
      ".prose-question figure",
      ".prose-question table",
    ]) {
      assert.ok(
        beats(specificity(RESET), specificity(loser.split("\n")[0])),
        `${RESET} no longer outranks ${loser.split("\n")[0]}`
      );
    }
  });

  test("it changes the margin and nothing else about the box", () => {
    // A trailing <table> is centred by `margin: 1rem auto`. Writing the
    // shorthand here, or anything about display/width, would drag it back to
    // the left edge or resize it - a layout change hiding inside a spacing fix.
    const reset = declarations(RESET);
    assert.doesNotMatch(reset, /(^|;)\s*margin\s*:/, "must not use the margin shorthand");
    assert.doesNotMatch(reset, /(^|;)\s*(padding|border|display|width|height|float)\s*:/);
  });

  test("paragraph-to-paragraph separation is untouched", () => {
    // The reset is `:last-child` only. A two-paragraph stem still gets its
    // 13.5px between the paragraphs; only the dead one at the bottom goes.
    assert.match(declarations(".prose-question p"), /margin-bottom:\s*0\.75em/);
  });

  test("the list carve-out is still needed and still there", () => {
    // `> *:last-child` reaches direct children only, so a <p> nested inside an
    // <li> is not covered by it. That rule stays load-bearing.
    assert.match(declarations(".prose-question li > p"), /margin-bottom:\s*0/);
  });

  test("what the reset gives back, in pixels", () => {
    // Pure arithmetic, restated so a future change to the font size or the
    // paragraph margin has to come past this number.
    const fontPx = Number(declarations(".prose-question {").match(/font-size:\s*(\d+)px/)![1]);
    const em = Number(declarations(".prose-question p").match(/margin-bottom:\s*([\d.]+)em/)![1]);
    const perParagraph = fontPx * em;
    assert.equal(perParagraph, 13.5);
    // Four answer choices plus the stem, on a 667px phone.
    assert.equal(perParagraph * 5, 67.5);
  });
});

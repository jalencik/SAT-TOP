import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// WHERE THE QUESTION SCREEN GAVE ITS HEIGHT AWAY ON A PHONE.
//
// 1. LABELS OVER THE QUESTION. The topic, the difficulty and the question's ID
// used to stand over it. In a timed set at 320px they were 1473px tall, so none
// of the question was on screen until the student scrolled past them. They
// went under the answer for a while; since Jan 2 (the owner, after looking at
// oneprep.com) they are back over the question as ONE small line, a few rows
// tall on a 390px phone, not the tall stack of boxes they were.
//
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
// Source-text and CSS-rule checks, for the reason tests/a11y.test.ts and
// tests/question-image-perf.test.ts give: under the --conditions=react-server
// this runner imposes, a module that calls useState cannot be imported, so
// QuestionScreen is read rather than run.

const ROOT = path.resolve(__dirname, "..");

// NORMALISED. This repo is core.autocrlf=true, so whether a file is on disk
// with \n or \r\n depends on when git last materialized it, not on the file's
// history. tests/question-image-perf.test.ts went red once for exactly that
// reason with the stylesheet byte-identical in git's eyes.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const questionScreen = stripComments(read("src/components/practice/QuestionScreen.tsx"));

describe("the question's details are one quiet line over it", () => {
  // Jan 2, the owner: the card under a checked answer "should have been
  // somewhere else", like oneprep.com, which puts a small difficulty pill and
  // the skill in one line right over the question. It was the other way round
  // before (after the answer); this pins the owner's newer word.
  test("the details line is in beforeStem, over the question, and opens on the right answer", () => {
    const open = questionScreen.indexOf("<QuestionBody");
    const body = questionScreen.slice(open, questionScreen.indexOf("</QuestionBody>", open));
    const before = body.indexOf("beforeStem={");
    assert.notEqual(before, -1, "QuestionBody has no beforeStem");
    const line = body.indexOf("<QuestionMetaLine");
    assert.ok(line > before, "the details line is not in beforeStem");
    const tagEnds = body.search(/\n +>\n/);
    assert.ok(line < tagEnds, "the details line is under the answer, not over the question");
    assert.equal((questionScreen.match(/<QuestionMetaLine\b/g) ?? []).length, 1);
    // It opens only once the right answer is found, so it never steers them.
    assert.match(body.slice(line), /shown=\{answeredCorrectly\}/);
    // The old card under the answer is gone, not kept beside the new line.
    assert.equal((questionScreen.match(/<QuestionChips\b/g) ?? []).length, 0);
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

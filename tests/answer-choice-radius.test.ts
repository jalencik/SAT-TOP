import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE CORNERS OF AN ANSWER CHOICE.
//
// The owner looked at the answers and said they were too "sharply
// rectangular". He wanted them rounded, so they look "more professional". The
// corner is one token, --radius-choice in globals.css: 14px, and 8px on the
// page of a book. Practice, the mock exam, its review and Past Papers draw
// their answers with the same component, so they all have it.
//
// HOW ROUND A CORNER MAY BE. A corner of radius r takes the box away outside a
// quarter circle drawn r px in from each edge. Something that stands d px in
// from both edges is still wholly on the box while sqrt(2) * (r - d) <= r, so
// while r <= 3.414 * d. The Enlarge chip stands 8px in, which makes the limit
// 27.3px. The numbers below are read from the markup on every run.
//
// A pill is not possible either. The shortest row is 62px, so a pill would be
// a 31px corner, past that limit, and the chip would hang off the box.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

// Source-text checks with the comments taken out, for the reason
// tests/a11y.test.ts gives: this runner cannot import a module that holds hooks.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const SRC = stripComments(read("src/components/practice/AnswerChoice.tsx"));
const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");

// The opening tag of the first <name> that contains `marker`. Cut at the ">"
// that ends a line or follows a quote, never at the one in an arrow function.
function tagWith(name: string, marker: string): string {
  for (const found of SRC.matchAll(new RegExp(`<${name}\\b`, "g"))) {
    const rest = SRC.slice(found.index);
    const tag = rest.slice(0, rest.search(/[^=]>/) + 2);
    if (tag.includes(marker)) return tag;
  }
  assert.fail(`AnswerChoice.tsx has no <${name}> with ${marker}`);
}

const box = tagWith("button", "data-choice={look}");
const letter = tagWith("span", "data-choice-letter");
const enlarge = tagWith("button", "data-figure-zoom-open");

// Tailwind's spacing scale: 1 is 4px. An arbitrary value in rem is read too.
function px(classes: string, utility: string): number {
  const found = classes.match(new RegExp(`(?:^|[\\s"\`])${utility}-(?:\\[([\\d.]+)rem\\]|([\\d.]+))(?=[\\s"\`])`));
  assert.ok(found, `no ${utility}-* in: ${classes}`);
  return found[1] ? Number(found[1]) * 16 : Number(found[2]) * 4;
}

const BORDER = 1;
const PAD_X = px(box, "px") + BORDER;
const PAD_Y = px(box, "py") + BORDER;
// One line of words is lower than the letter, so the letter sets the height.
const SHORTEST_ROW = px(letter, "h") + 2 * PAD_Y;

// Every place that says how round a choice is, by the selector it is said under.
const declared = [...css.matchAll(/--radius-choice:\s*([^;]+);/g)].map((found) => {
  const before = css.slice(0, found.index);
  const open = before.lastIndexOf("{");
  return {
    where: before.slice(before.lastIndexOf("}", open) + 1, open).trim(),
    value: found[1].trim(),
  };
});
const RADII = declared.map(({ value }) => {
  assert.match(value, /^\d+px$/, `--radius-choice is ${value}, and its size has to be a plain number of px`);
  return parseInt(value, 10);
});

describe("the corner of an answer choice is one token", () => {
  test("it is set once for the site and once for the page of a book", () => {
    assert.equal(declared.length, 2, `it is set under: ${declared.map((d) => d.where).join(" | ")}`);
    assert.match(declared[0].where, /@theme$/);
    assert.equal(declared[0].value, "14px");
    assert.match(declared[1].where, /^\[data-paper="book"\],/);
    assert.equal(declared[1].value, "8px");
  });

  test("the box takes that token and nothing else", () => {
    assert.deepEqual(box.match(/\brounded(?:-[\w[\].]+)?/g), ["rounded-choice"]);
    // A class put together while the page runs is one Tailwind never makes.
    assert.doesNotMatch(SRC, /rounded-[^\s"`]*\$\{/);
  });

  test("no state gives the box a corner of its own", () => {
    const states = SRC.slice(SRC.indexOf("const BOX"), SRC.indexOf("const LETTER"));
    assert.match(states, /picked:/);
    assert.doesNotMatch(states, /rounded/);
    // globals.css knows the states by data-choice, for the page of a book.
    const rules = [...css.matchAll(/([^{}]*\[data-choice="[^{}]*)\{([^{}]*)\}/g)];
    assert.ok(rules.length > 0);
    for (const [, selector, body] of rules) {
      assert.doesNotMatch(body, /border-radius/, `${selector.trim()} has a corner of its own`);
    }
  });

  test("the color and the corner are on the same element", () => {
    // With the color on the wrapper and the corner on the button, four small
    // tabs of color would stick out past the curve.
    const wrapper = tagWith("div", "data-choice-figure");
    assert.doesNotMatch(wrapper, /\bbg-/);
    assert.match(box, /\$\{BOX\[look\]\}/);
    const states = SRC.slice(SRC.indexOf("const BOX"), SRC.indexOf("const LETTER"));
    assert.equal((states.match(/\bbg-/g) ?? []).length, 4, "each of the four looks fills the box itself");
  });
});

describe("nothing in a choice is cut by its corner", () => {
  const maxRadiusFor = (inset: number) => inset / (1 - 1 / Math.SQRT2);

  // The chip is drawn in the middle of its 44px target, at the wrapper's corner.
  assert.match(enlarge, /\babsolute top-0 right-0\b/);
  assert.match(enlarge, /\bitems-center justify-center\b/);
  const chip = tagWith("span", "rounded-chip");
  const CHIP_INSET = (px(enlarge, "h") - px(chip, "h")) / 2;

  test("the Enlarge chip and the letter stand clear of it", () => {
    assert.equal(px(enlarge, "w"), px(enlarge, "h"));
    assert.equal(px(chip, "w"), px(chip, "h"));
    const ceiling = maxRadiusFor(Math.min(CHIP_INSET, PAD_X, PAD_Y));
    for (const radius of RADII) {
      assert.ok(radius <= ceiling, `a ${radius}px corner is over the ${ceiling.toFixed(1)}px limit`);
    }
  });

  test("a pill would be over that limit even on the shortest row", () => {
    assert.ok(SHORTEST_ROW / 2 > maxRadiusFor(CHIP_INSET));
  });

  test("the shortest row still reads as a box and not as a pill", () => {
    // A corner of r leaves h - 2r of straight edge on a row of height h. At
    // least half of the row has to stay straight.
    for (const radius of RADII) {
      const straight = SHORTEST_ROW - 2 * radius;
      assert.ok(straight >= SHORTEST_ROW / 2, `${radius}px leaves ${straight}px of a ${SHORTEST_ROW}px row straight`);
    }
  });

  test("the shortest row is a full touch target", () => {
    assert.ok(SHORTEST_ROW >= 44, `the shortest row is ${SHORTEST_ROW}px`);
  });
});

describe("what is round in a choice is a circle", () => {
  // The owner asked for "a small circle containing that choice's letter with a
  // line struck through it".
  const circle = (tag: string) => {
    assert.match(tag, /\brounded-full\b/);
    assert.equal(px(tag, "w"), px(tag, "h"), "an oval, not a circle");
  };

  test("the letter, and the tick or cross on it", () => {
    circle(letter);
    // Without this a long answer squeezes the circle into an oval.
    assert.match(letter, /\bshrink-0\b/);
    circle(tagWith("span", "border-current"));
  });

  test("the letter with a line through it, which crosses an answer out", () => {
    const crossOut = SRC.slice(SRC.indexOf("onClick={onToggleEliminate}"));
    const mark = crossOut.match(/<span className="([^"]*\brounded-full\b[^"]*)">\s*\{label\}\s*<span aria-hidden="true" className="([^"]*)"/);
    assert.ok(mark, "the cross-out button no longer holds a circle with the letter and a line");
    circle(`"${mark[1]}"`);
    assert.match(mark[2], /\babsolute\b.*\bh-px\b/);
  });
});

describe("every question screen draws the same choice", () => {
  // Two screens with two corners is how one of them once stayed square while
  // every test passed. There is one component, and nothing on it to set.
  test("a screen has no say in how round a choice is", () => {
    const props = SRC.slice(SRC.indexOf("export function AnswerChoice("));
    const names = props.slice(props.indexOf("}: {"), props.indexOf("\n}) {")).match(/^ {2}(\w+)\??:/gm);
    assert.deepEqual(
      names?.map((name) => name.replace(/[\s?:]/g, "")).sort(),
      // `t` is the screen's translator for the hidden words (Correct, Undo,
      // Cross out choice A); it has no say in how the box is drawn.
      // `chosenPercent` is data (how many students picked it, practice only):
      // a bar behind the words and a number at the end, the box unchanged.
      ["chosenPercent", "eliminated", "html", "label", "locked", "onPick", "onToggleEliminate", "selected", "showEliminate", "state", "t"],
      "a new prop: check that it does not change the box from one screen to the next"
    );
  });

  test("practice, the mock exam, its review and Past Papers all reach it", () => {
    for (const [file, draws] of [
      ["src/components/practice/AnswerChoiceList.tsx", /<AnswerChoice\b/],
      ["src/components/practice/QuestionBody.tsx", /<AnswerChoiceList\b/],
      ["src/components/practice/PaperSectionView.tsx", /<AnswerChoiceList\b/],
      ["src/components/practice/QuestionScreen.tsx", /<QuestionBody\b/],
      ["src/components/mock/ExamScreen.tsx", /<QuestionBody\b/],
      ["src/components/mock/MockReviewQuestion.tsx", /<QuestionBody\b/],
      ["src/components/practice/PastPaperRunner.tsx", /<PaperSectionView\b/],
    ] as const) {
      assert.match(stripComments(read(file)), draws, `${file} draws its answers some other way`);
    }
  });
});

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { choiceHasFigure } from "../src/components/practice/AnswerChoice";

// WHEN THE ANSWER IS A GRAPH.
//
// Counted against the exported bank (questions/questions.db, 3,290 rows) on
// 2026-09-08: 48 figures live inside ANSWER CHOICES - 20 inline <svg> plots
// and 28 <img> plots - and on 12 math questions every one of the four options
// is a picture. Those SVGs are authored 286-383 CSS px wide, median 377.
//
// What a phone did with them before this file existed:
//
//   375px screen, answer pane px-6            327px
//   less the cross-out column (44) and gap     275px  the option box
//   less px-3 twice, the 28px letter badge
//   and its 12px gap                           211px  the text column
//   less the figure card's own 14px padding
//   on each side and its 1px frame             181px  of actual graph
//
// 181px of a 377px graph - under half - with no way to make it bigger, while
// the stimulus figure directly above it opened in the zoom dialog on a tap.
// The axis numbers on a College Board plot are 10px at authored size; at 48%
// they are unreadable, and reading them IS the question on all 12 of these.
//
// Two things had to be true for that to happen, and both are asserted below:
// QuestionBody's markFigures() only ever looked inside `.question-figures`,
// which it puts on the passage and the stem alone, and AnswerChoice gave the
// option's HTML `prose-question` with no figure hook at all.
//
// The fix deliberately does NOT hand answer choices `question-figures`. That
// class also carries the 320px minimum width (globals.css), and 320px inside
// a 275px option box is not a bigger figure, it is a list that stopped
// fitting - the CSS says so in its own comment, and the last test here pins
// it.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
// Source-text checks, comments stripped, for the reason tests/a11y.test.ts
// gives: under the react-server condition this runner imposes, a module that
// calls useState cannot be imported, so QuestionBody is read rather than run.
// AnswerChoice IS imported below - it holds no hooks, so it loads fine, and
// the one piece of real logic in this change is tested for real because of it.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Real markup, trimmed only in the middle of the <svg> path data. The first
// is answer choice A of 0b92355b-da64-4e18-9cc4-262c2b6256ad, one of the 12;
// note `class='image'` in single quotes, which is how the bank writes it.
const GRAPH_CHOICE =
  "<p><figure class='image'><svg aria-label=\"Graph of a parabola in the x y plane with the origin labeled O. The x axis ranges from negative 6 to 10. Refer to long description.\" role=\"img\" version=\"1.1\" viewBox=\"0 0 378.885664 362.16\" width=\"378.885664px\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>" +
  "<div role=\"region\" aria-label=\"Long description for Answer Choice A\" class=\"sr-only\"><ul><li>The parabola opens upward.</li></ul></div></figure></p>";

// The other 28 arrive as plain <img>. Every question image is a file in
// Supabase Storage by the time the app sees it (scripts/import-questions.ts
// uploads the base64 the College Board ships and rewrites the src), which is
// why a dropped request is a real thing on a slow phone and why the last
// describe block exists.
const IMAGE_CHOICE =
  '<p><img src="https://example.supabase.co/storage/v1/object/public/question-images/443cb8b9-593c-4aab-99eb-1823714c398f/choice-0.webp"></p>';

// A formula that happens to be stored as a picture. 753 of the 781 <img>s
// inside answer choices are these, and they are NOT figures: they are glyphs
// standing in for MathML in the middle of a sentence.
const FORMULA_CHOICE =
  '<p><img align="middle" role="math" class="math-img" src="https://example.supabase.co/storage/v1/object/public/question-images/48a964a9/choice-0.webp" alt="one half y equals 4"> is the answer.</p>';

const TEXT_CHOICE = "<p>The value of <math><mi>x</mi></math> is 4.</p>";

describe("an option knows whether it is holding a picture", () => {
  test("an inline SVG plot counts", () => {
    assert.equal(choiceHasFigure(GRAPH_CHOICE), true);
  });

  test("a plot that arrived as an <img> counts", () => {
    assert.equal(choiceHasFigure(IMAGE_CHOICE), true);
  });

  test("a formula stored as an image does NOT count", () => {
    // This is the same carve-out markFigures makes, and it has to agree with
    // it: an Enlarge control beside "one half y equals 4" would be four
    // buttons in one sentence that open a dialog on a glyph.
    assert.equal(choiceHasFigure(FORMULA_CHOICE), false);
  });

  test("the carve-out survives single-quoted attributes", () => {
    assert.equal(choiceHasFigure(FORMULA_CHOICE.replace(/"/g, "'")), false);
  });

  test("plain text and MathML do not count", () => {
    assert.equal(choiceHasFigure(TEXT_CHOICE), false);
    assert.equal(choiceHasFigure(""), false);
  });

  test("a formula next to a real plot still counts as a picture", () => {
    assert.equal(choiceHasFigure(FORMULA_CHOICE + GRAPH_CHOICE), true);
  });
});

describe("the Enlarge control lives outside the option button", () => {
  const src = stripComments(read("src/components/practice/AnswerChoice.tsx"));

  test("the option's HTML carries the choice-figures hook", () => {
    assert.match(src, /className="prose-question choice-figures /);
  });

  test("it never carries question-figures, which would floor it at 320px", () => {
    assert.doesNotMatch(src, /question-figures/);
  });

  test("the control is rendered only for an option that has a picture", () => {
    assert.match(src, /const hasFigure = choiceHasFigure\(html\)/);
    assert.match(src, /\{hasFigure && \(/);
  });

  test("it is a sibling of the option button, never a child of it", () => {
    // Load-bearing, not tidiness. The option button is `disabled` the moment
    // practice reveals the answer or the student crosses the option out, and
    // a browser dispatches no click anywhere inside a disabled button - so a
    // control drawn in there would go dead exactly during review, which is
    // when a student most wants to compare the four graphs.
    const optionButtonCloses = src.indexOf("</button>");
    assert.ok(optionButtonCloses > 0, "the option button is still a <button>");
    assert.ok(
      src.indexOf("data-figure-zoom-open") > optionButtonCloses,
      "the Enlarge control must be rendered after the option button closes"
    );
  });

  test("it is a 44x44 target and it is named for a screen reader", () => {
    assert.match(src, /h-11 w-11/);
    assert.match(src, /aria-label=\{t\("Enlarge the picture in choice \{label\}", \{ label \}\)\}/);
  });

  test("the row itself is flagged, so the dialog can find that option's figure", () => {
    assert.match(src, /data-choice-figure=\{hasFigure \? "1" : undefined\}/);
  });
});

describe("markFigures reaches inside an answer choice", () => {
  const src = stripComments(read("src/components/practice/QuestionBody.tsx"));

  test("the choice scope is scanned as well as the passage and stem scope", () => {
    assert.match(src, /"\.question-figures svg, \.question-figures img"/);
    assert.match(src, /"\.choice-figures svg, \.choice-figures img"/);
  });

  test("a choice figure is marked, but not turned into a nested button", () => {
    // A figure inside an option is inside a real <button> already. Marking it
    // with its own value keeps it out of FIGURE_SELECTOR, so a tap on the
    // graph still just picks the option - it does not also throw a dialog
    // open on top of the answer the student was choosing.
    assert.match(src, /const FIGURE_SELECTOR = "\[data-figure-zoom='1'\]"/);
    assert.match(src, /const CHOICE_FIGURE_SELECTOR = "\[data-figure-zoom='choice'\]"/);
  });

  test("the Enlarge control opens the figure in its own row", () => {
    assert.match(src, /const ZOOM_TRIGGER_SELECTOR = "\[data-figure-zoom-open\]"/);
    assert.match(src, /closest\("\[data-choice-figure\]"\)/);
    assert.match(src, /querySelector\(CHOICE_FIGURE_SELECTOR\)/);
  });

  test("the math carve-out still applies to both scopes", () => {
    assert.match(src, /classList\.contains\("math-img"\) \|\| el\.closest\("\.math-container"\)/);
  });
});

describe("an answer choice is not flooded to 320px", () => {
  const css = read("src/app/globals.css");

  test("the size floor still names only the passage-and-stem scope", () => {
    const floor = css.match(/([^{}]*)\{\s*min-width: min\(100%, 20rem\);\s*\}/);
    assert.ok(floor, "the figure size floor is still in globals.css");
    assert.doesNotMatch(floor[1], /choice-figures/);
    assert.match(floor[1], /\.question-figures svg/);
  });
});

describe("a picture that never arrives leaves something to read", () => {
  const src = stripComments(read("src/components/practice/QuestionBody.tsx"));

  test("question images decode off the main thread and are never lazy", () => {
    assert.match(src, /img\.decoding = "async"/);
    assert.match(src, /img\.loading = "eager"/);
  });

  test("a failure is caught, including one that happened before hydration", () => {
    assert.match(src, /addEventListener\("error"/);
    // An image the HTML parser already gave up on never fires `error` again,
    // and that is the common case on a slow connection: the request dies
    // while React is still booting.
    assert.match(src, /img\.complete && img\.naturalWidth === 0/);
  });

  test("the student is told, in words, that a picture is missing", () => {
    assert.match(src, /didn't load/);
    // dataset.imageFallback is the attribute data-image-fallback in the DOM:
    // whatever ends up on screen in place of a picture says, in the markup,
    // that the renderer put it there and the question did not.
    assert.match(src, /dataset\.imageFallback = "1"/);
  });
});

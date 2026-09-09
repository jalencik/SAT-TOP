import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// WHY A QUESTION WITH A PICTURE IN IT USED TO JUMP AROUND WHILE IT LOADED.
//
// The owner's report: questions "where the app is turning white into black"
// load slowly and FLASH. Both halves of that are one thing - an <img> in a
// question is its own request over a slow Uzbek mobile connection, and until
// it answers, the app was drawing a bright white rectangle of the wrong size
// on a near-black screen.
//
// Counted on 2026-09-08 against the exported bank (questions/questions.db,
// 3,290 rows), looking only at what QuestionBody actually draws - stimulus,
// stem and answer choices, not rationales:
//
//   305 questions carry an <img>, 193 an inline <svg>
//   556 <img>s in total, of which
//     474 are INLINE FORMULA images (<img class="math-img">, or inside a
//         <span class="math-container">) - a formula stored as a picture
//         instead of as MathML. NONE of the 474 carries a width or a height,
//         in an attribute or in a style. Intrinsic size, read out of the PNG
//         headers: median 54 x 26 px, width p25 32 / p75 87 / max 325,
//         height p25 22 / p75 30 / max 74.
//      82 are real FIGURES - graphs, tables, scatterplots. All 82 carry BOTH
//         a width and a height attribute (median 480 x 370), so the browser
//         works their box out for itself before the bytes arrive.
//
// So there were two separate defects, and only one of them is about size:
//
//   1. A formula image is 0 x 0 until it lands, then it is 54px wide in the
//      middle of a sentence. The sentence re-wraps, the paragraph gets a line
//      taller, and everything under it moves - once per formula, and 255
//      questions carry at least one (median 1, p90 3, worst 10).
//   2. The figure card in globals.css paints `background:
//      var(--color-figure-plate)` - WHITE - on the <img> element itself. That
//      background is painted the instant the box exists, so the correctly
//      reserved space for a 480x370 graph showed up as an empty white slab,
//      320 x 254 CSS px on a 375px phone, on the #0A0C10 canvas, for as long
//      as the download took. The picture then filled it in. That slab is the
//      flash.
//
// The fix is: the plate does not get painted until the picture is there
// (QuestionBody marks the <img> data-img-loaded, globals.css keys off it),
// and a formula image that has not arrived yet holds the median box open.
//
// Reserving the median is not a guess dressed up as a measurement - it is
// provably the best single constant available, because the median is what
// minimises average absolute error. Over the 474 formula images:
//
//   reserved width   0px (today) -> 68.1px average error per image
//                   54px         -> 36.4px   (47% less movement)
//   reserved height  0px (today) -> 29.4px average error per image
//                   26px         ->  6.5px   (78% less movement)
//
// Nothing is reserved for the 82 real figures and nothing may be: they have
// their own width and height, the browser derives the ratio from those, and
// a floor or an aspect-ratio of ours would be us guessing over the top of a
// number we already have. A squashed geometry diagram is worse than a reflow.
//
// Source-text checks, comments stripped, for the reason tests/a11y.test.ts
// gives: under the react-server condition this runner imposes, a module that
// calls useState cannot be imported, so QuestionBody is read rather than run.

const ROOT = path.resolve(__dirname, "..");
// NORMALISED, BECAUSE THE ASSERTIONS BELOW SPAN LINES.
//
// This repo is core.autocrlf=true, so what is on disk depends on when the
// file was last materialised by git rather than on anything in the file's
// history. Several selectors here are matched with a multi-line template
// literal against indexOf, and a literal written with \n cannot be found in
// a file stored with \r\n. That made this suite pass or fail according to
// whether a branch had been checked out since - it went red the moment a
// `git checkout main` rewrote the working tree, with globals.css byte-identical
// in git's eyes and the rule it was looking for sitting untouched on line 889.
// A test whose answer depends on line endings is not testing the stylesheet.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const questionBody = stripComments(read("src/components/practice/QuestionBody.tsx"));

// The declarations of the first rule whose selector list contains `selector`.
// Deliberately dumb - comments are already gone and no rule in this file
// nests - so a failure here means the rule moved, not that the parser is
// clever enough to have missed it.
function declarations(selector: string): string {
  const at = css.indexOf(selector);
  assert.notEqual(at, -1, `globals.css has no rule whose selector list contains "${selector}"`);
  const open = css.indexOf("{", at);
  const close = css.indexOf("}", open);
  assert.ok(open !== -1 && close !== -1, `unterminated rule for "${selector}"`);
  return css.slice(open + 1, close);
}

// Specificity as (ids, classes+attributes+pseudo-classes, types), which is
// the only thing that decides which of two rules on the same <img> wins. Used
// below to pin one relationship that is invisible in the file: the pending
// reservation has to outrank the `min-width: 0` the formula carve-out sets,
// or a formula image would still collapse to nothing while it loads.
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

// SCOPED TO WHAT IS ACTUALLY ARMED, and the scoping is the point.
//
// Both pending-state rules key on the ABSENCE of data-img-loaded, and that
// attribute has exactly one writer: QuestionBody's armImages(), sweeping its
// own ref'd root. The first cut of this change wrote the rules against
// `.prose-question` generally - which also matches the four blocks the
// explanation panel renders as a SIBLING of that root, where nothing is ever
// armed. An opt-out rule nobody opts out of is permanent: measured on the
// deploy, 2,826 rationale formula images across 400 questions stayed pending
// for ever, so a real 10x24 formula rendered at 54x130 and every figure in the
// official explanation lost its white plate and became black line art on a
// near-black panel.
//
// .question-figures (QuestionBody, on stimulus and stem) and .choice-figures
// (AnswerChoice) are exactly the subtrees armImages sweeps. These constants
// exist so the scoping cannot be widened back without a test noticing.
const PENDING_SELECTOR =
  ".question-figures img:not([data-img-loaded]),\n" +
  ".choice-figures img:not([data-img-loaded])";

describe("the pending-state rules only apply where something will switch them off", () => {
  test("they are not scoped to every .prose-question image", () => {
    const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    assert.ok(
      !/\.prose-question img:not\(\[data-img-loaded\]\)/.test(css),
      "the explanation panel renders .prose-question blocks that armImages never reaches, " +
        "so a rule scoped that widely never switches off there"
    );
    assert.ok(
      !/\.prose-question img\.math-img:not\(\[data-img-loaded\]\)/.test(css),
      "same for the formula reservation - it would hold space in the explanation for ever"
    );
  });

  test("they are scoped to the two subtrees the arming code actually sweeps", () => {
    const body = readFileSync(path.join(ROOT, "src/components/practice/QuestionBody.tsx"), "utf8");
    assert.match(body, /question-figures/, "QuestionBody must still mark the stem and stimulus");
    const choice = readFileSync(path.join(ROOT, "src/components/practice/AnswerChoice.tsx"), "utf8");
    assert.match(choice, /choice-figures/, "AnswerChoice must still mark its figures");
  });
});

describe("a question picture that has not arrived is not a white slab", () => {
  test("the plate is not painted until the picture is there", () => {
    const pending = declarations(PENDING_SELECTOR);
    assert.match(pending, /background-color:\s*transparent/);
  });

  test("the loaded figure still gets its white card, unchanged", () => {
    // The card is the whole reason a College Board figure - black strokes on
    // a transparent background - is visible on this canvas at all. Clearing
    // it for good would not be a fix, it would be an invisible figure.
    const card = declarations(".prose-question svg,\n.prose-question img");
    assert.match(card, /background:\s*var\(--color-figure-plate\)/);
    assert.match(card, /border:\s*1px solid var\(--color-figure-frame\)/);
  });

  test("nothing about the box changes when the picture lands", () => {
    // If the pending rule touched any of these, the arrival would MOVE the
    // page - which is the bug, arriving by a different door.
    const pending = declarations(PENDING_SELECTOR);
    assert.doesNotMatch(pending, /(^|;)\s*(padding|margin|border|display|width|height)\s*:/);
  });
});

describe("a formula image holds its space open while it loads", () => {
  // Scoped to the two subtrees armImages sweeps, for the reason the block at
  // the top of this file explains: outside them nothing ever clears the
  // attribute, so the reservation would hold space in the official explanation
  // for ever.
  const selector =
    ".question-figures .math-container img:not([data-img-loaded]),\n" +
    ".question-figures img.math-img:not([data-img-loaded]),\n" +
    ".choice-figures .math-container img:not([data-img-loaded]),\n" +
    ".choice-figures img.math-img:not([data-img-loaded])";

  test("the median box, in real pixels, is reserved", () => {
    const pending = declarations(selector);
    // 54 x 26 is the median of the 474 measured PNGs, not a round number
    // someone liked. See the header for what each one saves.
    assert.match(pending, /min-width:\s*54px/);
    assert.match(pending, /min-height:\s*26px/);
  });

  test("the reservation outranks the carve-out that zeroes it", () => {
    // The formula carve-out sets `min-width: 0` to cancel the 320px figure
    // floor. Same element, so whichever selector is more specific wins - and
    // if that ever flipped, every formula image would go back to being 0px
    // wide while it loaded and the sentence would re-wrap on arrival again,
    // with nothing on screen to say why.
    const carveOut = ".prose-question img.math-img";
    assert.match(declarations(carveOut), /min-width:\s*0/);
    assert.ok(
      beats(specificity(".question-figures img.math-img:not([data-img-loaded])"), specificity(carveOut)),
      "the pending reservation no longer outranks the min-width: 0 cancel"
    );
  });

  test("a formula that HAS arrived is never floored to the median", () => {
    // A quarter of them are under 32px wide and the smallest is 10x8, so the
    // reservation has to be a loading state and not a size. It is carried
    // ONLY by the :not([data-img-loaded]) rule; the unconditional carve-out
    // still zeroes the floor and still declares no height at all.
    assert.ok(
      css.includes(selector),
      "the reservation is no longer scoped to images that have not loaded"
    );
    const carveOut = declarations(".prose-question img.math-img {");
    assert.match(carveOut, /min-width:\s*0/);
    assert.doesNotMatch(carveOut, /min-height/);
  });
});

describe("a real figure is reserved by its own attributes, never by ours", () => {
  test("the card leaves height alone, so the browser can use the ratio", () => {
    // All 82 figure <img>s in the bank carry width and height, which is what
    // the browser turns into an aspect ratio before the bytes arrive.
    // `height: auto` is what lets it: a fixed height here would throw the
    // ratio away and squash the diagram.
    const card = declarations(".prose-question svg,\n.prose-question img");
    assert.match(card, /height:\s*auto/);
  });

  test("nothing in the app forces an aspect ratio onto question figures", () => {
    assert.doesNotMatch(css, /aspect-ratio/);
  });

  test("the size floor is still width-only", () => {
    const floor = declarations(".question-figures svg,\n.question-figures img");
    assert.match(floor, /min-width:\s*min\(100%, 20rem\)/);
    assert.doesNotMatch(floor, /(min-)?height/);
  });
});

describe("the renderer tells the stylesheet when a picture has arrived", () => {
  test("a load listener marks the image", () => {
    assert.match(questionBody, /addEventListener\("load"/);
    assert.match(questionBody, /dataset\.imgLoaded = "1"/);
  });

  test("an image already in cache is marked without waiting for an event", () => {
    // `load` has already fired on a cached image by the time this effect
    // runs, so without this branch a re-read question would sit on a
    // transparent plate - black strokes on a black canvas - for good.
    assert.match(questionBody, /if \(img\.complete\)/);
  });

  test("the mutation observer still ignores attributes", () => {
    // Writing data-img-loaded IS an attribute change. The observer watches
    // childList/subtree only, so it cannot see it. Turn `attributes: true`
    // on and every question image would re-enter the sweep forever.
    assert.match(questionBody, /observer\.observe\(root, \{ childList: true, subtree: true \}\)/);
    assert.doesNotMatch(questionBody, /attributes:\s*true/);
  });
});

describe("what was already there is left alone", () => {
  test("the decoding and loading hints survive", () => {
    assert.match(questionBody, /img\.decoding = "async"/);
    assert.match(questionBody, /img\.loading = "eager"/);
  });

  test("the broken-image notice still fires on error and on a dead image", () => {
    assert.match(questionBody, /addEventListener\("error", \(\) => showMissingImage\(img\)/);
    assert.match(questionBody, /if \(img\.complete && img\.naturalWidth === 0\) showMissingImage\(img\)/);
  });

  test("the notice is still generated content, not a DOM text node", () => {
    // A text node inside AnnotatableHtml's host shifts every saved highlight
    // after it by its own character count, and the student's highlight
    // silently fails to repaint. The words live in a data attribute and
    // globals.css draws them.
    assert.match(questionBody, /replacement\.dataset\.fallbackText = message/);
    assert.match(css, /\[data-image-fallback\]::after \{\s*content: attr\(data-fallback-text\);/);
    assert.doesNotMatch(questionBody, /textContent|innerText|createTextNode/);
  });
});

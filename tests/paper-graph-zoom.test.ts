import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// A GRAPH IN A PAST PAPER PASSAGE, AND A SELECTION THAT WOULD NOT GO AWAY.
//
// Two owner reports, one screen.
//
//   "for some passages there is going to be graph, and when graph is clicked
//    it should get big, and number and everything there should be visible
//    there man, and we are gonna include some kind of hint with an icon of
//    clicking below the graph"
//
// His screenshot is a Reading passage carrying a bar chart - "Results of
// Experiment 4: Memory of Statements and Folder Locations" - whose category
// labels are rotated, tiny and clipped at the pane edge. Those labels are what
// the questions are about. The question bank has had a tap-to-enlarge dialog
// since Wave 5 (QuestionBody), but Past Papers renders its passage through
// PaperSectionView, which never had one: the same chart in the same app was
// enlargeable on one screen and frozen at 180px on the other.
//
//   "when this kind of thing happens when everything is parsed or covered or
//    whatever, it should go away wherever I click man, that kind of thing
//    should not happen this is so frustrating especially if the student cannot
//    make it go away"
//
// WHAT THAT ACTUALLY IS, measured in Chrome rather than guessed at (the
// repro is described in the session report): it is an ordinary browser text
// selection, and Chrome only collapses one when the mousedown lands on
// SELECTABLE content. Measured with a whole-container selection in place:
//
//   click on a <button>                     selection SURVIVES (376 -> 376 chars)
//   click on a user-select:none element     selection SURVIVES (376 -> 376)
//   click on plain selectable text          selection cleared  (376 -> 0)
//   click on an empty selectable div        selection cleared  (376 -> 0)
//
// Paper Mode is almost entirely the first two. Every answer choice is a
// <button>, so are Check, Show the answer, the cross-out circles, the
// Directions toggle, the passage tabs and every control in the header bar -
// and the passage's own question markers and line numbers are user-select:none
// (globals.css). A student who drags across the screen by accident and then
// taps an answer to get on with it has just chosen the one gesture that cannot
// clear it, and there is nothing on screen telling them to click the prose.
//
// So the fix is not to stop text being selectable - students select passage
// text in order to highlight it, and that has to keep working. It is to make a
// plain press do what a press on prose already does.
//
// Source-text assertions with comments stripped, for the reason every test in
// this suite that touches these files gives: `node --conditions=react-server`
// cannot import a "use client" component.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this checkout, so most of src arrives CRLF. Every
// slice and every multi-line match below runs against LF-normalised text -
// without this the assertions still "pass" while matching nothing.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

// These files legitimately DISCUSS the strings and the classes asserted on
// below - the notes quote the owner - so everything about what SHIPS runs with
// the comments removed.
const stripComments = (src: string): string =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const VIEW_PATH = "src/components/practice/PaperSectionView.tsx";
const RUNNER_PATH = "src/components/practice/PastPaperRunner.tsx";
const view = stripComments(read(VIEW_PATH));
const runner = stripComments(read(RUNNER_PATH));

// The body of a MODULE-SCOPE named function. Sliced on the closing brace at
// column 0, which is where a top-level function in these files ends and
// nowhere a nested block can reach. The source was LF-normalised above, which
// is the whole reason a slice on "\n}" is safe here - on the raw CRLF bytes
// this pattern never matches and every assertion below would silently be run
// against an empty string.
function functionBody(src: string, declaration: string): string {
  const start = src.indexOf(declaration);
  assert.notEqual(start, -1, `${declaration} was not found`);
  const end = src.indexOf("\n}", start);
  assert.notEqual(end, -1, `${declaration} has no closing brace at column 0`);
  const body = src.slice(start, end);
  assert.ok(body.length > 20, `${declaration} sliced to nothing - check line endings`);
  return body;
}

describe("PG-01: a passage figure opens, and says so", () => {
  test("both shapes of figure are covered - <img> and inline <svg>", () => {
    // 449 questions embed an <img> and 246 an inline <svg>. A selector that
    // named only one of them would leave half the bank frozen.
    assert.match(
      view,
      /querySelectorAll[\s\S]{0,120}?svg[\s\S]{0,40}?img/,
      "the figure sweep must select both svg and img"
    );
  });

  test("the figure is a real button with a name that says what it does", () => {
    assert.match(view, /setAttribute\("role",\s*"button"\)/);
    assert.match(view, /setAttribute\("tabindex",\s*"0"\)/);
    assert.match(view, /Enlarge figure/);
  });

  test("inline formulas are carved out, exactly as the bank carves them out", () => {
    // 437 questions carry a formula as <img class="math-img"> inside
    // <span class="math-container">. Those are glyphs in a sentence, not
    // figures: turning each one into a tab stop announcing "Enlarge figure:
    // one half y equals 4" is not a thing a student wants.
    assert.match(view, /math-img/);
    assert.match(view, /math-container/);
  });

  test("the hint below the figure names a tap or a click, in plain words", () => {
    const hint = view.match(/const FIGURE_HINT_TEXT = "([^"]+)"/);
    assert.ok(hint, "FIGURE_HINT_TEXT is not declared");
    assert.match(hint[1], /\b(tap|click)\b/i, "the hint must name a tap or a click");
    assert.match(
      hint[1],
      /\b(bigger|larger)\b/i,
      "the hint must say what the tap gets them, in plain words"
    );
    // No jargon: not "zoom", not "enlarge", not "expand", not "modal".
    assert.doesNotMatch(hint[1], /\b(zoom|enlarge|expand|modal|dialog|overlay)\b/i);
  });

  test("the hint carries a click icon, drawn rather than typed", () => {
    assert.match(view, /createElementNS\("http:\/\/www\.w3\.org\/2000\/svg",\s*"svg"\)/);
    assert.match(view, /createElementNS\("http:\/\/www\.w3\.org\/2000\/svg",\s*"path"\)/);
  });

  test("the hint is a 44px target and advertises itself as one", () => {
    const hintFn = functionBody(view, "function buildFigureHint(");
    assert.match(hintFn, /min-h-11/, "CLAUDE.md rule 6: 44x44 minimum");
    assert.match(hintFn, /cursor-zoom-in/);
  });

  // THE ONE THAT WOULD SILENTLY EAT A STUDENT'S HIGHLIGHTS.
  //
  // The hint is inserted INSIDE AnnotatableHtml's host, and that component
  // addresses every saved highlight by a character offset counted over the
  // live DOM's text nodes (textNodesOf / offsetWithin). An <img> contributes
  // zero characters; a <span> carrying real text contributes all of them - so
  // one hint under the first chart in a passage would shift every highlight
  // after it, and each one would fail to repaint and vanish with nothing on
  // screen to explain it. QuestionBody's broken-image notice solves the same
  // problem the same way and says so in its own comment.
  //
  // An <input type="button"> renders its `value`, and a value is an attribute:
  // it is not a DOM text node, so it never appears in a Range. Verified in
  // Chrome - the TreeWalker text of a container was byte-identical before and
  // after inserting the hint.
  test("the hint adds no text node, so saved highlight offsets cannot shift", () => {
    const hintFn = functionBody(view, "function buildFigureHint(");
    assert.match(hintFn, /\.value = FIGURE_HINT_TEXT/, "the words must ride on an attribute");
    for (const forbidden of ["textContent", "innerText", "innerHTML", "createTextNode"]) {
      assert.ok(
        !hintFn.includes(forbidden),
        `${forbidden} in the hint would shift every highlight offset after it`
      );
    }
  });

  test("the hint is re-added after AnnotatableHtml repaints the passage", () => {
    // host.innerHTML = html on every annotations change wipes both the marks
    // and the hints. QuestionBody's answer, reused: watch childList/subtree,
    // never attributes, or the sweep's own setAttribute re-enters it forever.
    assert.match(view, /new MutationObserver\(/);
    assert.match(view, /\{\s*childList:\s*true,\s*subtree:\s*true\s*\}/);
  });
});

describe("PG-02: the enlarged figure, and every way out of it", () => {
  test("it is the app's one dialog primitive, not a fifth hand-rolled overlay", () => {
    // useDialog is where Escape, the focus trap, the scroll lock and focus
    // restoration live. It is also, therefore, the Escape test.
    assert.match(view, /useDialog\(\{/);
    assert.match(view, /labelledBy:\s*"paper-figure-zoom-title"/);
    assert.match(view, /id="paper-figure-zoom-title"/);
    assert.match(view, /\{\.\.\.zoomDialogProps\}/);
  });

  test("the backdrop closes it, and the panel does not close through it", () => {
    const overlay = view.slice(view.indexOf("bg-black/60"));
    assert.match(overlay, /onClick=\{closeZoom\}/, "the backdrop must close it");
    assert.match(
      overlay,
      /onClick=\{\(event\)\s*=>\s*event\.stopPropagation\(\)\}/,
      "a click on the figure must not fall through to the backdrop"
    );
  });

  test("the close button says which overlay it closes, and is 44px", () => {
    assert.doesNotMatch(view, /aria-label="Close"/, "four crosses on one app need names");
    assert.match(view, /aria-label="Close the enlarged figure"/);
    const close = view.slice(view.indexOf("Close the enlarged figure"));
    assert.match(close.slice(0, 400), /h-11/);
  });

  test("the browser back button closes it rather than leaving the section", () => {
    // Android's back gesture is the first thing a student reaches for. Without
    // an entry of our own to pop, it would take them off the paper entirely
    // and lose their place.
    assert.match(view, /history\.pushState\(/);
    assert.match(view, /addEventListener\("popstate"/);
    assert.match(view, /removeEventListener\("popstate"/);
    assert.match(view, /history\.back\(\)/, "closing our own way must pop our own entry");
  });

  test("focus goes back to the figure that was tapped, not to the top of the page", () => {
    // useDialog restores document.activeElement, but the figure it came from
    // is inside injected HTML that AnnotatableHtml can rebuild while the
    // dialog is open - restoring a detached node is a silent no-op that drops
    // a keyboard student at <body>. So the figure is found again by a key.
    assert.match(view, /data-figure-key/);
    assert.match(view, /openerKeyRef/);
    assert.match(view, /\.focus\(\)/);
  });

  test("the enlarged copy is not a second button inside the dialog", () => {
    assert.match(view, /clone\.removeAttribute\("tabindex"\)/);
    assert.match(view, /clone\.removeAttribute\("data-figure-zoom"\)/);
  });

  test("it can actually be made bigger than the pane it came from", () => {
    // The whole complaint is unreadable axis labels. Fitting a 450px chart
    // into a 375px dialog is not an answer, so the plate scales past 1x and
    // the stage pans - the same --figure-zoom contract globals.css already
    // draws for the question bank.
    assert.match(view, /figure-zoom-plate/);
    assert.match(view, /"--figure-zoom"/);
  });
});

describe("PG-03: a plain press clears a stuck selection", () => {
  test("the runner clears a live selection on pointerdown", () => {
    assert.match(runner, /addEventListener\("pointerdown"/);
    assert.match(runner, /removeEventListener\("pointerdown"/);
    assert.match(runner, /removeAllRanges\(\)/);
  });

  test("it only ever throws away a selection that is really there", () => {
    const fn = functionBody(runner, "function clearStuckSelection(");
    assert.match(fn, /isCollapsed/, "a collapsed selection is a caret, not a selection");
    assert.match(fn, /event\.button !== 0/, "a right-click is how a student copies it");
    assert.match(fn, /event\.shiftKey/, "shift-click extends a selection, it does not end one");
  });

  test("the highlight toolbar is left alone, because it acts on the selection", () => {
    const fn = functionBody(runner, "function clearStuckSelection(");
    assert.match(fn, /Highlight this text/);
  });

  // THE LINE THIS FIX MUST NOT CROSS.
  //
  // Turning off text selection would end the complaint and end highlighting
  // with it, which is a feature this screen is built around - three pens, a
  // notes panel and a whole annotations table.
  test("selection is not disabled wholesale to achieve it", () => {
    for (const src of [runner, view]) {
      assert.doesNotMatch(src, /user-select/, "no blanket user-select rule");
      assert.doesNotMatch(src, /userSelect/, "no blanket user-select rule");
      assert.doesNotMatch(src, /onSelectStart/);
      assert.doesNotMatch(src, /preventDefault\(\)[\s\S]{0,40}selectstart/);
    }
    // select-none is allowed on exactly one thing: the invisible spacer that
    // keeps the Next control from sliding between passages. Anything on the
    // passage, the stem or an answer choice would be the blanket ban.
    const selectNone = runner.match(/select-none/g) ?? [];
    assert.equal(selectNone.length, 1, "select-none must not spread past the nav spacer");
  });

  test("the passage and the stem still go through the annotatable renderer", () => {
    assert.match(runner, /<AnnotatableHtml/);
    assert.match(runner, /renderPassage=\{/);
    assert.match(runner, /renderStem=\{/);
  });
});

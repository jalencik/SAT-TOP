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
    assert.match(hintFn, /\.value = hintText/, "the words must ride on an attribute");
    // The words are still FIGURE_HINT_TEXT, handed in through t() so a
    // student reading Uzbek gets them in Uzbek.
    assert.match(view, /function buildFigureHint\(hintText: string = FIGURE_HINT_TEXT\)/);
    assert.match(view, /buildFigureHint\(t\(FIGURE_HINT_TEXT\)\)/);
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
    assert.match(view, /aria-label=\{t\("Close the enlarged figure"\)\}/);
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
    // By a mark that does not change with the language, not by its label.
    assert.match(fn, /\[data-highlight-strip\]/);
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
    // select-none used to be allowed on exactly one thing: an invisible spacer
    // that kept the Next control from sliding between passages. The bottom
    // bar is now a three-column grid whose outer columns are equal, which
    // holds the Next control in place with no spacer at all - so there is no
    // longer anything on this screen that may carry it. Anything on the
    // passage, the stem or an answer choice would be the blanket ban.
    const selectNone = runner.match(/select-none/g) ?? [];
    assert.equal(selectNone.length, 0, "nothing on the paper surface may switch selection off");
  });

  test("the passage and the stem still go through the annotatable renderer", () => {
    assert.match(runner, /<AnnotatableHtml/);
    assert.match(runner, /renderPassage=\{/);
    assert.match(runner, /renderStem=\{/);
  });
});

// ===========================================================================
// THE OWNER'S TWO SCREENSHOTS, 11 SEPTEMBER 2026.
// ===========================================================================
//
//   "it is a real bug man, I said it to actually be applicable for the
//    passages with graphs, and it should be applicable only for graphs when
//    you are hovering over it"
//
// His shot has "Tap or click to see it bigger" printed TWICE, over body text,
// with no graph anywhere near it - one copy sitting inside a yellow highlight
// he had just made, the other floating to its right.
//
// WHAT IT ACTUALLY IS. The sweep is scoped to `.question-figures svg, img`,
// and this file used to put `question-figures` on a WRAPPER div - one that
// holds AnnotatableHtml whole. AnnotatableHtml renders the passage's host AND,
// as a sibling of it, the highlight toolbar that appears over a selection.
// That toolbar has exactly two <svg> icons in it: the bin and the note-plus.
// So the moment a student highlighted anything, the mutation observer fired,
// the sweep found those two icons inside the scope, marked each as a figure -
// role="button", tabindex, "Enlarge figure" - and hung a hint under each. Two
// hints, in the toolbar, over the words he had highlighted. Exactly the shot.
//
// The bank never had it because QuestionBody puts `question-figures` on the
// element that HOLDS THE INJECTED HTML, not on a wrapper around the component.
// So the scope goes where the question data actually is, and a second guard
// says an icon inside a control is that control's icon.
//
//   "this figure which has been zoomed in should cover up the whole screen
//    man, there is gonna be a left a little space from each side... every
//    figure and every number and graph should be crystal clear"
//
// Every one of the 117 figures in the paper bank is an inline <svg> with a
// viewBox, no width/height attributes, and style="max-width:NNNpx" - the print
// width. An inline style beats a stylesheet, so `.figure-zoom-plate svg {
// max-width: none }` never once won: the enlarged figure was pinned to its
// 260-300px print size inside a dialog the height of the screen, which is the
// dead space under it in his shot.
const CSS_PATH = "src/app/globals.css";
const css = stripComments(read(CSS_PATH));

// A module-scope helper lifted out of a .tsx file and made callable, so the
// ratio rule can be RUN rather than matched. Same shape as the one in
// tests/paper-mode-phone.test.ts, and it works for the same reason: the helper
// keeps its types in the signature, none in its body, and closes over nothing.
const liftFunction = (src: string, name: string): ((...args: unknown[]) => unknown) => {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone or renamed`);
  const end = src.indexOf("\n}\n", start);
  assert.ok(end > start, `could not find the end of ${name}`);
  const declared = src.slice(start, end + 2);
  const body = declared.slice(declared.indexOf("{") + 1, declared.lastIndexOf("}"));
  const params = declared.slice(declared.indexOf("(") + 1, declared.indexOf(")"));
  return new Function(params.split(":")[0].trim(), body) as (...args: unknown[]) => unknown;
};

describe("PG-04: the hint belongs to a figure, and to nothing else", () => {
  test("the zoom scope sits on the injected HTML, never on a wrapper around the component", () => {
    // A wrapper holds the highlight toolbar too, and the toolbar has icons.
    assert.doesNotMatch(
      view,
      /className="[^"]*\bquestion-figures\b/,
      "question-figures on a wrapper div is what swept the highlight toolbar's own icons"
    );
    // It moves to where the passage and the stem HTML is actually injected -
    // AnnotatableHtml's host - which is what QuestionBody has always done.
    const scoped = runner.match(/className="[^"]*\bquestion-figures\b[^"]*"/g) ?? [];
    assert.equal(scoped.length, 2, "the passage and the stem each carry the scope, and only they");
  });

  test("AnnotatableHtml's toolbar is outside the element that className lands on", () => {
    // The whole fix rests on this: className goes on the host, and the toolbar
    // is the host's SIBLING. If that ever stops being true the scope is back
    // around the toolbar and the hints come back with it.
    const annotatable = stripComments(read("src/components/practice/AnnotatableHtml.tsx"));
    const hostStart = annotatable.indexOf("ref={hostRef}");
    assert.ok(hostStart > -1, "AnnotatableHtml no longer has a host ref");
    const host = annotatable.slice(hostStart, annotatable.indexOf("/>", hostStart));
    assert.match(host, /className=\{className\}/, "the scope class must land on the host");
    assert.match(host, /dangerouslySetInnerHTML/, "the host is the element the HTML is injected into");
    assert.ok(
      annotatable.indexOf("Highlight this text") > annotatable.indexOf("/>", hostStart),
      "the toolbar must be rendered after - outside - the host, not within it"
    );
  });

  test("an <svg> inside a control is that control's icon, not a figure", () => {
    // Bounded at the observer so this can only ever be reading the sweep.
    const at = view.indexOf("function markFigures(");
    const effect = view.slice(at, view.indexOf("observer.observe", at));
    assert.ok(effect.length > 200, "markFigures is gone, or the observer that re-runs it is");
    assert.match(
      effect,
      /closest\("button"\)/,
      "a figure never lives inside a button; an icon always does"
    );
  });

  test("the hint is shown on hover where a pointer can hover", () => {
    assert.match(css, /@media \(hover: hover\)/, "a mouse gets it on hover, as the owner asked");
    const hover = css.slice(css.indexOf("@media (hover: hover)"));
    assert.match(hover.slice(0, 900), /\[data-figure-zoom\][^{]*:hover \+ \[data-paper-figure-hint\]/);
    assert.match(
      hover.slice(0, 900),
      /:focus-visible \+ \[data-paper-figure-hint\]/,
      "a keyboard reaches the figure too"
    );
  });

  test("the hint stays visible where nothing can hover - a phone", () => {
    // A touch device has no hover. Deleting the hint there would leave a phone
    // student with no way to learn the graph opens at all, and a phone is what
    // this product is.
    const at = css.indexOf("@media (hover: hover)");
    const block = css.slice(at, css.indexOf("\n}\n", css.indexOf("\n  }\n", at)) + 3);
    assert.match(block, /opacity: 0/, "hidden only inside the hover query");
    assert.ok(
      !/\[data-paper-figure-hint\]\s*\{[^}]*opacity:\s*0/.test(css.replace(block, "")),
      "outside the hover query the hint must never be hidden"
    );
  });

  test("the hint never overlays the passage and never moves it", () => {
    const at = css.indexOf("[data-paper-figure-hint]");
    assert.ok(at > -1, "the hint has no rule of its own - the hover behaviour cannot be there");
    const scoped = css.slice(at, at + 900);
    assert.doesNotMatch(scoped, /display: none/, "display:none on hover-out would move every word below it");
    assert.doesNotMatch(scoped, /position: absolute/, "an absolute hint would sit on the passage text");
  });
});

describe("PG-05: the enlarged figure covers the screen", () => {
  const overlay = view.slice(view.indexOf("bg-black/60"), view.indexOf('id="paper-figure-zoom-title"'));

  test("the dialog is not capped at a fraction of a desktop screen", () => {
    assert.doesNotMatch(overlay, /max-w-/, "max-w-4xl left 384px of a 1280px screen unused");
  });

  test("a small even margin on every side, on a phone as well as a desktop", () => {
    assert.match(overlay, /\bp-2\b/, "the owner asked for a little space from each side");
    assert.match(overlay, /\bsm:p-4\b/);
    assert.doesNotMatch(overlay, /\bp-0\b/, "edge to edge is not a little space from each side");
  });

  test("the plate is sized to CONTAIN the figure - both axes, never stretched", () => {
    // Width alone is what left the dead space: a wide, short chart fills the
    // width and uses a third of the height. Containing it means the shorter
    // axis is allowed to be the limit.
    assert.match(css, /\.figure-zoom-stage\s*\{[^}]*container-type: size/);
    const plate = css.slice(css.indexOf(".figure-zoom-plate {"), css.indexOf(".figure-zoom-plate svg"));
    assert.match(plate, /min\(/, "the fit is the SMALLER of the two axes");
    assert.match(plate, /cqh/, "the height of the stage has to be in the arithmetic");
    assert.match(plate, /var\(--figure-aspect/, "the ratio is the figure's own, not a guess");
    assert.doesNotMatch(plate, /transform: scale/, "a transform would scale a bitmap, not resize it");
  });

  test("the figure's own print-size cap cannot survive into the dialog", () => {
    // Every paper figure carries style="max-width:260px" - the print width -
    // and an inline style beats any class rule. This is the one place in the
    // file where !important is the correct tool: it is the cascade saying that
    // imported data does not get to size our dialog.
    const inner = css.slice(css.indexOf(".figure-zoom-plate svg"));
    assert.match(inner.slice(0, 500), /max-width: none !important/);
  });

  test("the ratio is read from the viewBox, and a bad one is refused", () => {
    const aspect = liftFunction(view, "figureAspectRatio") as (v: string | null) => number | null;
    assert.equal(aspect("0 0 260 200"), 1.3);
    assert.equal(aspect("0 0 300 220"), 300 / 220);
    assert.equal(aspect("0,0,450,300"), 1.5);
    assert.equal(aspect(null), null, "an svg with no viewBox falls back, it does not divide by nothing");
    assert.equal(aspect("0 0 260"), null);
    assert.equal(aspect("0 0 260 0"), null, "no division by zero");
    assert.equal(aspect("a b c d"), null);
  });

  test("all four ways out survive this change", () => {
    assert.match(view, /useDialog\(\{/, "Escape");
    assert.match(view, /onClick=\{closeZoom\}/, "the backdrop");
    assert.match(view, /aria-label=\{t\("Close the enlarged figure"\)\}/, "the button");
    assert.match(view, /addEventListener\("popstate"/, "browser back");
  });
});

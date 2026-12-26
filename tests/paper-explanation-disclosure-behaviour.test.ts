import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// WHAT tests/paper-explanation-disclosure.test.ts PINNED, AND WHAT IT COULD NOT.
//
// That suite pins the WORDS on the two controls and WHERE they are drawn.
// It was written from the source, and every assertion in it is still true - so
// it went on passing over three defects that only show up once the thing is on
// a screen with a finger on it. They were measured in a browser at 375x812 and
// at 1280x800, on a reproduction of this card's real DOM, and they are:
//
//   1. THE TRIGGER NAMED A PANEL THAT WAS NOT THERE. aria-controls pointed at
//      an id that only entered the document once the panel was already open,
//      so in the state every card starts in - closed - all eleven triggers on
//      a Reading passage referenced nothing. Measured: 11 of 11 dangling.
//      The disclosure pattern (WAI-ARIA APG) keeps the panel in the DOM and
//      HIDES it, exactly so the relationship survives the closed state.
//
//   2. CLOSING THREW THE STUDENT DOWN THE PAGE. The way out sits at the END of
//      the explanation, which is right - but collapsing it deletes everything
//      ABOVE the button, so the button travels upward by the height of what
//      was just removed while the scroll position stays put. Measured on the
//      third of eleven cards with both halves open: the button jumped 2199px
//      at 375x812 and 1438px at 1280x800, ending 1431px and 682px above the
//      top of the viewport. Focus stayed on it - it is the same DOM node, as
//      designed - but the focus ring was off screen, and the card now under
//      the student's eye was question FOUR. The student pressed a button on
//      question 3 and was moved past it.
//
//   3. THE CLOSE BUTTON CHANGED ITS NAME AND SAID NOTHING. "Close explanation"
//      becomes "Show the explanation again" on the same node. A screen reader
//      does not reliably re-announce the accessible name of the button already
//      focused, so the one student who cannot see the text collapse got no
//      confirmation that anything happened. aria-expanded is the announcement
//      that is reliable, and this is a disclosure, so it belongs here.
//
// These assertions read the source for the same reason the suite beside them
// does: PaperSectionView.tsx is a "use client" module and cannot be imported
// under --conditions=react-server.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo - normalise before matching anything.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

// The comments in this file legitimately describe the defects above, so
// assertions about what the code DOES run with the comments stripped.
const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// An import names a constant without drawing it, so "exactly one render site"
// has to be counted with the import block gone.
const withoutImports = (source: string): string =>
  source.replace(/^import[\s\S]*?from\s+"[^"]+";$/gm, "");

const VIEW_PATH = "src/components/practice/PaperSectionView.tsx";
const renderCode = (): string => withoutImports(withoutComments(read(VIEW_PATH)));

/** A named function's body, sliced out by balancing braces - see the suite beside this one. */
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone or renamed`);
  let i = source.indexOf("(", start);
  let parens = 0;
  for (; i < source.length; i++) {
    if (source[i] === "(") parens += 1;
    else if (source[i] === ")") {
      parens -= 1;
      if (parens === 0) break;
    }
  }
  const open = source.indexOf("{", i);
  let depth = 0;
  for (let j = open; j < source.length; j++) {
    if (source[j] === "{") depth += 1;
    else if (source[j] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open, j + 1);
    }
  }
  assert.fail(`could not find the end of ${name}`);
}

/** The opening tag of the element that draws a marker, back to its own `<`. */
function enclosingButton(source: string, marker: string): string {
  const at = source.indexOf(marker);
  assert.ok(at > -1, `${marker} is never drawn`);
  const opens = source.lastIndexOf("<button", at);
  assert.ok(opens > -1, `${marker} is not inside a button element`);
  return source.slice(opens, at);
}

const body = (): string => functionBody(renderCode(), "PaperExplanation");

// ---------------------------------------------------------------------------
// 1. A PANEL THAT IS NAMED HAS TO EXIST, INCLUDING WHEN IT IS SHUT
// ---------------------------------------------------------------------------

describe("aria-controls points at an element that is really in the document", () => {
  test("the SAT TOP panel is hidden when closed, not deleted", () => {
    const src = body();
    const idAt = src.indexOf("id={satTopPanelId}");
    assert.ok(idAt > -1, "the SAT TOP panel no longer carries the id its trigger names");
    const openGuardAt = src.indexOf("{satTopOpen ? (");
    assert.ok(openGuardAt > -1, "the SAT TOP half no longer waits to be asked for");
    assert.ok(
      idAt < openGuardAt,
      "the panel element is drawn INSIDE the open guard, so a closed card's " +
        "aria-controls names an id that is not in the document - measured 11 of 11 on a Reading passage"
    );
    const panelTag = src.slice(src.lastIndexOf("<div", idAt), src.indexOf(">", idAt));
    assert.match(
      panelTag,
      /hidden=\{!satTopOpen\}/,
      "a panel that is always in the DOM must be HIDDEN when closed, or the block is on screen unasked"
    );
  });

  test("the block itself is still only built when it is asked for", () => {
    // The point of the door is that a 58-question math section does not parse
    // and paint fifty-eight second explanations nobody opened. Keeping the
    // panel element in the DOM must not quietly undo that.
    const src = body();
    const openGuardAt = src.indexOf("{satTopOpen ? (");
    const blockAt = src.indexOf("<SatTopExplanationBlock");
    assert.ok(blockAt > openGuardAt, "the SAT TOP block is no longer behind the open guard");
  });

  test("the way out names the panel it collapses, and that panel is always there", () => {
    const src = body();
    const button = enclosingButton(src, "EXPLANATION_CLOSE_LABEL");
    assert.match(
      button,
      /aria-controls=\{explanationPanelId\}/,
      "the way out is a disclosure and must name what it collapses"
    );
    const idAt = src.indexOf("id={explanationPanelId}");
    assert.ok(idAt > -1, "nothing in the card carries the id the way out names");
    assert.ok(
      idAt < src.indexOf("{explanationOpen ? ("),
      "the panel element is inside the guard it is meant to survive"
    );
  });
});

// ---------------------------------------------------------------------------
// 2. ONE ID PER QUESTION, ON A SCREEN THAT DRAWS UP TO FIFTY-EIGHT AT ONCE
// ---------------------------------------------------------------------------

describe("the panel ids are unique across every card on the screen", () => {
  test("both are built from the question's id, never from its position", () => {
    const src = body();
    for (const name of ["satTopPanelId", "explanationPanelId"]) {
      const line = src.match(new RegExp(`const ${name} = \`([^\`]+)\``));
      assert.ok(line, `${name} is not a template built once per card`);
      assert.match(
        line[1],
        /\$\{question\.id\}/,
        `${name} must be keyed to question.id - the table's primary key, unique across the whole bank`
      );
      assert.doesNotMatch(
        line[1],
        /\$\{question\.position\}/,
        `${name} keyed to position would repeat: every passage group on this screen numbers from 1`
      );
    }
  });

  test("the two ids cannot collide with each other", () => {
    const src = body();
    const prefix = (name: string): string =>
      (src.match(new RegExp(`const ${name} = \`([^$]*)\\$`)) ?? ["", ""])[1];
    const a = prefix("satTopPanelId");
    const b = prefix("explanationPanelId");
    assert.ok(a.length > 0 && b.length > 0, "an id built from nothing but the question id");
    assert.notEqual(a, b, "both panels on one card would answer to the same id");
  });
});

// ---------------------------------------------------------------------------
// 3. THE WAY OUT ANNOUNCES ITSELF, AND LEAVES THE STUDENT WHERE THEY WERE
// ---------------------------------------------------------------------------

describe("closing the explanation does not cost the student their place", () => {
  test("the way out reports its state, not only its changing label", () => {
    const button = enclosingButton(body(), "EXPLANATION_CLOSE_LABEL");
    assert.match(
      button,
      /aria-expanded=\{explanationOpen\}/,
      "a button that renames itself on the node that already has focus is a change " +
        "a screen reader does not reliably re-announce - aria-expanded is the one that is"
    );
  });

  test("the control the student just pressed is brought back under their eye", () => {
    const src = body();
    assert.match(
      src,
      /scrollIntoView\(/,
      "collapsing removes everything ABOVE the button: measured, it jumped 2199px at 375px " +
        "and 1438px at 1280px, ending off the top of the screen"
    );
    const effect = src.slice(src.indexOf("useEffect("), src.indexOf("}, [explanationOpen]);"));
    assert.ok(effect.length > 0, "the correction does not run when explanationOpen changes");
    assert.match(effect, /closeButtonRef/, "nothing pulls the way out back into view when it is closed");
    assert.match(
      effect,
      /block: "nearest"/,
      "the close correction must be the smallest one that works, or a button already on screen moves for nothing"
    );
  });

  test("re-opening puts the student at the TOP of the explanation, not back on the button", () => {
    // Measured at 375x812: with the button pinned at the top of the viewport,
    // re-opening inserts the whole 1073px explanation ABOVE it and the browser's
    // own scroll anchoring holds the button still - so "Show the explanation
    // again" appeared to do nothing at all. The text at the top of the screen
    // after the press was, literally, "Close explanation".
    const src = body();
    const effect = src.slice(src.indexOf("useEffect("), src.indexOf("}, [explanationOpen]);"));
    assert.match(effect, /explanationPanelRef/, "nothing brings the re-opened explanation into view");
    assert.match(
      effect,
      /block: "start"/,
      "the explanation is taller than a phone screen, and `nearest` bottom-aligns it - measured -261px"
    );
  });

  test("nothing scrolls when a card merely appears", () => {
    // A section resumes with every already-checked question mounted at once.
    // An unguarded effect would fire once per card and drag the student to the
    // last of them before they had touched anything.
    const src = body();
    const effect = src.slice(src.indexOf("useEffect("), src.indexOf("}, [explanationOpen]);"));
    assert.match(
      effect,
      /pressedRef\.current/,
      "the scroll correction must belong to a PRESS, never to a mount"
    );
    const toggle = src.slice(src.indexOf("const toggleExplanation"), src.indexOf("}, []);"));
    assert.match(toggle, /pressedRef\.current = true/, "the press does not arm the correction");
  });
});

// ---------------------------------------------------------------------------
// 4. THE INVARIANTS, RE-PINNED AGAINST THIS CHANGE
// ---------------------------------------------------------------------------

describe("nothing above was bought with something below", () => {
  test("the source paper's words are still first and never behind the SAT TOP door", () => {
    const src = body();
    assert.ok(
      src.indexOf("SOURCE_PAPER_HEADING") < src.indexOf("{t(SAT_TOP_OPEN_LABEL)}"),
      "the source paper's heading fell below the SAT TOP trigger"
    );
    assert.doesNotMatch(
      src.slice(src.indexOf("return ("), src.indexOf("SOURCE_PAPER_HEADING")),
      /satTop/i,
      "the source paper's own explanation is now gated on SAT TOP's door"
    );
  });

  test("a question with no SAT TOP row still draws nothing at all", () => {
    const src = body();
    const rowGuardAt = src.indexOf("{question.satTop ?");
    assert.ok(rowGuardAt > -1, "the row guard is gone");
    assert.ok(
      rowGuardAt < src.indexOf("id={satTopPanelId}"),
      "the panel element is drawn outside the row guard, so a question with no SAT TOP " +
        "explanation now carries an empty box and the gap above it"
    );
    assert.ok(
      rowGuardAt < src.indexOf("{t(SAT_TOP_OPEN_LABEL)}"),
      "the trigger is drawn before the row is checked for"
    );
  });

  test("the badge and its sentence still have exactly one render site", () => {
    const view = renderCode();
    assert.equal(
      [...view.matchAll(/SAT_TOP_BADGE_LABEL/g)].length,
      1,
      "the badge must have exactly one render site"
    );
    assert.equal(
      [...view.matchAll(/SAT_TOP_BADGE_NOTE/g)].length,
      1,
      "the sentence that says who did NOT write this must have exactly one render site"
    );
  });

  test("the absent-question notice is untouched by any of this", () => {
    // "a question the transcription could not supply is shown as absent" -
    // drawn from `absent`, above the passage, and nothing in the explanation
    // card can reach it.
    const view = renderCode();
    assert.match(view, /absent\.length > 0/, "the absent-question notice is gone");
    assert.match(view, /could not be read from the source paper/);
  });

  test("both controls are 44px or more, and take their colors and corners from the tokens", () => {
    const src = body();
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, "CLAUDE.md: design tokens, never raw hex in components");
    for (const marker of ["{t(SAT_TOP_OPEN_LABEL)}", "EXPLANATION_CLOSE_LABEL"]) {
      const button = enclosingButton(src, marker);
      const height = Number(/\bmin-h-(\d+)\b/.exec(button)?.[1] ?? 0);
      assert.ok(height >= 11, `${marker} is under the 44px minimum`);
      assert.match(button, /\brounded-control\b/, `${marker} has a corner of its own`);
    }
  });
});

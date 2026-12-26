import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  EXPLANATION_CLOSE_LABEL,
  EXPLANATION_REOPEN_LABEL,
  SAT_TOP_BADGE_LABEL,
  SAT_TOP_OPEN_LABEL,
  SOURCE_PAPER_HEADING,
} from "@/lib/paper-explanations";

// TWO DOORS ON THE PAST-PAPER EXPLANATION, AND THE OWNER ASKED FOR BOTH.
//
// In his own words: "after the official explanation man, that SAT TOP
// explanation should basically not get open by itself, but you gotta open it
// with clicking another button called 'Explanation by SAT TOP mentors' ... and
// at the end of the explanation there should be kinda button where it
// basically closes all of the explanation you know it will be more comfortable
// for the student to go to the next question solve it and analyze it".
//
// So the card has two controls for it:
//
//   1. THE SAT TOP DOOR. The source paper's explanation still opens the moment
//      a question is checked, exactly as it always has. SAT TOP's own block no
//      longer comes with it - it sits behind a button carrying the owner's
//      exact words, and a question with no SAT TOP row shows no button at all.
//   2. THE WAY OUT, AT THE BOTTOM. A student finishes reading at the END of the
//      explanation, which is where the control that closes the whole thing has
//      to be. One press clears both halves, so the card is back to the state it
//      was in before the answer was checked and the next question is one scroll
//      away.
//
// WHY THIS IS ASSERTED AGAINST SOURCE TEXT. PaperSectionView.tsx is a
// "use client" module and cannot be imported under --conditions=react-server,
// which is how this suite runs - the same reason and the same technique as
// tests/paper-explanations.test.ts and tests/paper-mode-phone.test.ts. The two
// labels themselves live in src/lib/paper-explanations.ts, which is pure and IS
// imported, so the words the owner dictated are executed rather than matched.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo, so the same file comes back LF in one
// checkout and CRLF in the next. Every pattern below is written against \n.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

// A file's own comments legitimately quote the owner and discuss the thing a
// test forbids, so assertions about what the code DOES run without them.
const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const withoutImports = (source: string): string =>
  source.replace(/^import[\s\S]*?from\s+"[^"]+";$/gm, "");

const VIEW_PATH = "src/components/practice/PaperSectionView.tsx";
const renderCode = (): string => withoutImports(withoutComments(read(VIEW_PATH)));

const count = (src: string, needle: string): number => src.split(needle).length - 1;

// A named function's body, sliced out by BALANCING BRACES rather than copied,
// so a copy cannot go on passing after somebody rewrites the real thing. The
// parameter list is stepped over first by balancing parentheses: these
// components take a destructured object, so the body's opening brace is not
// the first one after the name.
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
  assert.ok(open > -1, `${name} has no body`);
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

// CLAUDE.md rule 6: 44px is min-h-11, and anything taller will do.
function isTall(button: string): boolean {
  const height = /\bmin-h-(\d+)\b/.exec(button);
  return height !== null && Number(height[1]) >= 11;
}

// The JSX element that draws a given expression, back to its own `<button`.
// Used to ask what a control IS rather than where its label happens to sit.
function enclosingButton(source: string, marker: string): string {
  const at = source.indexOf(marker);
  assert.ok(at > -1, `${marker} is never drawn`);
  const opens = source.lastIndexOf("<button", at);
  assert.ok(opens > -1, `${marker} is not inside a button element`);
  return source.slice(opens, at);
}

// ---------------------------------------------------------------------------
// 1. THE WORDS ARE THE OWNER'S, TO THE LETTER
// ---------------------------------------------------------------------------

describe("the two new controls say what the owner asked them to say", () => {
  test("the SAT TOP door carries his exact label", () => {
    assert.equal(SAT_TOP_OPEN_LABEL, "Explanation by SAT TOP mentors");
  });

  test("the way out is plain English a thirteen year old reads at speed", () => {
    assert.equal(EXPLANATION_CLOSE_LABEL, "Close explanation");
    assert.match(EXPLANATION_REOPEN_LABEL, /explanation/i);
  });

  test("the labels live beside the badge's own words, in the one pure module", () => {
    // Everything this screen says about SAT TOP's explanation is in one file,
    // which is the only file a test running under --conditions=react-server can
    // import. A label typed inline in a 1,400-line client component is a label
    // that drifts from what the owner dictated with nothing to catch it.
    const lib = read("src/lib/paper-explanations.ts");
    for (const name of ["SAT_TOP_OPEN_LABEL", "EXPLANATION_CLOSE_LABEL", "EXPLANATION_REOPEN_LABEL"]) {
      assert.ok(lib.includes(`export const ${name}`), `${name} must live in src/lib/paper-explanations.ts`);
    }
    const view = renderCode();
    assert.doesNotMatch(view, /"Explanation by SAT TOP mentors"/, "the label is typed inline in the component");
    assert.doesNotMatch(view, /"Close explanation"/, "the label is typed inline in the component");
  });
});

// ---------------------------------------------------------------------------
// 2. THE SAT TOP BLOCK NO LONGER OPENS BY ITSELF
// ---------------------------------------------------------------------------

describe("SAT TOP's explanation waits to be asked for", () => {
  test("it is drawn behind a second guard, and that guard starts closed", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const blockAt = body.indexOf("<SatTopExplanationBlock");
    assert.ok(blockAt > -1, "the SAT TOP block is no longer rendered at all");
    const rowGuardAt = body.indexOf("{question.satTop ?");
    assert.ok(rowGuardAt > -1 && rowGuardAt < blockAt, "the row guard is gone from in front of the block");
    const between = body.slice(rowGuardAt, blockAt);
    assert.match(
      between,
      /\{satTopOpen \? \(/,
      "the SAT TOP block is drawn with nothing but the row in front of it - it still opens by itself"
    );
    assert.match(
      body,
      /const \[satTopOpen, setSatTopOpen\] = useState\(false\)/,
      "the SAT TOP half must start CLOSED, which is the whole of the owner's first request"
    );
  });

  test("the button that opens it is a real button a keyboard can reach", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const button = enclosingButton(body, "{t(SAT_TOP_OPEN_LABEL)}");
    assert.match(button, /type="button"/, "a div with an onClick is not keyboard-reachable");
    // CLAUDE.md rule 6. Every interactive element is at least 44x44 CSS pixels.
    assert.ok(isTall(button), "the trigger is under the 44px minimum");
    // aria-expanded is a promise that the same press closes what it opened,
    // and aria-controls names what moved. A student who never sees the box
    // gets the same disclosure a sighted student does.
    assert.match(button, /aria-expanded=\{satTopOpen\}/, "the trigger does not announce its state");
    assert.match(button, /aria-controls=/, "the trigger does not name the panel it opens");
  });

  test("the panel it names is the one the block is actually drawn in", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const controls = body.match(/aria-controls=\{([A-Za-z]+)\}/);
    assert.ok(controls, "aria-controls must name a real id, not a guess");
    const panelId = controls[1];
    const blockAt = body.indexOf("<SatTopExplanationBlock");
    const idAt = body.lastIndexOf(`id={${panelId}}`, blockAt);
    assert.ok(idAt > -1, "aria-controls points at an element that does not wrap the SAT TOP block");
  });

  test("the badge still has exactly one render site, and it is inside the block", () => {
    // Unchanged by any of this, and re-pinned here because this is the change
    // that moved the block: a badge drawn on the trigger would put SAT TOP's
    // name over a closed door with the source paper's words underneath it.
    const view = renderCode();
    assert.equal([...view.matchAll(/SAT_TOP_BADGE_LABEL/g)].length, 1, "the badge must have exactly one render site");
    const block = functionBody(view, "SatTopExplanationBlock");
    assert.ok(block.includes("SAT_TOP_BADGE_LABEL"), "the badge belongs to the SAT TOP block");
    assert.ok(block.includes("SAT_TOP_BADGE_NOTE"), "the badge's sentence goes with it");
    assert.match(SAT_TOP_BADGE_LABEL, /SAT TOP/);
  });
});

// ---------------------------------------------------------------------------
// 3. NO SAT TOP ROW, NO BUTTON - NOT A DISABLED ONE, NOT AN EMPTY ONE
// ---------------------------------------------------------------------------

describe("a question with no SAT TOP explanation shows no trigger at all", () => {
  test("the trigger is inside the one guard that asks whether a row exists", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const rowGuardAt = body.indexOf("{question.satTop ?");
    const labelAt = body.indexOf("{t(SAT_TOP_OPEN_LABEL)}");
    assert.ok(rowGuardAt > -1 && labelAt > rowGuardAt, "the trigger is drawn before the row is checked for");
    assert.equal(
      count(body, "question.satTop"),
      2,
      "the row must be named exactly twice - once to guard, once to hand to the block"
    );
  });

  test("the guard's empty branch draws nothing whatsoever", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const guarded = body.slice(body.indexOf("{question.satTop ?"));
    const emptyBranch = guarded.indexOf(") : null}");
    assert.ok(emptyBranch > -1, "the SAT TOP guard's empty branch is no longer null");
    assert.ok(
      guarded.indexOf("{t(SAT_TOP_OPEN_LABEL)}") < emptyBranch,
      "the trigger is drawn outside the guard, so a question with no row still prints it"
    );
  });

  test("the trigger is never merely disabled", () => {
    // A greyed-out button is a promise of something that does not exist. Most
    // stored rows still have no SAT TOP explanation, so this is the ordinary
    // case rather than an edge one.
    const body = functionBody(renderCode(), "PaperExplanation");
    const button = enclosingButton(body, "{t(SAT_TOP_OPEN_LABEL)}");
    assert.doesNotMatch(button, /disabled/, "a disabled trigger is a door that opens onto nothing");
  });
});

// ---------------------------------------------------------------------------
// 4. THE WAY OUT, AT THE END, CLEARING BOTH HALVES
// ---------------------------------------------------------------------------

describe("one control at the bottom closes the whole explanation", () => {
  test("it is the last thing in the card, after everything a student reads", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const closeAt = body.indexOf("EXPLANATION_CLOSE_LABEL");
    assert.ok(closeAt > -1, "nothing closes the explanation");
    assert.ok(
      closeAt > body.indexOf("<SatTopExplanationBlock"),
      "the way out sits above the SAT TOP block, which is not where a student finishes reading"
    );
    assert.ok(
      closeAt > body.indexOf("__html: question.rationaleHtml"),
      "the way out sits above the source paper's own words"
    );
  });

  test("it is a real button at 44px or more, like every other control on this screen", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const button = enclosingButton(body, "EXPLANATION_CLOSE_LABEL");
    assert.match(button, /type="button"/);
    assert.ok(isTall(button), "the way out is under the 44px minimum");
  });

  test("one press clears BOTH halves, never just SAT TOP's", () => {
    // "it basically closes all of the explanation". A press that left the
    // source paper's block standing would be the owner's request half done,
    // and re-opening would land a student in the middle of SAT TOP's words
    // with no attribution above them.
    const body = functionBody(renderCode(), "PaperExplanation");
    const at = body.indexOf("const toggleExplanation");
    assert.ok(at > -1, "the two states are cleared in more than one place");
    const fn = body.slice(at, body.indexOf("}, []);", at));
    assert.match(fn, /setSatTopOpen\(false\)/, "closing leaves SAT TOP's half open underneath");
    assert.match(fn, /setExplanationOpen\(/, "closing does not close the explanation");
  });

  test("closing returns the card to the state it had before it was checked", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    assert.match(
      body,
      /const \[explanationOpen, setExplanationOpen\] = useState\(true\)/,
      "checking a question must still open the source paper's explanation by itself"
    );
    // Everything a student reads is behind the one state, so a closed card
    // draws the card and nothing else.
    const guardAt = body.indexOf("{explanationOpen ? (");
    assert.ok(guardAt > -1, "the explanation is not a single guarded expression");
    assert.ok(guardAt < body.indexOf("SOURCE_PAPER_HEADING"), "the source paper's block is not inside the guard");
    assert.ok(guardAt < body.indexOf("<SatTopExplanationBlock"), "the SAT TOP block is not inside the guard");
  });

  test("the way out is also the way back in, so nothing is lost by a mis-tap", () => {
    // Same button, same DOM node, so a keyboard user's focus is still on it
    // after the press instead of having fallen back to the top of the page.
    const body = functionBody(renderCode(), "PaperExplanation");
    assert.match(
      body,
      /\{explanationOpen \? t\(EXPLANATION_CLOSE_LABEL\) : t\(EXPLANATION_REOPEN_LABEL\)\}/,
      "a closed explanation must offer a way back - the correct answer lives inside it"
    );
    // It comes after the panel's own closing tag.
    assert.match(
      body,
      /\) : null\}\s*<\/div>[\s{}]*<button\s+ref=\{closeButtonRef\}/,
      "the way out must sit outside the panel it controls, or it disappears with the text"
    );
  });
});

// ---------------------------------------------------------------------------
// 5. NOTHING THE SOURCE PAPER WROTE MOVED
// ---------------------------------------------------------------------------

describe("the source paper's explanation is untouched by any of it", () => {
  test("it still comes first, and the SAT TOP door comes after it", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const heading = body.indexOf("SOURCE_PAPER_HEADING");
    const door = body.indexOf("{t(SAT_TOP_OPEN_LABEL)}");
    const block = body.indexOf("<SatTopExplanationBlock");
    assert.ok(heading > -1, "the source paper's heading is gone");
    assert.ok(door > heading, "the SAT TOP door is drawn above the source paper's own words");
    assert.ok(block > door, "the SAT TOP block is drawn above its own door");
    assert.match(SOURCE_PAPER_HEADING, /source paper/i);
  });

  test("it is still drawn whether or not SAT TOP wrote anything", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    const drawn = body.slice(body.indexOf("return ("));
    const officialAt = drawn.indexOf("__html: question.rationaleHtml");
    assert.ok(officialAt > -1, "the whole source rationale is no longer rendered on the unparsed branch");
    // Drawn whenever the parser could not split it, and SAT TOP's half is not
    // named anywhere in front of it.
    assert.match(
      drawn,
      /\) : \(\s*<div\s+className="[^"]*"\s+dangerouslySetInnerHTML=\{\{ __html: question\.rationaleHtml \}\}/
    );
    assert.doesNotMatch(
      drawn.slice(0, officialAt),
      /satTop/i,
      "a SAT TOP row can now take the source paper's words off the screen"
    );
  });

  test("the new controls use design tokens, never a raw hex", () => {
    const body = functionBody(renderCode(), "PaperExplanation");
    assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, "CLAUDE.md: design tokens, never raw hex in components");
    // The corner is a token too, so every control changes together.
    for (const marker of ["{t(SAT_TOP_OPEN_LABEL)}", "EXPLANATION_CLOSE_LABEL"]) {
      assert.match(enclosingButton(body, marker), /\brounded-control\b/, `${marker} has a corner of its own`);
    }
  });
});

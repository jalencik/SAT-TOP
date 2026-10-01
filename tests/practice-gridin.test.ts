import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// A WRONG TYPED-IN ANSWER PRODUCED NOTHING AT ALL.
//
// The student types 3/4 into a grid-in, presses Check, and the screen does not
// move. No "Not quite". No explanation. No error. The natural reading is that
// the button is broken, so they press it again - and again nothing happens.
// All 407 student-produced-response questions behaved this way.
//
// It came out of a fix that was itself right. `checked` used to latch on a
// miss, which killed the Check button for that question for ever (handleCheck
// opens with `if (checked) return`, and a grid-in has no option to re-pick that
// would reset it). So the grid-in branch stopped latching on a miss, leaving
// the box open and the answer undisclosed - both correct.
//
// The damage is that `checked` was carrying TWO meanings at once:
//
//   "this question has settled"     - locks the input, discloses the answer
//   "there is a verdict to show"    - the banner, and the explanation
//
// and every piece of feedback was gated on the first. Splitting them is the
// whole fix: `attempted` says a verdict exists, `checked` still says settled.
//
// Asserted from source text with comments stripped: QuestionScreen is a client
// component and cannot be imported under the react-server condition the test
// runner uses. This is the house pattern - see tests/flows.test.ts and
// tests/practice-page.test.ts, which already pin the two halves of the earlier
// grid-in fix this one sits on top of.

const ROOT = path.resolve(__dirname, "..");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const screen = stripComments(
  readFileSync(path.join(ROOT, "src/components/practice/QuestionScreen.tsx"), "utf8")
);

// Which flag decides whether a block renders: the LAST `{flag && (` opened
// before it. Reading the gate rather than searching the whole file for a
// string means these tests point at the block that was actually broken, not at
// any line that happens to mention the same word.
function gateBefore(needle: string): string {
  const at = screen.indexOf(needle);
  assert.notEqual(at, -1, `expected to find ${needle} in QuestionScreen`);
  const gates = [...screen.slice(0, at).matchAll(/\{(checked|attempted) && \(/g)];
  assert.ok(gates.length > 0, `no render gate found before ${needle}`);
  return gates[gates.length - 1][1];
}

// The grid-in half of handleCheck: everything from the function down to the
// `} else {` that starts the multiple-choice path.
function sprBranch(): string {
  const fn = screen.slice(screen.indexOf("async function handleCheck"));
  const body = fn.slice(0, fn.indexOf("\n  function clearQuestionView"));
  const split = body.indexOf("} else {");
  assert.notEqual(split, -1, "handleCheck no longer has a grid-in branch to read");
  return body.slice(0, split);
}

describe("a wrong grid-in answer says so", () => {
  test("pressing Check records that an attempt happened, right or wrong", () => {
    // The one line that separates the two meanings. `checked` stays gated on
    // being right - that is the earlier fix, and the test below guards it -
    // while `attempted` is set either way, because a miss has just as much to
    // say to the student as a hit does.
    // Its own useState, beside `checked` and not derived from it. It starts
    // from the page's seed now, by the rule `checked` starts by: a verdict only
    // for a stored CORRECT answer, so a question re-opened with a wrong one
    // loads with no banner until the student presses Check
    // (tests/practice-core-seed.test.ts pins that the two match).
    const declared = screen.match(/const \[attempted, setAttempted\] = useState\(([^\n]*)\);/);
    assert.ok(declared, "there is no separate flag for 'an answer has been checked'");
    assert.match(
      screen,
      /const \[checked, setChecked\] = useState\(/,
      "the settled flag is gone, so the two meanings are one again"
    );
    assert.match(
      declared[1],
      /^(false|\(\) => seed\?\.attempt\.isCorrect === true)$/,
      "attempted starts from something other than 'no verdict' or 'the stored answer was correct'"
    );
    assert.doesNotMatch(declared[1], /\bchecked\b/, "attempted is derived from checked again");
    const spr = sprBranch();
    assert.match(
      spr,
      /setAttempted\(true\)/,
      "a wrong grid-in leaves the screen with no record that Check was ever pressed"
    );
    assert.match(
      spr,
      /setChecked\(isCorrect\)/,
      "the grid-in branch must still latch only when the answer is right"
    );
  });

  test("the verdict banner is driven by the attempt, not by the latch", () => {
    // This is the "nothing happens" the student sees. The banner carries both
    // verdicts - "Correct" and "Not quite - pick another answer and check
    // again" - so gating it on the settled flag means the miss half could
    // never appear for a grid-in.
    assert.equal(
      gateBefore("Not quite"),
      "attempted",
      "the wrong-answer banner is still gated on the flag a miss never sets"
    );
  });

  test("the explanation opens after a miss, on a phone and on a desktop", () => {
    // Three separate doors to the same rationale, and all three were shut:
    // the phone-only button under the answer, the panel it opens, and the
    // Explanation control in the action bar. The rationale is the product -
    // CLAUDE.md: official rationales exist for 100% of questions, show them -
    // and a student who got it wrong is the one who needs it.
    assert.equal(
      gateBefore("View explanation"),
      "attempted",
      "the phone-only View explanation button is still hidden after a miss"
    );
    assert.equal(
      gateBefore("<ExplanationPanel"),
      "attempted",
      "the explanation panel is still not mounted after a miss"
    );
    assert.match(
      screen,
      /explanationDisabled=\{!attempted\}/,
      "the action bar's Explanation button is still dead after a miss"
    );
    assert.doesNotMatch(
      screen,
      /explanationDisabled=\{!checked\}/,
      "the action bar's Explanation button is still gated on the settled flag"
    );
  });
});

// THE HALF THAT WAS ALREADY RIGHT, AND MUST STAY RIGHT.
//
// These held before the split and hold after it. They are here because the
// obvious way to "make feedback appear after a miss" is to let `checked` latch
// again, which would hand the answer over and close the box - undoing the fix
// this one is built on top of (see tests/practice-page.test.ts, "Check stays
// usable after a wrong grid-in"). Anything that moves one of these has moved
// the wrong flag.
describe("a wrong grid-in still gives nothing away", () => {
  test("the input stays open and the correct value stays hidden", () => {
    // QuestionBody puts `disabled={locked}` on the answer box and hides the
    // Check button entirely while locked, so this prop is literally whether the
    // student may keep working. Both stay on `checked`, which a miss never
    // sets.
    assert.match(
      screen,
      /locked=\{checked && answeredCorrectly\}/,
      "locking the answer box must stay on the settled flag"
    );
    assert.match(
      screen,
      /revealAnswer=\{checked && revealCorrect \? question\.correctAnswer : null\}/,
      "disclosure must stay on the settled flag"
    );
    assert.doesNotMatch(screen, /locked=\{attempted/);
    assert.doesNotMatch(screen, /revealAnswer=\{attempted/);
  });

  test("the verdict itself is still computed from the settled flag", () => {
    // This is what stops a question re-opened from Mistakes congratulating a
    // student for typing the right answer into a box whose value was never
    // sent to the server. `attempted` decides whether the banner is on screen;
    // `checked` still decides what it says.
    assert.match(screen, /const answeredCorrectly =\s*\n\s*checked &&/);
  });

  test("Try again is still offered only to a student who got it right", () => {
    const banner = screen.slice(screen.indexOf("Not quite"));
    const card = banner.slice(0, banner.indexOf("</div>"));
    assert.match(card, /\{answeredCorrectly && \(/, "the retry button lost its condition");
    assert.match(card, /Try again/);
  });

  test("a verdict never outlives the answer it was about", () => {
    // Three places clear it, and each one destroys the answer the banner would
    // otherwise still be judging: a different multiple-choice pick, the Try
    // again button emptying the box, and moving to another question.
    for (const fn of ["handlePick", "handleTryAgain", "clearQuestionView"]) {
      const at = screen.indexOf(`function ${fn}(`);
      assert.notEqual(at, -1, `expected ${fn} to exist`);
      const body = screen.slice(at, at + 900);
      assert.match(body, /setAttempted\(false\)/, `${fn} leaves a stale verdict on screen`);
    }
  });
});

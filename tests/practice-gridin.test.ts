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
  readFileSync(path.join(ROOT, "src/components/practice/QuestionScreen.tsx"), "utf8").replace(/\r\n/g, "\n")
);

// Every block that one of the two flags switches on, `{flag && ( ... )`, cut at
// its own closing bracket. "The last gate before this line" is not enough: the
// line can stand after the end of that block.
const gated = [...screen.matchAll(/\{(checked|attempted) && \(/g)].map((found) => {
  const open = found.index + found[0].length - 1;
  let depth = 0;
  for (let i = open; i < screen.length; i += 1) {
    if (screen[i] === "(") depth += 1;
    else if (screen[i] === ")" && --depth === 0) return { flag: found[1], block: screen.slice(open, i + 1) };
  }
  throw new Error(`the block behind ${found[0]} never closes`);
});

// The block that holds `needle`, which has to stand under exactly one flag.
function gateAround(needle: string): { flag: string; block: string } {
  const around = gated.filter(({ block }) => block.includes(needle));
  assert.equal(around.length, 1, `expected one gate around ${needle}, found ${around.length}`);
  return around[0];
}

// One function, cut at its own closing brace, which stands two spaces in.
function fn(name: string): string {
  const at = screen.search(new RegExp(`(async )?function ${name}\\(`));
  assert.notEqual(at, -1, `expected ${name} to exist`);
  return screen.slice(at, screen.indexOf("\n  }\n", at));
}

// The grid-in half of handleCheck: everything from the function down to the
// `} else {` that starts the multiple-choice path.
function sprBranch(): string {
  const body = fn("handleCheck");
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

  test("the verdict is driven by the attempt, not by the latch", () => {
    // This is the "nothing happens" the student sees. The row over the buttons
    // carries both verdicts, "Correct" and "Not quite", so gating it on the
    // settled flag means the miss half could never appear for a grid-in.
    const { flag, block } = gateAround('t("Not quite")}');
    assert.equal(flag, "attempted", "the wrong-answer verdict is gated on the flag a miss never sets");
    assert.match(block, /\{answeredCorrectly \? t\("Correct"\) : t\("Not quite"\)\}/);
  });

  test("a screen reader hears it, and hears what to do with a typed answer", () => {
    // The live region is on the page before there is anything to say, or it is
    // not read out. A grid-in has nothing to pick, so it says "try".
    const region = screen.match(/<p role="status" className="sr-only">\s*\{attempted\s*\?([\s\S]*?)<\/p>/);
    assert.ok(region, "the verdict is not announced after a miss");
    assert.match(region[1], /questionType === "spr"\s*\?\s*t\("Not quite\. Try another answer and check again\."\)/);
    assert.ok(!gated.some(({ block }) => block.includes(region[0])), "the live region arrives with its words");
  });

  test("the explanation opens after a miss, on a phone and on a desktop", () => {
    // Two doors to the same rationale: the Explanation button beside the
    // verdict, and the panel it opens. The rationale is the product -
    // CLAUDE.md: official rationales exist for 100% of questions, show them -
    // and a student who got it wrong is the one who needs it.
    const door = gateAround("setExplanationExpanded((v) => !v)");
    assert.equal(door.flag, "attempted", "the Explanation button is hidden after a miss");
    const at = door.block.indexOf("setExplanationExpanded((v) => !v)");
    const button = door.block.slice(door.block.lastIndexOf("<button", at), door.block.indexOf("</button>", at));
    assert.match(button, />\s*\{t\("Explanation"\)\}\s*$/);
    assert.doesNotMatch(button, /disabled/);
    assert.doesNotMatch(button, /\bhidden\b/, "the button is missing at some width, and it is the only one");
    assert.match(button, /\bmin-h-11\b/, "CLAUDE.md #6: still a 44px target");
    // Not inside the part that only a right answer shows.
    const onlyRight = door.block.slice(door.block.indexOf("{answeredCorrectly && ("));
    assert.ok(onlyRight.indexOf(")}") < onlyRight.indexOf("setExplanationExpanded"));

    assert.equal(
      gateAround("<ExplanationPanel").flag,
      "attempted",
      "the explanation panel is not mounted after a miss"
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
    const { block } = gateAround('t("Not quite")}');
    const again = block.match(/\{answeredCorrectly && \(([\s\S]*?)\)\}/);
    assert.ok(again, "the retry button lost its condition");
    assert.match(again[1], /onClick=\{handleTryAgain\}/);
    assert.match(again[1], /Try again/);
    assert.equal((screen.match(/onClick=\{handleTryAgain\}/g) ?? []).length, 1);
  });

  test("a verdict never outlives the answer it was about", () => {
    // Four places clear it, and each one takes away the answer the verdict
    // would otherwise still be judging: a different multiple-choice pick, the
    // Try again button emptying the box, moving to another question, and typing
    // in the box again.
    for (const name of ["handlePick", "handleTryAgain", "clearQuestionView"]) {
      assert.match(fn(name), /setAttempted\(false\)/, `${name} leaves a stale verdict on screen`);
    }
    const typing = screen.slice(screen.indexOf("onSprChange={(next) => {"));
    assert.match(
      typing.slice(0, typing.indexOf("}}")),
      /setAttempted\(false\)/,
      "typing leaves the verdict on the answer before it"
    );
  });
});

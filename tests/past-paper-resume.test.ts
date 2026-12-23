import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SHOWN_AFTER_MS, failedPaperSave, wasChecked, wasShown } from "../src/lib/past-paper-save";

// COMING BACK TO A PAST PAPER MUST NOT MARK IT FOR YOU.
//
// A printed Reading test is meant to be worked the printed way: read the
// passage, mark all ten questions, then check them. Every pick is saved the
// instant it is made (CLAUDE.md rule 5), and a bare pick writes is_correct
// too - the server judges it whether or not the student asked. So is_correct
// on its own cannot tell "I checked this and got it wrong" apart from "I
// marked this and have not looked yet". checked_at is what separates them,
// which is the entire reason migration 20260907120000 exists, and
// past-papers.ts surfaces it as `revealed`.
//
// The runner had that guard on one resume branch and not the other. A student
// who marked a whole passage, closed the tab and came back found every
// question they had got WRONG already judged for them: the red "Not quite -
// try another" badge, their option struck through, and the "Show the answer
// and explanation" door open - on questions they had never checked. The
// questions they got right resumed correctly, untouched, which is what made
// the asymmetry so easy to miss in review and so loud for the student: the
// screen was quietly telling them which answers to go back and change.
//
// PastPaperRunner is a client component and cannot be imported under
// `node --conditions=react-server`, so this test does what tests/copy.test.ts
// does and reads the SOURCE - but it goes one step further than a text match:
// it lifts the resume block out of the file and RUNS it against fixture
// attempts, so what is asserted below is the state a resumed question would
// actually be in, not merely which words appear near it.

const ROOT = path.resolve(__dirname, "..");
const RUNNER = "src/components/practice/PastPaperRunner.tsx";

function runnerSource(): string {
  return readFileSync(path.join(ROOT, RUNNER), "utf8");
}

// The block that turns one saved attempt into one question's on-screen state:
// from `const shownBefore` down to the end of the `map[q.id] = { ... }` it
// builds. Sliced rather than copied, because a copy would keep passing after
// somebody changed the real thing.
function resumeBlock(): string {
  const src = runnerSource();
  const start = src.indexOf("const shownBefore");
  assert.ok(start > -1, "the resume block has moved or been renamed");
  const objectEnd = src.indexOf("gaveUp:", start);
  assert.ok(objectEnd > start, "the per-question state object no longer ends with gaveUp");
  const close = src.indexOf("};", objectEnd);
  assert.ok(close > objectEnd, "could not find the end of the per-question state object");
  return src.slice(start, close + 2);
}

type Attempt = { selectedChoice: string | null; isCorrect: boolean | null; revealed: boolean; shown?: boolean };
type Resumed = {
  selectedChoice: string | null;
  isCorrect: boolean | null;
  serverCorrect: boolean | null;
  checked: boolean;
  wrongChoices: string[];
  gaveUp: boolean;
};

// The two bits of TypeScript that plain JS cannot parse: the non-null
// assertions (`a!.selectedChoice`) and one `as string`. Both are assertions to
// the compiler and nothing at runtime, so dropping them changes no behaviour.
// Anything ELSE TypeScript-only that appears in this block will make
// `new Function` throw a SyntaxError, which is a loud failure rather than a
// silent pass - deliberately.
function resume(a: Attempt | undefined): Resumed {
  const js = resumeBlock().replace(/!\./g, ".").replace(/ as string/g, "");
  const build = new Function("a", "q", "map", `${js}\nreturn map[q.id];`) as (
    attempt: Attempt | undefined,
    question: { id: string },
    map: Record<string, Resumed>
  ) => Resumed;
  return build(a, { id: "q1" }, {});
}

describe("resuming a past paper never judges an answer the student did not check", () => {
  test("a wrong pick that was never checked comes back unjudged", () => {
    // THE DEFECT. Marked B, wrong, never pressed Check. Nothing on this
    // question may say so.
    const state = resume({ selectedChoice: "B", isCorrect: false, revealed: false });
    assert.equal(state.isCorrect, null, "the screen was told this answer is wrong");
    assert.deepEqual(
      state.wrongChoices,
      [],
      "their option comes back struck through, which says which answer to change"
    );
    assert.equal(state.checked, false, "the question is locked or explained without being asked");
    // And their work is not thrown away either: the answer they gave is still
    // in the list when they return, exactly as an unchecked CORRECT pick is.
    assert.equal(state.selectedChoice, "B", "the student's own answer was lost on resume");
  });

  test("a right pick that was never checked comes back unjudged too", () => {
    // The branch that already had the guard. Asserted here so the pair is
    // tested as a pair - if a later change fixes one and breaks the other, the
    // asymmetry is caught from whichever side it appears on.
    const state = resume({ selectedChoice: "C", isCorrect: true, revealed: false });
    assert.equal(state.isCorrect, null);
    assert.equal(state.checked, false);
    assert.equal(state.selectedChoice, "C");
    assert.deepEqual(state.wrongChoices, []);
  });

  test("both unchecked picks resume the same way, whatever the server thinks", () => {
    // The asymmetry stated directly: to a student who has not checked
    // anything, a right answer and a wrong answer must be indistinguishable.
    const right = resume({ selectedChoice: "A", isCorrect: true, revealed: false });
    const wrong = resume({ selectedChoice: "A", isCorrect: false, revealed: false });
    assert.equal(right.isCorrect, wrong.isCorrect);
    assert.equal(right.checked, wrong.checked);
    assert.equal(right.gaveUp, wrong.gaveUp);
    assert.deepEqual(right.wrongChoices, wrong.wrongChoices);
    assert.equal(right.selectedChoice, wrong.selectedChoice);
  });

  test("the section score still counts an unchecked answer", () => {
    // Nothing is lost by refusing to judge on screen: serverCorrect keeps the
    // real verdict, and it is what the end-of-section raw score reads. This is
    // the assertion that stops the disclosure being "fixed" by throwing the
    // verdict away.
    assert.equal(resume({ selectedChoice: "B", isCorrect: true, revealed: false }).serverCorrect, true);
    assert.equal(resume({ selectedChoice: "B", isCorrect: false, revealed: false }).serverCorrect, false);
  });
});

describe("resuming a past paper still restores what the student did ask for", () => {
  test("checked and wrong: the option comes back struck and the question stays open", () => {
    const state = resume({ selectedChoice: "D", isCorrect: false, revealed: true });
    assert.equal(state.isCorrect, false);
    assert.deepEqual(state.wrongChoices, ["D"]);
    // No option is selected: a struck-out miss leaves the board open for
    // another attempt, which is handleCheck's own wrong branch.
    assert.equal(state.selectedChoice, null);
    assert.equal(state.checked, false);
  });

  test("checked and right: solved, revealed, locked", () => {
    const state = resume({ selectedChoice: "A", isCorrect: true, revealed: true });
    assert.equal(state.isCorrect, true);
    assert.equal(state.selectedChoice, "A");
    assert.equal(state.checked, true);
  });

  test("a question never touched resumes blank", () => {
    const state = resume(undefined);
    assert.equal(state.selectedChoice, null);
    assert.equal(state.isCorrect, null);
    assert.equal(state.serverCorrect, null);
    assert.equal(state.checked, false);
    assert.deepEqual(state.wrongChoices, []);
  });
});

describe("both resume branches are gated on checked_at, not on is_correct", () => {
  // The structural half. The behavioural tests above would pass if a future
  // change reproduced the same outcomes by some other route; these two pin the
  // actual rule, because `revealed` IS checked_at (past-papers.ts) and it is
  // the only field that can tell a pick from a check.
  function branch(name: string): string {
    const block = resumeBlock();
    const start = block.indexOf(`const ${name}`);
    assert.ok(start > -1, `the ${name} branch has been renamed`);
    const end = block.indexOf(";", start);
    return block.slice(start, end);
  }

  test("solvedBefore reads revealed", () => {
    assert.match(branch("solvedBefore"), /\brevealed\b/);
  });

  test("missedBefore reads revealed", () => {
    // This is the one that was missing. `revealed` appeared exactly ONCE in
    // the whole file, on the branch above.
    assert.match(branch("missedBefore"), /\brevealed\b/);
  });
});

// P3: a right pick checked while its save was still on the way, and then lost,
// stayed locked as "Correct" over a note telling the student to choose again.
describe("a checked answer that did not arrive can be sent again, and is not opened for guessing", () => {
  const src = runnerSource();
  const view = readFileSync(path.join(ROOT, "src/components/practice/PaperSectionView.tsx"), "utf8");
  const fn = (name: string) => {
    const from = src.slice(src.indexOf(`function ${name}(`));
    return from.slice(0, from.indexOf("\n  }\n"));
  };

  test("only the save that still matters is spoken of", () => {
    const pick = { kind: "pick" as const, tap: 2, latestTap: 2, checkedTap: undefined };
    assert.equal(failedPaperSave(pick), "choose-again");
    assert.equal(failedPaperSave({ ...pick, checkedTap: 1 }), "choose-again", "Check was pressed on an older tap");
    assert.equal(failedPaperSave({ ...pick, checkedTap: 2 }), "ignore", "Check's own save decides");
    assert.equal(failedPaperSave({ ...pick, latestTap: 3 }), "ignore", "a lost tap cleared the newer one");
    assert.equal(failedPaperSave({ ...pick, kind: "check", checkedTap: 2 }), "send-again");
    assert.equal(failedPaperSave({ ...pick, kind: "check", checkedTap: 2, latestTap: 3 }), "ignore");
    // An answer from an earlier visit, checked without a tap on this one.
    assert.equal(failedPaperSave({ kind: "check", tap: 0, latestTap: 0, checkedTap: 0 }), "send-again");
  });

  test("a lost pick asks the rule before it leaves the screen", () => {
    const lost = fn("handlePick").slice(fn("handlePick").indexOf("} catch {"));
    assert.match(lost, /failedPaperSave\(\{ kind: "pick", tap/);
    assert.match(lost, /=== "choose-again"\) \{\s*updateState\(id, \{ selectedChoice: null, saveFailed: true \}\)/);
  });

  test("Check's own save has an ending too, and never reopens the question", () => {
    assert.match(fn("handleCheck"), /void sendCheck\(id, st\.selectedChoice\)/);
    const send = fn("sendCheck");
    const lost = send.slice(send.indexOf("} catch {"));
    assert.match(lost, /failedPaperSave\(\{ kind: "check", tap/);
    assert.match(lost, /saveFailed: true, unsent: \{ choice, sending: false \}/);
    assert.doesNotMatch(lost, /checked: false|isCorrect:/, "unlocking lets the student guess");
  });

  test("the result counts it only once the server has it", () => {
    const lost = fn("handlePick").slice(fn("handlePick").indexOf("} catch {"));
    assert.match(lost, /serverCorrect: null/, "a right answer the server never got was counted");
    assert.match(fn("sendCheck"), /serverCorrect: isCorrect/);
  });

  test("the note offers the one thing that can be done", () => {
    assert.match(view, /That answer did not save\. Check your connection and send it again\./);
    assert.match(view, /onClick=\{\(\) => onSendAgain\(q\.id\)\}/);
    assert.match(view, /That answer did not save\. Check your connection and choose again\./);
    assert.match(view, /That answer did not save\. Check your connection and press Check again\./);
  });
});

// D10: a question checked and missed kept its mark when another option was
// picked, so that new pick came back judged on the next visit, unasked.
describe("a new pick after a missed check comes back unchecked", () => {
  const CHECKED = "2026-12-20T10:00:00.120+00:00";

  test("an answer is checked only if the student asked after giving it", () => {
    assert.equal(wasChecked(CHECKED, CHECKED), true, "Check saves both times as one moment");
    // Rows from before that: the two times were read one after the other.
    assert.equal(wasChecked(CHECKED, "2026-12-20T10:00:00.121+00:00"), true);
    assert.equal(wasChecked("2026-12-20T10:00:09.000+00:00", CHECKED), false, "the new pick was never checked");
    assert.equal(wasChecked(CHECKED, null), false);
    assert.equal(wasChecked("2026-12-20T15:00:00.120+05:00", CHECKED), true, "compared as text, not as moments");
  });

  const writer = readFileSync(path.join(ROOT, "src/lib/past-papers-answer.ts"), "utf8");
  const reader = readFileSync(path.join(ROOT, "src/lib/past-papers.ts"), "utf8");

  test("Check saves the answer and the asking as one moment", () => {
    assert.match(writer, /const now = new Date\(\)\.toISOString\(\);/);
    assert.match(writer, /answered_at: now,/);
    assert.match(writer, /\.\.\.\(revealed \? \{ checked_at: now \} : \{\}\)/);
  });

  test("the next visit asks the rule", () => {
    assert.match(reader, /revealed: wasChecked\(row\.answered_at, row\.checked_at\)/);
  });

  test("leaving the box after a check does not save the same number again as an unchecked one", () => {
    const save = runnerSource().slice(runnerSource().indexOf("function saveAnswer("));
    assert.match(save.slice(0, save.indexOf("\n  }\n")), /existing\.value === `\$\{value\}::true`/);
  });
});

// P8: "Show the answer" was kept on the screen only. After a reload the
// question was open again, its explanation shut, and the result card gone.
describe("an answer the student asked to see is still shown after a reload", () => {
  const ANSWERED = "2026-12-20T10:00:00.120+00:00";
  const later = (ms: number) => new Date(Date.parse(ANSWERED) + ms).toISOString();

  test("asking well after the answer, without a new one, is Show the answer", () => {
    assert.equal(wasShown(ANSWERED, later(SHOWN_AFTER_MS)), true);
    assert.equal(wasShown(ANSWERED, later(3_600_000)), true);
    // Check saves both as one moment; older rows are a millisecond or so apart.
    assert.equal(wasShown(ANSWERED, ANSWERED), false);
    assert.equal(wasShown(ANSWERED, later(5)), false);
    assert.equal(wasShown(ANSWERED, null), false);
    assert.equal(wasShown(later(60_000), later(SHOWN_AFTER_MS)), false, "a newer pick is a new start");
  });

  test("it comes back shown: the miss struck, the explanation open, nothing left to press", () => {
    const state = resume({ selectedChoice: "D", isCorrect: false, revealed: true, shown: true });
    assert.equal(state.gaveUp, true);
    assert.equal(state.checked, true, "the result card waits for this question for ever");
    assert.equal(state.isCorrect, false);
    assert.deepEqual(state.wrongChoices, ["D"]);
  });

  test("and never as an answer the student worked out", () => {
    // Picked the right one, did not check it, and asked to see it.
    const state = resume({ selectedChoice: "B", isCorrect: true, revealed: true, shown: true });
    assert.equal(state.gaveUp, true);
    assert.notEqual(state.isCorrect, true, "it says Correct over an answer that was shown");
    assert.equal(state.selectedChoice, "B");
    assert.equal(state.serverCorrect, true);
  });

  test("a miss that was only checked stays open", () => {
    const state = resume({ selectedChoice: "D", isCorrect: false, revealed: true, shown: false });
    assert.equal(state.gaveUp, false);
    assert.equal(state.checked, false);
  });

  const writer = readFileSync(path.join(ROOT, "src/lib/past-papers-answer.ts"), "utf8");
  const mark = writer.slice(writer.indexOf("export async function markPastPaperAnswerShown("));

  test("showing it saves the asking and leaves the answer alone", () => {
    assert.match(mark, /const userId = await getCurrentUserId\(\);/);
    assert.match(mark, /\.eq\("user_id", userId\)/);
    assert.match(mark, /Date\.now\(\) \+ SHOWN_AFTER_MS/);
    assert.doesNotMatch(mark, /selected_choice|is_correct|answered_at/);
  });

  test("it is sent when the button is pressed, and a failure can be sent again", () => {
    const src = runnerSource();
    const show = src.slice(src.indexOf("function showAnswer("));
    assert.match(show.slice(0, show.indexOf("\n  }\n")), /void sendShown\(id\)/);
    const send = src.slice(src.indexOf("async function sendShown("));
    assert.match(send.slice(0, send.indexOf("\n  }\n")), /saveFailed: !saved, unsent \}/);
    const again = src.slice(src.indexOf("function sendAgain("));
    assert.match(again.slice(0, again.indexOf("\n  }\n")), /gaveUp\) void sendShown\(id\)/);
  });
});

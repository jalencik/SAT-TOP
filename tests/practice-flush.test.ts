import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// LEAVING A MISSED GRID-IN MUST NOT COUNT AS MISSING IT AGAIN.
//
// A student opens a grid-in they got wrong last week from the Mistakes list,
// reads it, decides to come back to it, and pages on without touching the
// answer box. Their old wrong answer is still sitting in that box, because the
// screen deliberately loads it there. The "save the answer on the way out"
// path then submitted that same wrong answer to the server all over again -
// and submitAnswer adds 1 to wrong_count on every wrong submission (see
// wrongCountPatch in src/lib/practice-session.ts). Paging through a
// 50-question Mistakes sitting therefore charged the student a fresh miss on
// every question, for doing nothing but looking. They are shown that number:
// it is the "missed N times" chip on the Mistakes list (MissedCountChip in
// src/components/practice/QuestionChips.tsx), so the backlog they came to
// clear visibly grew while they worked through it.
//
// The screen's only defence was the `checked` guard at the top of
// flushPendingAnswer, whose comment said `checked` is also what a question
// loaded already-answered starts as. That was true once. It stopped being true
// when the loader was tightened to `setChecked(attempt.isCorrect === true)` -
// deliberately, so that a MISSED question loads OPEN and the student can have
// another go at it. Fixing one trap opened another: the guard that had been
// quietly doing this job stopped covering the exact case it named.
//
// The fix is the rule PastPaperRunner.flushDraft has always followed: if the
// value in the box is still the value the server already has, nothing has
// changed, so there is nothing to send.
//
// These are SOURCE-TEXT assertions. The suite runs under
// `node --conditions=react-server`, which cannot import a client component at
// all - tests/copy.test.ts and tests/strike-policy.test.ts assert against
// source for the same reason.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

const QUESTION_SCREEN = "src/components/practice/QuestionScreen.tsx";
const PAST_PAPER_RUNNER = "src/components/practice/PastPaperRunner.tsx";

// The comments in these two files quote code and old behaviour while
// explaining why something changed, so every structural assertion below runs
// against the source with comments removed. Otherwise a comment describing the
// guard would satisfy a test looking for the guard.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Returns the { ... } block starting at the first brace after `from`, counting
// brace depth. Safe here only because it is always handed comment-stripped
// source and pointed at blocks with no braces inside strings or template
// literals - which the shape tests below re-check every run, so this stops
// being safe loudly rather than silently.
function blockAfter(src: string, from: number, what: string): string {
  const open = src.indexOf("{", from);
  assert.notEqual(open, -1, `no block found for ${what}`);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  throw new Error(`unbalanced braces while reading ${what}`);
}

function flushPendingAnswerBody(): string {
  const src = stripComments(read(QUESTION_SCREEN));
  const at = src.indexOf("async function flushPendingAnswer");
  assert.notEqual(at, -1, "flushPendingAnswer has been renamed or removed - retarget this test");
  return blockAfter(src, at, "flushPendingAnswer");
}

// The half of flushPendingAnswer that deals with grid-ins. The multiple-choice
// tail below it is a different case and is deliberately not covered here: a
// pick already reached the server on the tap, so leaving an MCQ re-sends
// nothing and cannot move wrong_count.
function gridInBranch(): string {
  const body = flushPendingAnswerBody();
  const at = body.search(/if\s*\(\s*q\.questionType\s*===\s*"spr"\s*\)/);
  assert.notEqual(at, -1, "flushPendingAnswer no longer has a grid-in branch - retarget this test");
  return blockAfter(body, at, "the grid-in branch of flushPendingAnswer");
}

// Either order of the comparison, and either `attempt.selectedChoice` or the
// optional-chained form, are the same guard. What has to be true is that the
// value about to be sent is compared against the answer the server already
// holds, and that the function gives up when they are the same.
const UNCHANGED_GUARD =
  /if\s*\([^)]*(?:value\s*===\s*attempt\s*\??\.\s*selectedChoice|attempt\s*\??\.\s*selectedChoice\s*===\s*value)[^)]*\)\s*\{?\s*return null;/;

describe("a grid-in opened from Mistakes and left untouched is not re-submitted", () => {
  test("a missed question really does load with the answer box open, so `checked` cannot be the guard", () => {
    const src = stripComments(read(QUESTION_SCREEN));
    // The premise of the whole defect. If this line ever goes back to "any
    // stored answer counts as checked", the guard below is no longer the thing
    // holding the line and this file needs rereading before anyone trusts it.
    assert.match(src, /setChecked\(\s*attempt\.isCorrect\s*===\s*true\s*\)/);
  });

  test("the `checked` guard is still there, because a checked answer was already recorded", () => {
    assert.match(flushPendingAnswerBody(), /if\s*\(\s*!q\s*\|\|\s*checked\s*\)\s*return null;/);
  });

  test("a genuinely new grid-in answer is still submitted and still counted", () => {
    // Guards the fix against the lazy version of itself: returning early for
    // every grid-in would pass the test below and re-break the thing
    // flushPendingAnswer exists for - a student who types 3/4 and taps Next
    // without pressing Check must still have that answer saved (CLAUDE.md
    // non-negotiable #5).
    const branch = gridInBranch();
    assert.match(branch, /await saveAnswer\(\s*q\.id\s*,\s*value\s*[,)]/);
    assert.match(branch, /setResults\(/);
  });

  test("the value compared is the trimmed one, so trailing spaces are not a new answer", () => {
    assert.match(gridInBranch(), /const value = sprValue\.trim\(\);/);
  });

  test("an unchanged grid-in value stops BEFORE the submit", () => {
    const branch = gridInBranch();
    const save = branch.indexOf("saveAnswer(");
    assert.notEqual(save, -1, "the grid-in branch no longer submits at all");
    const beforeTheSubmit = branch.slice(0, save);
    // This is the fix. Without it, opening a missed grid-in and leaving sends
    // the same wrong answer again and wrong_count climbs by one every time.
    assert.match(beforeTheSubmit, UNCHANGED_GUARD);
  });
});

describe("the grid-in rule matches the one the past-paper runner already uses", () => {
  test("PastPaperRunner still returns early when the draft equals the stored answer", () => {
    // The pattern being ported. If it is ever removed there, the two screens
    // have started disagreeing about what counts as answering again, which is
    // the disagreement this area of the codebase keeps being bitten by.
    const src = stripComments(read(PAST_PAPER_RUNNER));
    const at = src.indexOf("async function flushDraft");
    assert.notEqual(at, -1, "flushDraft has been renamed or removed - retarget this test");
    const body = blockAfter(src, at, "flushDraft");
    const save = body.indexOf("saveAnswer(");
    assert.notEqual(save, -1, "flushDraft no longer submits at all");
    assert.match(
      body.slice(0, save),
      /if\s*\([^)]*st\s*\??\.\s*selectedChoice\s*===\s*draft[^)]*\)\s*\{?\s*return;/
    );
  });
});

describe("the comments say what is actually true", () => {
  // The owner cannot read code; the comments are the documentation. A comment
  // that names the wrong guard is worse than no comment, because the next
  // person to touch this function trusts it.
  const prose = (p: string) =>
    read(p)
      .replace(/^\s*\/\/ ?/gm, " ")
      .replace(/\s+/g, " ");

  test("the `checked` guard no longer claims credit for stopping a Mistakes re-record", () => {
    // assert.ok rather than assert.doesNotMatch: the input here is a whole
    // 70,000-character file, and a failing doesNotMatch prints all of it,
    // which buries the one sentence at fault.
    const stale = /this is what stops a Mistakes review from re-recording/;
    assert.ok(
      !stale.test(prose(QUESTION_SCREEN)),
      "the comment on flushPendingAnswer still credits `checked` with stopping a Mistakes re-record, which it no longer does"
    );
  });

  test("the new guard is explained, not just written", () => {
    const lines = read(QUESTION_SCREEN).split("\n");
    const guardLine = lines.findIndex(
      (line) => /attempt\s*\??\.\s*selectedChoice/.test(line) && /return null;/.test(line)
    );
    assert.notEqual(guardLine, -1, "the unchanged-value guard is not in the file");
    const above = [...lines.slice(0, guardLine)].reverse().find((line) => line.trim() !== "");
    assert.ok(above, "the guard is the first line of the file, which cannot be right");
    assert.match(above.trim(), /^\/\//, "the guard needs a comment saying why it is there");
  });
});

// P5: in a set of questions missed before, passing a multiple-choice question
// without touching it counted it as answered and missed in this set.
describe("a multiple-choice question only looked at is not answered in this set", () => {
  const src = read("src/components/practice/QuestionScreen.tsx").replace(/\r\n/g, "\n");
  const flush = src.slice(src.indexOf("async function flushPendingAnswer("));

  test("the old pick it opened with is not recorded on the way out", () => {
    const mcq = flush.slice(flush.indexOf("if (!pendingChoice || eliminated.has(pendingChoice)) return null;"));
    const guard = mcq.indexOf("if (!pickedHereRef.current.has(q.id) && pendingChoice === attempt?.selectedChoice) return null;");
    assert.ok(guard !== -1, "the multiple-choice branch has no 'nothing changed' guard");
    assert.ok(guard < mcq.indexOf("setResults("), "the guard must come before the row is recorded");
  });

  test("a tap in this set still counts, even on the option it opened with", () => {
    const pick = src.slice(src.indexOf("async function handlePick("));
    assert.match(pick.slice(0, 4000), /pickedHereRef\.current\.add\(questionId\);/);
  });
});

// P7: on a slow connection the last answer of a set could be missing from the
// permanent Performance record, written before the save queue had drained.
describe("Finish writes the Performance record only after the last saves have landed", () => {
  const src = read("src/components/practice/QuestionScreen.tsx").replace(/\r\n/g, "\n");
  test("the save queue is awaited before the checkpoint is written", () => {
    const advance = src.slice(src.indexOf("async function handleAdvance("));
    const waitAt = advance.indexOf("await submitQueueRef.current;");
    assert.ok(waitAt !== -1, "Finish does not wait for queued saves");
    assert.ok(waitAt < advance.indexOf("recordCheckpoint("), "the checkpoint can overtake a queued save");
  });
});

// P1 + D5 + D6: every tap on a wrong option, and every half-typed answer that
// left the box, was a permanent miss before the student pressed Check.
describe("a pick is not a verdict", () => {
  const src = read("src/components/practice/QuestionScreen.tsx").replace(/\r\n/g, "\n");
  const session = read("src/lib/practice-session.ts").replace(/\r\n/g, "\n");
  const sql = read("supabase/migrations/20261223140000_a_pick_is_not_a_verdict.sql");

  test("a tap saves a pick at once, and judges nothing", () => {
    const pick = src.slice(src.indexOf("async function handlePick("));
    assert.match(pick.slice(0, 5000), /await submitSequenced\(questionId, choiceLabel, \{ pick: true \}\)/);
    assert.match(session, /export async function savePick\(questionId: string, choice: string\): Promise<void>/);
    assert.match(session, /rpc\("record_question_pick"/);
  });

  test("Check writes the verdict, and a wrong answer already judged here is not a second miss", () => {
    const check = src.slice(src.indexOf("async function handleCheck("));
    assert.match(check, /submitSequenced\(checkedId, checkedChoice, \{ count: !wrongChoices\.includes\(checkedChoice\) \}\)/);
    assert.match(check, /const countThisMiss = !wrongChoices\.includes\(typed\);/);
  });

  test("leaving with a pick made in this visit writes its verdict; hiding the page does not", () => {
    const flush = src.slice(src.indexOf("async function flushPendingAnswer("));
    assert.match(flush, /if \(reason === "hide"\) return null;/);
    assert.match(flush, /submitSequenced\(q\.id, leftChoice, \{ count: !wrongChoices\.includes\(leftChoice\) \}\)/);
    assert.match(src, /flushRef\.current = \(\) => void flushPendingAnswer\("hide"\);/);
  });

  test("a typed answer leaving the box is a pick", () => {
    assert.match(src, /onSprBlur=\{saveTypedPick\}/);
    const typed = src.slice(src.indexOf("function saveTypedPick("));
    assert.match(typed.slice(0, 1200), /submitSequenced\(q\.id, value, \{ pick: true \}\)/);
  });

  test("the pick leaves answered_at alone, so it is no answer anywhere", () => {
    const pickFn = sql.slice(sql.indexOf("function public.record_question_pick"), sql.indexOf("function public.record_book_pick"));
    assert.doesNotMatch(pickFn, /answered_at|is_correct|wrong_count/);
    assert.match(pickFn, /picked_choice/);
  });

  test("the verdict counts a miss once: not when told not to, not for the same choice again", () => {
    const verdict = sql.slice(sql.indexOf("function public.record_question_verdict"), sql.indexOf("function public.record_book_verdict"));
    assert.match(verdict, /when p_is_correct or not p_count then 0/);
    assert.match(verdict, /a\.selected_choice is not distinct from p_choice\s+and a\.is_correct is not null\s+and a\.picked_choice is null then 0/);
    assert.match(verdict, /picked_choice\s+= null/);
  });

  test("a picked, never judged question comes back picked and unchecked", async () => {
    const { attemptAsShown } = await import("../src/lib/practice-filters");
    assert.deepEqual(attemptAsShown({ selected_choice: "A", is_correct: false, picked_choice: "C" }), {
      selectedChoice: "C",
      isCorrect: null,
    });
    assert.deepEqual(attemptAsShown({ selected_choice: "A", is_correct: false, picked_choice: null }), {
      selectedChoice: "A",
      isCorrect: false,
    });
    assert.deepEqual(attemptAsShown(null), { selectedChoice: null, isCorrect: null });
  });
});

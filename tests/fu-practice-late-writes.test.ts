import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// A REPLY THAT LANDS AFTER THE STUDENT HAS MOVED ON BELONGS TO THE QUESTION IT
// WAS ABOUT, NOT TO WHATEVER IS ON SCREEN WHEN IT ARRIVES.
//
// A cached Next is instant now, so a pick or a Check is routinely followed by
// a move before its save has answered. Every write that runs after an await
// in the answer handlers used to land on whichever question was on screen:
//
//   * handlePick's success wrote question 1's pick onto question 2's attempt,
//     and its failure cleared question 2's pick.
//   * handleCheck's grid-in success did the same with the typed value, and its
//     failure took question 2's verdict away.
//
// The worst of these is CLAUDE.md rule 5. Check "12" on a grid-in, tap Next to
// a cached grid-in, and the late reply stamps "12" as question 2's stored
// answer. Type 12 there and leave without Check, and flushPendingAnswer skips
// the save because the value "has not changed" - an answer given and never
// sent.
//
// Also here, from the same review: a tap on the question already on screen,
// a note card opened on a highlight that is still saving, and the loading
// status a screen reader could be told to hold back.
//
// And from the review after that:
//
//   * a note card on a highlight that has just been saved keeps its key, its
//     draft and its pending save across the pending -> stored id swap
//   * a grid-in whose save failed after Check, Next and Previous gives back
//     the stored answer the cached copy had claimed, so leaving re-sends it
//   * a failed pick clears only itself, not a newer pick made after it
//   * every read of the opening question that really fails is logged, and one
//     locked by a live mock is not (tests/mock-lock-in-practice.test.ts)
//
// And from the review after that one:
//
//   * a grid-in typed and left WITHOUT Check, whose save failed after Next and
//     Previous, gives back the stored answer the cached copy had claimed - the
//     same take-back as Check's, in flushPendingAnswer
//   * the note button on a popover opened while its mark was still saving
//     focuses the mark under its stored id, on the practice and mock screens
//
// Source-text checks, the house pattern (see tests/a11y.test.ts): a client
// component and a page cannot be imported under the react-server condition
// this runner imposes. Every assertion reads comment-stripped source, because
// the file's own prose describes the old bugs. Small pieces of logic are
// lifted out of that source and RUN, the way
// tests/fu-mock-screen-followups.test.ts does it.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalize line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
const component = screen.slice(screen.indexOf("export function QuestionScreen"));

// The index just past the bracket that closes the one opened at `open`.
function closeOf(src: string, open: number): number {
  const pairs: Record<string, string> = { "{": "}", "(": ")", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < src.length; i += 1) {
    const c = src[i];
    if (c in pairs) stack.push(pairs[c]);
    else if (c === "}" || c === ")" || c === "]") {
      assert.equal(stack.pop(), c, `unbalanced ${c} at ${i}`);
      if (stack.length === 0) return i + 1;
    }
  }
  throw new Error("no closing bracket");
}

// One function's body, cut at its MATCHING closing brace - a fixed-size window
// is how a source test quietly starts reading the next function instead.
function fn(src: string, name: string): string {
  const at = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.notEqual(at, -1, `${name} is not in the file any more`);
  // The body's own brace ends its line, so a return type such as
  // Promise<{ isCorrect: boolean }> is not mistaken for it.
  return src.slice(at, closeOf(src, src.indexOf("{\n", at)));
}

// The braced block that opens at the first `{` after `from`.
function blockAfter(src: string, from: string): string {
  const at = src.indexOf(from);
  assert.notEqual(at, -1, `"${from}" is not there any more`);
  const open = src.indexOf("{", at);
  return src.slice(open, closeOf(src, open));
}

// THE GUARD. The same question-identity check the community numbers and the
// bookmark revert already use: shownIdRef is the question on screen now, and
// questionId is the one the handler was called for, captured before its await.
const GUARD = "if (shownIdRef.current === questionId)";

// Where the guard's reach ends: its braced block, or its single statement up
// to the semicolon at depth zero. `guard` is the check's exact text, for a
// handler that names its question some other way (flushPendingAnswer's `q`).
function guardedSpans(body: string, guard = GUARD): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (let at = body.indexOf(guard); at !== -1; at = body.indexOf(guard, at + 1)) {
    let i = at + guard.length;
    while (/\s/.test(body[i])) i += 1;
    if (body[i] === "{") {
      spans.push([i, closeOf(body, i)]);
      continue;
    }
    let depth = 0;
    let end = i;
    for (; end < body.length; end += 1) {
      const c = body[end];
      if (c === "(" || c === "{" || c === "[") depth += 1;
      else if (c === ")" || c === "}" || c === "]") depth -= 1;
      else if (c === ";" && depth === 0) break;
    }
    spans.push([i, end]);
  }
  return spans;
}

// Every place `call` is made in `body`, each with whether the guard covers it.
function writes(body: string, call: string, guard = GUARD): Array<{ at: number; guarded: boolean }> {
  const spans = guardedSpans(body, guard);
  const found: Array<{ at: number; guarded: boolean }> = [];
  for (let at = body.indexOf(call); at !== -1; at = body.indexOf(call, at + 1)) {
    found.push({ at, guarded: spans.some(([from, to]) => at >= from && at < to) });
  }
  return found;
}

function assertGuarded(body: string, call: string, why: string, guard = GUARD) {
  const all = writes(body, call, guard);
  assert.ok(all.length > 0, `${call} is no longer made here - this test is reading the wrong code`);
  for (const w of all) assert.ok(w.guarded, why);
}

function assertNotGuarded(body: string, call: string, why: string, guard = GUARD) {
  const all = writes(body, call, guard);
  assert.ok(all.length > 0, `${call} is no longer made here - this test is reading the wrong code`);
  for (const w of all) assert.ok(!w.guarded, why);
}

// What is passed to the one `call` in `body` - the text between its brackets.
function argumentOf(body: string, call: string): string {
  const at = body.indexOf(call);
  assert.notEqual(at, -1, `${call} is no longer made here`);
  assert.equal(body.indexOf(call, at + 1), -1, `${call} is made more than once here`);
  const open = at + call.length - 1;
  return body.slice(open + 1, closeOf(body, open) - 1);
}

// Transpiles a piece of the app's TypeScript and runs it as the body of
// make(...params), handing back what make returns. `cjs`, not the CommonJS
// name: the lint rule @next/next/no-assign-module-variable refuses a variable
// of that name even in a test.
function lift<T>(body: string, params: string[]): (...args: unknown[]) => T {
  const source = `cjs.exports = function make(${params.join(", ")}) {\n${body}\n};`;
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: "lifted.ts",
  }).outputText;
  const cjs = { exports: undefined as unknown };
  (vm.runInThisContext(`(function (cjs) {\n${js}\n})`) as (c: typeof cjs) => void)(cjs);
  return cjs.exports as (...args: unknown[]) => T;
}

describe("a late answer reply paints only the question it was given on", () => {
  test("the guard helpers see a guard where there is one, and only there", () => {
    // Guards the guard. If this fails, every assertion below proves nothing.
    const sample = `if (shownIdRef.current === questionId) setA(1);\nsetB(2);\nif (shownIdRef.current === questionId) {\n  setC((p) => ({ ...p }));\n}\nsetD();`;
    assert.ok(writes(sample, "setA(")[0].guarded);
    assert.ok(!writes(sample, "setB(")[0].guarded);
    assert.ok(writes(sample, "setC(")[0].guarded);
    assert.ok(!writes(sample, "setD(")[0].guarded);
    // A guard is matched by its exact text, so one that names the question
    // another way covers nothing until it is asked for by that text.
    const byQ = `if (shownIdRef.current === q.id) {\n  setE(false);\n}\nsetF();`;
    assert.ok(!writes(byQ, "setE(")[0].guarded);
    assert.ok(writes(byQ, "setE(", "if (shownIdRef.current === q.id)")[0].guarded);
    assert.ok(!writes(byQ, "setF(", "if (shownIdRef.current === q.id)")[0].guarded);
  });

  test("a pick is filed under the question it was made on, captured before the save", () => {
    const pick = fn(screen, "handlePick");
    const captured = pick.indexOf("const questionId = question.id;");
    const awaited = pick.indexOf("await submitSequenced(");
    assert.ok(captured !== -1 && awaited > captured, "the question is read after the await, when it may be another one");
    assert.match(pick, /await submitSequenced\(questionId, choiceLabel, \{ pick: true \}\)/);
  });

  test("a pick's stored verdict reaches the screen only while that question is on it", () => {
    const pick = fn(screen, "handlePick");
    const late = pick.slice(pick.indexOf("await submitSequenced("));
    const succeeded = late.slice(0, late.indexOf("catch"));
    assertGuarded(succeeded, "setAttempt(", "question 1's pick is written onto question 2's attempt");
  });

  test("a failed pick is taken back on its own question, and still reported wherever the student is", () => {
    const pick = fn(screen, "handlePick");
    const failed = blockAfter(pick.slice(pick.indexOf("await submitSequenced(")), "catch");
    assertGuarded(failed, "setPendingChoice(", "a failed pick on question 1 clears the pick on question 2");
    // The warning is tagged with its question and shown wherever the student
    // is now. Put under the guard, a pick that failed after a move would go
    // silent - the original lost-answer bug.
    assertNotGuarded(failed, "setSaveFailure(", "a pick that failed after a move is no longer reported");
  });

  test("a grid-in's stored answer reaches the screen only while that question is on it", () => {
    const check = fn(screen, "handleCheck");
    const spr = check.slice(0, check.indexOf("} else {"));
    const captured = spr.indexOf("const questionId = question.id;");
    const awaited = spr.indexOf("await saveAnswer(");
    assert.ok(captured !== -1 && awaited > captured, "the question is read after the await");
    const late = spr.slice(awaited);
    const succeeded = late.slice(0, late.indexOf("catch"));
    // The rule 5 case: this value stamped as question 2's stored answer makes
    // flushPendingAnswer skip question 2's real save of the same value.
    assertGuarded(succeeded, "setAttempt(", "a grid-in Check's value is stamped onto the next question's attempt");
  });

  test("a failed grid-in takes back its own verdict, and still reports and un-counts it", () => {
    const check = fn(screen, "handleCheck");
    const spr = check.slice(0, check.indexOf("} else {"));
    const failed = blockAfter(spr.slice(spr.indexOf("await saveAnswer(")), "catch");
    assertGuarded(failed, "setChecked(false)", "a failed Check on question 1 un-settles question 2");
    assertGuarded(failed, "setAttempted(false)", "a failed Check on question 1 takes question 2's verdict away");
    // Both are keyed by question, so they are right whatever is on screen -
    // and the tally must lose the row even after a move, or the summary and
    // the Performance checkpoint count an answer the server never stored.
    assertNotGuarded(failed, "setSaveFailure(", "a Check that failed after a move is no longer reported");
    assertNotGuarded(failed, "setResults(", "a Check that failed after a move still counts in the summary");
  });

  test("the cached copy of the answered question is corrected whatever is on screen", () => {
    // The screen guard must not reach the cache. The copy is patched before
    // the write leaves and dropped if the write fails, in submitSequenced -
    // which both handlers go through - so Back to question 1 shows the pick
    // the server has, wherever the student was when the reply came.
    const submit = fn(screen, "submitSequenced");
    assert.doesNotMatch(submit, /shownIdRef/, "the cached copy is only corrected while its question is on screen");
    const patched = submit.indexOf("patchCachedAttempt(questionId");
    const sent = submit.indexOf("run =");
    assert.ok(patched !== -1 && sent > patched, "the cached copy learns the answer after the write leaves");
    assert.match(blockAfter(submit.slice(submit.indexOf("run.catch(")), "=>"), /bundleCache\.current\.delete\(questionId\)/);
    // The grid-in path reaches the same patch.
    assert.match(fn(screen, "saveAnswer"), /submitSequenced\(questionId, value, \{ count \}\)/);
  });
});

describe("tapping the question already on screen changes nothing", () => {
  test("goTo returns before it touches anything when the index is the current one", () => {
    // The navigator lists the current question too. Followed through, the tap
    // reset its clock, its struck picks and a wrong pick's verdict - and with
    // its cached copy dropped (a failed write does that) it cleared to the
    // loading outline with nothing left to load it: neither currentId nor
    // loadAttempt changed, so the load effect never ran again.
    const goTo = fn(screen, "goTo");
    const same = goTo.search(/if \(newIndex === index\) return;/);
    assert.notEqual(same, -1, "a tap on the current question is treated as a move");
    for (const later of ["movedTooRecently()", "flushPendingAnswer()", "clearQuestionView()", "showBundle("]) {
      assert.ok(goTo.indexOf(later) > same, `${later} runs before the same-question check`);
    }
    assert.equal(goTo.slice(0, same).search(/\bset[A-Z]\w*\(/), -1, "state changes before the same-question check");
  });

  test("the navigator still closes on that tap", () => {
    assert.match(component, /onPick=\{\(i\) => \{\s*goTo\(i\);\s*setNavOpen\(false\);\s*\}\}/);
  });
});

describe("a note card opened on a highlight that is still saving survives the swap", () => {
  const save = fn(screen, "handleSaveHighlight");
  const stored = save.slice(save.indexOf("storedIdsRef.current.set(pendingId, stored.id)"));

  test("the focus follows the highlight from its pending id to its stored one", () => {
    // NotesPanel shows an empty card only while its id is the focused one. A
    // card opened from the pending mark's own popover was focused on the
    // pending id, so at the swap it vanished.
    assert.match(
      stored,
      /setNoteFocus\(\(prev\) =>[^;]*prev\?\.id === pendingId[^;]*id: stored\.id/,
      "a note card focused on the pending id is left behind when the id is swapped"
    );
  });

  test("it reads the focus at the swap, not as it was when the save started", () => {
    // The student opens the card while the save is in flight, so the noteFocus
    // this handler closed over is from before that.
    assert.doesNotMatch(save, /\bnoteFocus\?\.id\b/, "the swap reads a stale noteFocus from the closure");
  });

  test("a save that failed does not move the focus", () => {
    // The mark is taken back, so there is no stored id to follow.
    assert.doesNotMatch(blockAfter(save, "if (!created)"), /setNoteFocus\(/);
  });
});

describe("the loading status is not held back by a busy region", () => {
  // Some screen readers hold announcements from inside an aria-busy region
  // until it stops being busy. A loading block is removed when the question
  // arrives, never un-busied, so a status inside it is never read.

  test("nothing on the practice screen is busy around 'Loading question N'", () => {
    assert.match(
      component,
      /<p role="status"[^>]*>\s*\{t\("Loading question \{n\}", \{ n: numberOf\(index\) \}\)\}/,
      "the loading status is gone"
    );
    // Not the block it stands in, and not one of the boxes around that.
    assert.doesNotMatch(component, /aria-busy/, "the loading status sits inside a busy region");
  });

  test("nor on the loading frame that stands in before a question screen opens", () => {
    const frame = stripComments(read("src/components/practice/QuestionLoading.tsx"));
    assert.match(frame, /<p role="status"[^>]*>\s*\{label\}/, "the loading frame says nothing");
    assert.doesNotMatch(frame, /aria-busy/, "the loading status sits inside a busy region");
  });
});

// ---------------------------------------------------------------------------
// THE REVIEW AFTER THAT

describe("a note typed on a highlight that has just been saved keeps its card", () => {
  // NotesPanel keys a card by its FIRST id when it is told which pending id
  // became which stored one (its renamedIds prop), so the card's React key,
  // its draft and its pending save all outlive the swap. Without the pairs the
  // card was keyed by its current id: at the swap it remounted, a draft typed
  // in the last moments before it sat under the old key, and typing on in the
  // new card could overwrite it.
  const save = fn(screen, "handleSaveHighlight");
  const failed = blockAfter(save, "if (!created)");
  const stored = save.slice(save.indexOf("storedIdsRef.current.set(pendingId, stored.id)"));

  test("the screen keeps the pairs, starting from one shared empty map", () => {
    // Shared, so resetting an already-empty map changes nothing and the prop
    // keeps one identity until a mark is first saved.
    assert.match(screen, /\nconst NO_RENAMES: ReadonlyMap<string, string> = new Map\(\);\n/, "no shared empty map");
    assert.match(
      component,
      /const \[renamedAnnotationIds, setRenamedAnnotationIds\] = useState<ReadonlyMap<string, string>>\(NO_RENAMES\);/,
      "the pending -> stored pairs are not kept in state"
    );
  });

  test("a save that answered records its pair in the same step as the swap", () => {
    assert.match(
      stored,
      /setRenamedAnnotationIds\(\(prev\) => new Map\(prev\)\.set\(pendingId, stored\.id\)\)/,
      "the swap is not recorded, so the card is keyed by its new id and remounts"
    );
    // Nothing between the swap and the record waits, so NotesPanel never
    // renders the stored id without the pair that keeps its card's key.
    assert.doesNotMatch(stored, /\bawait\b/, "the pair can arrive a render after the swap");
  });

  test("a save that failed records nothing", () => {
    // The mark is taken back, so there is no stored id to pair it with.
    assert.doesNotMatch(failed, /setRenamedAnnotationIds\(/);
  });

  test("NotesPanel is handed the pairs", () => {
    const at = component.indexOf("<NotesPanel");
    assert.notEqual(at, -1, "NotesPanel is no longer rendered here");
    const element = component.slice(at, component.indexOf("/>", at));
    assert.match(element, /renamedIds=\{renamedAnnotationIds\}/, "NotesPanel keys cards by their current id");
  });

  test("the pairs are dropped with every new question, and nowhere else", () => {
    assert.match(fn(screen, "showBundle"), /setRenamedAnnotationIds\(NO_RENAMES\);/, "pairs from earlier questions pile up");
    // The reset and the record, no more. A reset anywhere else - in the swap,
    // on a recolor - would rekey a card the student is typing in.
    assert.equal((component.match(/setRenamedAnnotationIds\(/g) ?? []).length, 2);
  });
});

type Attempt = { selectedChoice: string | null; isCorrect: boolean | null; markedForReview: boolean; saved: boolean };
type Restore = (prev: Attempt | null) => Attempt | null;

describe("a grid-in whose save failed gives back the stored answer the screen had claimed", () => {
  // Check "12" on question 1, Next and Previous through the cache, then the
  // save fails. submitSequenced patched the cached copy with "12" before the
  // write left, so the attempt Previous showed claims "12" is stored. Taking
  // the verdict back is not enough: leaving compares the box with that claim,
  // finds them equal and skips the re-send.
  const check = fn(screen, "handleCheck");
  const spr = check.slice(0, check.indexOf("} else {"));
  const failed = blockAfter(spr.slice(spr.indexOf("await saveAnswer(")), "catch");

  test("leaving a grid-in skips the save when the box matches the attempt's stored answer", () => {
    // The reason the attempt has to be put back: this is what reads it.
    assert.match(fn(screen, "flushPendingAnswer"), /if \(value === attempt\?\.selectedChoice && !pickedHere\) return null;/);
  });

  test("the attempt is captured as it was before the press, before the write leaves", () => {
    const captured = spr.indexOf("const attemptBefore = attempt;");
    const sent = spr.indexOf("await saveAnswer(");
    assert.ok(captured !== -1 && sent > captured, "there is no record of the attempt from before the press");
  });

  test("a failed save puts it back, only while that question is on screen", () => {
    assertGuarded(failed, "setAttempt(", "a failed Check on question 1 rewrites question 2's attempt");
  });

  test("run: the typed value stops posing as the stored answer, and nothing else moves", () => {
    const make = lift<Restore>(`return (${argumentOf(failed, "setAttempt(")});`, ["typed", "attemptBefore"]);
    const before: Attempt = { selectedChoice: null, isCorrect: null, markedForReview: false, saved: false };
    // From the patched cache, and bookmarked since the press.
    const shown: Attempt = { selectedChoice: "12", isCorrect: true, markedForReview: true, saved: true };
    const back = make("12", before)(shown);
    assert.deepEqual(back, { selectedChoice: null, isCorrect: null, markedForReview: true, saved: true });
    // So leaving now sends "12" again instead of skipping it.
    assert.notEqual("12", back?.selectedChoice);
    // A stored wrong answer from before the press comes back as it was.
    const missed: Attempt = { selectedChoice: "3/4", isCorrect: false, markedForReview: false, saved: false };
    assert.deepEqual(make("12", missed)(shown), { ...shown, selectedChoice: "3/4", isCorrect: false });
    // An attempt this press did not write is left exactly as it is.
    const other: Attempt = { ...shown, selectedChoice: "7" };
    assert.equal(make("12", before)(other), other);
    assert.equal(make("12", before)(null), null);
    assert.deepEqual(make("12", null)(shown), { ...shown, selectedChoice: null, isCorrect: null });
  });
});

describe("a failed pick clears only itself", () => {
  // Pick A, pick B, and A's request fails: B's write is queued behind A's and
  // may well succeed, so clearing the pick on screen took B away too.
  const pick = fn(screen, "handlePick");
  const failed = blockAfter(pick.slice(pick.indexOf("await submitSequenced(")), "catch");

  test("the clear compares with this pick, and stays behind the on-screen guard", () => {
    assertGuarded(failed, "setPendingChoice(", "a failed pick on question 1 clears the pick on question 2");
    assert.doesNotMatch(failed, /setPendingChoice\(null\)/, "a failed pick clears whatever was picked after it");
  });

  test("run: pick A, pick B, A fails - B stays; A on its own fails - A goes", () => {
    const make = lift<(prev: string | null) => string | null>(
      `return (${argumentOf(failed, "setPendingChoice(")});`,
      ["choiceLabel"]
    );
    assert.equal(make("A")("B"), "B");
    assert.equal(make("A")("A"), null);
    assert.equal(make("A")(null), null);
  });
});

type Logged = Record<"info" | "error" | "warn" | "log" | "debug", unknown[][]>;
type OpeningRead = (questionId: string) => Promise<unknown>;

describe("an opening question that could not be read leaves its reason in the log", () => {
  // Every practice page reads the opening question on the server. When that
  // fails nothing on screen shows it - the screen asks for the question again
  // itself - so the log is the only place it can be seen. A question locked by
  // the student's live mock is not a failure, and used to be the one case
  // these tests had to tell apart; it now comes back as an answer, and
  // tests/mock-lock-in-practice.test.ts covers it.
  const pages = [
    // One helper for all of them. "export" comes off so it can be run here.
    ["shared helper", stripComments(read("src/lib/opening-question.ts")).replace("export async", "async")],
  ] as const;

  // The helper's own readOpeningQuestion, with everything it reads that sits
  // between it and its wait, run against a stand-in read and a recording
  // console.
  function openingRead(page: string, getQuestionBundle: OpeningRead, waitMs?: number) {
    const from = page.indexOf("const OPENING_QUESTION_WAIT_MS");
    const at = page.indexOf("async function readOpeningQuestion(");
    assert.ok(from !== -1 && at > from, "the wait no longer sits above the helper");
    let body = page.slice(from, closeOf(page, page.indexOf("{\n", at)));
    if (waitMs !== undefined) body = body.replace(/(const OPENING_QUESTION_WAIT_MS = )[\d_]+;/, `$1${waitMs};`);
    const logged: Logged = { info: [], error: [], warn: [], log: [], debug: [] };
    const recorder = Object.fromEntries(
      (Object.keys(logged) as Array<keyof Logged>).map((level) => [
        level,
        (...args: unknown[]) => logged[level].push(args),
      ])
    );
    const make = lift<OpeningRead>(`${body}\nreturn readOpeningQuestion;`, ["getQuestionBundle", "console"]);
    return { readOpening: make(getQuestionBundle, recorder), logged };
  }

  const others = (logged: Logged) => logged.warn.length + logged.log.length + logged.debug.length;

  for (const [name, page] of pages) {
    test(`${name}: run: a read that fails is an error, with its reason`, async () => {
      const reasons: unknown[] = [
        new Error("permission denied for table questions"),
        { code: "57014", message: "canceling statement due to statement timeout" },
      ];
      for (const reason of reasons) {
        const { readOpening, logged } = openingRead(page, () => Promise.reject(reason));
        assert.equal(await readOpening("q-broken"), null);
        assert.equal(logged.error.length, 1, `${JSON.stringify(reason)} is not logged as an error`);
        assert.match(String(logged.error[0][0]), /q-broken/);
        assert.equal(logged.error[0][1], reason, "the reason itself is not in the log");
        assert.equal(logged.info.length + others(logged), 0);
      }
    });

    test(`${name}: run: a read that answers in time is handed back, and nothing is logged`, async () => {
      const bundle = { question: { id: "q-fine" } };
      const { readOpening, logged } = openingRead(page, () => Promise.resolve(bundle));
      assert.equal(await readOpening("q-fine"), bundle);
      assert.equal(logged.error.length + logged.info.length + others(logged), 0);
    });

    test(`${name}: run: a read that hangs is still an error`, async () => {
      const { readOpening, logged } = openingRead(page, () => new Promise(() => {}), 20);
      assert.equal(await readOpening("q-hung"), null);
      assert.equal(logged.error.length, 1, "a hung read leaves no error in the log");
      assert.match(String(logged.error[0][0]), /q-hung/);
      assert.equal(logged.info.length + others(logged), 0);
    });
  }
});

// ---------------------------------------------------------------------------
// THE REVIEW AFTER THAT ONE

describe("a grid-in left without Check whose save failed gives back the stored answer the screen had claimed", () => {
  // Type "12", tap Next with no Check, and come back with Previous through
  // the cache before the save answers. submitSequenced patched the cached
  // copy with "12" and its verdict before the write left, so the attempt
  // Previous shows claims "12" is stored - and when "12" is right the box
  // comes back checked, locked and green. Then the save fails. Leaving again
  // sent nothing: `checked` stops it when the claim was right, and the box
  // equals the claimed answer when it was wrong. The same take-back handleCheck
  // already does, for the same reason.
  const FLUSH_GUARD = "if (shownIdRef.current === q.id)";
  const flush = fn(screen, "flushPendingAnswer");
  const spr = blockAfter(flush, 'if (q.questionType === "spr")');
  const failed = blockAfter(spr.slice(spr.indexOf("await saveAnswer(")), "catch");

  test("leaving still skips a settled question and an unchanged box - the two checks the claim fooled", () => {
    assert.match(flush, /if \(!q \|\| checked\) return null;/);
    assert.match(spr, /if \(value === attempt\?\.selectedChoice && !pickedHere\) return null;/);
  });

  test("the attempt is captured as it was before leaving, before the write leaves", () => {
    const captured = spr.indexOf("const attemptBefore = attempt;");
    const sent = spr.indexOf("await saveAnswer(");
    assert.ok(captured !== -1 && sent > captured, "there is no record of the attempt from before the write");
  });

  test("a failed save un-settles the question and puts its attempt back, only while it is on screen", () => {
    assertGuarded(failed, "setChecked(false)", "a failed save on question 1 un-settles question 2", FLUSH_GUARD);
    assertGuarded(
      failed,
      "setAttempted(false)",
      "a failed save on question 1 takes question 2's verdict away",
      FLUSH_GUARD
    );
    assertGuarded(failed, "setAttempt(", "a failed save on question 1 rewrites question 2's attempt", FLUSH_GUARD);
    // Keyed by its question, so it is right wherever the student is - and a
    // save that failed after a move must still say so.
    assertNotGuarded(failed, "setSaveFailure(", "a save that failed after a move is no longer reported", FLUSH_GUARD);
  });

  test("run: the flushed value stops posing as the stored answer, and nothing else moves", () => {
    const make = lift<Restore>(`return (${argumentOf(failed, "setAttempt(")});`, ["value", "attemptBefore"]);
    const before: Attempt = { selectedChoice: null, isCorrect: null, markedForReview: false, saved: false };
    // From the patched cache, and bookmarked since coming back.
    const shown: Attempt = { selectedChoice: "12", isCorrect: true, markedForReview: true, saved: true };
    const back = make("12", before)(shown);
    assert.deepEqual(back, { selectedChoice: null, isCorrect: null, markedForReview: true, saved: true });
    // So leaving again sends "12" instead of skipping it.
    assert.notEqual(back?.selectedChoice, "12");
    // A wrong answer stored before leaving comes back as it was.
    const missed: Attempt = { ...before, selectedChoice: "3/4", isCorrect: false };
    assert.deepEqual(make("12", missed)(shown), { ...shown, selectedChoice: "3/4", isCorrect: false });
    // An attempt this write did not claim is left exactly as it is.
    const other: Attempt = { ...shown, selectedChoice: "7" };
    assert.equal(make("12", before)(other), other);
    assert.equal(make("12", before)(null), null);
    assert.deepEqual(make("12", null)(shown), { ...shown, selectedChoice: null, isCorrect: null });
  });

  test("the cached copy is still dropped by submitSequenced alone", () => {
    // One place drops it, for every answer write - see the cache test above.
    assert.doesNotMatch(failed, /bundleCache/);
    assert.match(fn(screen, "saveAnswer"), /submitSequenced\(questionId, value, \{ count \}\)/);
  });
});

type Focus = { id: string; nonce: number };

describe("the note button on a popover opened while its mark was saving reaches the card", () => {
  // AnnotatableHtml's popover keeps the mark as it was when it opened. Open
  // it on a fresh mark, let the save answer, then press its note button: it
  // names the pending id, and no row has that id any more - the stored row
  // has taken its place. The focus went to an id no card has, and the button
  // looked dead. Each screen already knows the pair; its edit handlers use it.
  const exam = stripComments(read("src/components/mock/ExamScreen.tsx"));
  const screens = [
    ["practice", screen, "storedIdsRef"],
    ["mock", exam, "resolvedIdsRef"],
  ] as const;

  for (const [name, src, pairs] of screens) {
    // The screen's own focusNote and pending-id test, run against a stand-in
    // pair map, recording every focus it asks for.
    const focusNoteOn = (resolved: Map<string, string | null>) => {
      const prefix = src.match(/\nconst PENDING_PREFIX = "[^"]+";/);
      assert.ok(prefix, "the pending-id prefix is no longer a constant in this file");
      const body = `${prefix[0]}\n${fn(src, "isPendingAnnotationId")}\n${fn(src, "focusNote")}\nreturn focusNote;`;
      const asked: Focus[] = [];
      const make = lift<(id: string) => void>(body, [pairs, "noteFocusNonceRef", "setNoteFocus"]);
      const focusNote = make({ current: resolved }, { current: 0 }, (next: Focus) => asked.push(next));
      return { focusNote, last: () => asked[asked.length - 1] };
    };

    test(`${name}: run: a pending id whose save answered focuses the stored row`, () => {
      const { focusNote, last } = focusNoteOn(
        new Map<string, string | null>([
          ["pending-1", "row-1"],
          ["pending-2", null],
        ])
      );
      focusNote("pending-1");
      assert.deepEqual(last(), { id: "row-1", nonce: 1 }, "the note button on a stale popover focuses no card");
      // Still saving: the pending row is the one on screen, and the save moves
      // the focus on when it answers.
      focusNote("pending-3");
      assert.deepEqual(last(), { id: "pending-3", nonce: 2 });
      focusNote("row-7");
      assert.deepEqual(last(), { id: "row-7", nonce: 3 });
      // Its save failed and the mark is gone: nothing to move to.
      focusNote("pending-2");
      assert.deepEqual(last(), { id: "pending-2", nonce: 4 });
      // A second press on the same mark still focuses it again.
      focusNote("pending-1");
      assert.deepEqual(last(), { id: "row-1", nonce: 5 });
    });

    test(`${name}: the popover's note button goes through focusNote`, () => {
      assert.match(src, /onOpenNote=\{\(id\) => focusNote\(id\)\}/);
    });
  }
});

// P6: a right choice checked while its save was on the way, and then lost,
// turned "Correct" into "Not quite", and the summary still counted it.
describe("a checked choice whose save failed is kept, uncounted, and can be sent again", () => {
  const src = readFileSync(path.join(__dirname, "..", "src/components/practice/QuestionScreen.tsx"), "utf8").replace(
    /\r\n/g,
    "\n"
  );
  const pick = src.slice(src.indexOf("async function handlePick("));
  const catchAt = pick.indexOf("} catch {");
  const check = src.slice(src.indexOf("async function handleCheck("));
  const verdictFails = check.slice(check.indexOf(".catch(() => {", check.indexOf("checkedChoice")));

  test("a lost pick after a Check on the same tap changes nothing: the verdict carries the answer", () => {
    const branch = pick.slice(catchAt, catchAt + 800);
    assert.match(branch, /checkedPickRef\.current\?\.questionId === questionId && checkedPickRef\.current\.seq === pickSeq\) return;/);
  });

  test("a failed verdict takes the row out of the tally, and the pick and its verdict stay", () => {
    const keep = verdictFails.slice(0, verdictFails.indexOf("setSaveFailure("));
    assert.match(keep, /setResults\(\(prev\) => prev\.filter\(\(r\) => r\.questionId !== checkedId\)\)/);
    assert.match(keep, /setUnsentCheck\(\{ questionId: checkedId, choice: checkedChoice \}\)/);
    assert.doesNotMatch(keep, /setPendingChoice|setChecked\(false\)/, "unlocking lets the student guess");
  });

  test("one tap sends it again", () => {
    assert.match(src, /onClick=\{\(\) => void resendCheckedPick\(\)\}/);
    const resend = src.slice(src.indexOf("async function resendCheckedPick("));
    assert.match(resend.slice(0, 1200), /submitSequenced\(unsent\.questionId, unsent\.choice\)/);
    assert.match(resend.slice(0, 1200), /recordResult\(question, isCorrect\)/);
  });
});

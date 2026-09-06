import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createPracticeClock } from "../src/components/practice/practice-clock";

// THE BUG THIS REPLACES. QuestionScreen held both clocks as its own state and
// ran two setState calls a second:
//
//     setInterval(() => { setSeconds(s => s + 1); setTotalSeconds(s => s + 1); }, 1000)
//
// That component's tree renders 15 distinct components and 18 intrinsic
// elements directly - the top bar, both progress strips, QuestionBody with its
// MathML and annotatable passage, the answer list, the action bar, the
// explanation sheet, the mounted-but-hidden calculator - and nothing in
// src/components uses React.memo, so all of it re-rendered and re-diffed once
// per second for the whole length of every practice session, on the low-end
// Android phones this product is built for.
//
// The mock exam already had the right shape (ExamScreen's Countdown owns its
// tick in a leaf). This is that idea made shareable, because practice has two
// clocks read in three places.

describe("the practice clock keeps two independent counts", () => {
  test("the run clock is seeded from the server, the question clock from zero", () => {
    // A refresh mid-session must not hand the student a fresh stopwatch, which
    // is why the total is seeded and not started at 0.
    const clock = createPracticeClock(742);
    assert.equal(clock.totalSeconds(), 742);
    assert.equal(clock.questionSeconds(), 0);
  });

  test("one tick advances both", () => {
    const clock = createPracticeClock(10);
    clock.tick();
    clock.tick();
    assert.equal(clock.totalSeconds(), 12);
    assert.equal(clock.questionSeconds(), 2);
  });

  test("moving to the next question resets the question clock and NOT the run", () => {
    // The load-bearing distinction. If resetQuestion touched the total, the
    // header clock would jump back to zero on every Next and a student would
    // have no idea how long they had been working.
    const clock = createPracticeClock(100);
    clock.tick();
    clock.tick();
    clock.tick();
    clock.resetQuestion();
    assert.equal(clock.questionSeconds(), 0);
    assert.equal(clock.totalSeconds(), 103);
  });
});

describe("subscribers are what re-render, and only when something changed", () => {
  test("a tick notifies every subscriber", () => {
    const clock = createPracticeClock(0);
    let a = 0;
    let b = 0;
    clock.subscribe(() => (a += 1));
    clock.subscribe(() => (b += 1));
    clock.tick();
    assert.equal(a, 1);
    assert.equal(b, 1);
  });

  test("unsubscribing actually stops the notifications", () => {
    // useSyncExternalStore calls the returned function on unmount. If it did
    // not really remove the listener, every question a student navigated
    // through would leave another dead subscriber behind for the rest of the
    // session.
    const clock = createPracticeClock(0);
    let calls = 0;
    const stop = clock.subscribe(() => (calls += 1));
    clock.tick();
    stop();
    clock.tick();
    clock.tick();
    assert.equal(calls, 1);
  });

  test("resetting a question clock already at zero notifies nobody", () => {
    // Two navigations inside the same second would otherwise wake every
    // subscriber for a value that did not move.
    const clock = createPracticeClock(0);
    let calls = 0;
    clock.subscribe(() => (calls += 1));
    clock.resetQuestion();
    assert.equal(calls, 0);
    clock.tick();
    clock.resetQuestion();
    assert.equal(calls, 2);
  });

  test("reading the value needs no subscription", () => {
    // recordResult reads clock.questionSeconds() directly when writing a row,
    // which is both cheaper than a render and more correct than the old
    // `seconds` closure: it is always the current number, never whichever
    // render the callback happened to be created in.
    const clock = createPracticeClock(5);
    clock.tick();
    assert.equal(clock.questionSeconds(), 1);
    assert.equal(clock.totalSeconds(), 6);
  });
});

describe("the tick does not reach the question screen", () => {
  const ROOT = path.resolve(__dirname, "..");
  const screen = readFileSync(
    path.join(ROOT, "src/components/practice/QuestionScreen.tsx"),
    "utf8"
  );
  const topBar = readFileSync(path.join(ROOT, "src/components/practice/ExamTopBar.tsx"), "utf8");

  test("QuestionScreen no longer holds ticking state", () => {
    // The whole point. Re-introduce either of these and the entire question
    // surface is back to re-rendering once a second.
    assert.doesNotMatch(screen, /setSeconds\b/);
    assert.doesNotMatch(screen, /setTotalSeconds\b/);
  });

  test("its interval calls the clock instead of setState", () => {
    // Matched as a whole so the callback body is pinned, not just the presence
    // of the words. Anything else in that callback is a state update reaching
    // the screen again.
    assert.match(
      screen,
      /setInterval\(\(\) => clock\.tick\(\), 1000\)/,
      "the one remaining interval must do nothing but advance the clock"
    );
    // Exactly one interval on this screen. A second one would be a second
    // source of truth for the same two numbers, which is what the old
    // per-question and whole-run pair was drifting towards.
    assert.equal((screen.match(/setInterval\(/g) ?? []).length, 1);
  });

  test("only the two components that display a number subscribe", () => {
    // If a third place starts calling useQuestionSeconds/useTotalSeconds, that
    // is fine - but it should be a leaf, and this test is where someone finds
    // out they put it somewhere that re-renders the tree.
    assert.match(screen, /function LiveTimingChip/);
    assert.match(screen, /useQuestionSeconds\(clock\)/);
    assert.match(topBar, /function LiveExamTimer/);
    assert.match(topBar, /useTotalSeconds\(clock\)/);
    // QuestionScreen itself must not subscribe.
    const component = screen.slice(screen.indexOf("export function QuestionScreen"));
    assert.doesNotMatch(component, /useQuestionSeconds\(|useTotalSeconds\(/);
  });
});

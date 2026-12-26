import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { createPracticeClock } from "../src/components/practice/practice-clock";
import { clockMayBeHidden, createAnchorMemory, handInRetryDelayMs } from "../src/lib/practice-timing";
import { makeT } from "../src/lib/i18n/translate";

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

// ---------------------------------------------------------------------------
// THE EXAM COUNTDOWN JUMPED BACKWARDS ONCE A MINUTE.
//
// ExamScreen's <Countdown> displays `remainingAtLoadMs - elapsedMs`. The first
// half is a PROP, re-anchored by the server every time the drift poll lands
// (RESYNC_MS, 60s - and again on visibilitychange and on focus, so also the
// instant a student returns to the tab). The second half is STATE, measuring
// from the previous anchor.
//
// Nothing reset the state when the prop moved. The effect that owns the timer
// re-ran and reset its own `startedAt`, but `elapsedMs` kept the old value
// until the next 250ms tick - so for up to a quarter of a second after every
// resync the screen rendered a NEW anchor minus an OLD elapsed, and the clock
// showed roughly one poll interval LESS time than the student really had.
//
// On the most-watched element of a timed exam, telling a student they have
// less time than they do is the wrong direction to be wrong in, and in the
// last minute of a module the same arithmetic can flash 00:00 while the module
// is still running.
//
// Expiry itself was never affected: the firing check inside the tick computes
// elapsed fresh from performance.now() rather than reading the state.
//
// The fix is React's documented "adjust state during render" pattern rather
// than another effect: an effect corrects it one paint too late, which is
// exactly the frame the bug lives in.

describe("the exam countdown never shows a time the student does not have", () => {
  const examScreen = readFileSync(
    path.join(path.resolve(__dirname, ".."), "src/components/mock/ExamScreen.tsx"),
    "utf8"
  );
  const countdown = examScreen.slice(examScreen.indexOf("function Countdown"));

  test("a re-anchor resets the elapsed count in the same render", () => {
    assert.ok(countdown.length > 0, "Countdown not found");
    // The pattern: remember the anchor the elapsed count belongs to, and when
    // a different one arrives, correct both before returning any JSX.
    assert.ok(
      /anchorMs\s*!==\s*remainingAtLoadMs/.test(countdown),
      "Countdown must notice the anchor moving"
    );
    assert.ok(
      /setElapsedMs\(0\)/.test(countdown),
      "a moved anchor must reset the elapsed count"
    );
  });

  test("the reset happens before the value is rendered, not in an effect", () => {
    // An effect runs AFTER paint, so the stale frame would still reach the
    // screen. The correction has to sit above the early return.
    const reset = countdown.indexOf("setElapsedMs(0)");
    const firstReturn = countdown.indexOf("if (remainingAtLoadMs === null) return null;");
    assert.ok(reset > -1 && firstReturn > -1);
    assert.ok(reset < firstReturn, "the reset must run during render, before anything is returned");
  });

  test("expiry still fires off freshly measured time, not off the state", () => {
    // The tick must keep computing its own elapsed. Reading the state here
    // would make expiry depend on the render cycle.
    assert.ok(
      /const elapsed = performance\.now\(\) - startedAt;/.test(countdown),
      "the tick must measure elapsed time itself"
    );
  });
});

// ---------------------------------------------------------------------------
// THE LAST FIVE MINUTES OF A MODULE.
//
// In the real exam software a student may hide the clock. It comes back by
// itself when five minutes are left, and then it cannot be hidden. Ours turned
// red and could be hidden all the same: a student who had hidden it was told
// nothing before the module closed.
//
// RUN, not read. Countdown is lifted out of the exam screen and drawn with a
// small stand-in for React - state and refs by the order they are asked for,
// effects after the draw - and with a clock this test moves by hand.

describe("the exam clock in the last five minutes", () => {
  const screen = readFileSync(
    path.join(path.resolve(__dirname, ".."), "src/components/mock/ExamScreen.tsx"),
    "utf8"
  )
    .split("\r\n")
    .join("\n");
  const lifted = (name: string) => {
    const at = screen.indexOf(`function ${name}(`);
    assert.notEqual(at, -1, `${name} is not in the exam screen any more`);
    return screen.slice(at, screen.indexOf("\n}\n", at) + 3);
  };
  const js = ts.transpileModule(`${lifted("formatClock")}\n${lifted("Countdown")}\nexports.Countdown = Countdown;`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    fileName: "Countdown.tsx",
  }).outputText;

  type Props = Record<string, unknown>;
  type Node = { type: unknown; props: Props };
  const MINUTE = 60_000;

  // One module, opened with this much time left. What the strip shows is read
  // back as `shown`: "hide" is the clock with its Hide button, "show" the button
  // that brings it back, "last" the clock that has no button.
  function sit(remainingMs: number) {
    const cells: unknown[] = [];
    let slot = 0;
    let changed = false;
    let pending: (() => void)[] = [];
    let ticks: (() => void)[] = [];
    let now = 0;
    const jsx = (type: unknown, props: Props) => ({ type, props });
    const react = {
      useState(first: unknown) {
        const at = slot++;
        if (!(at in cells)) cells[at] = typeof first === "function" ? (first as () => unknown)() : first;
        const set = (value: unknown) => {
          if (Object.is(cells[at], value)) return;
          cells[at] = value;
          changed = true;
        };
        return [cells[at], set];
      },
      useRef(first: unknown) {
        const at = slot++;
        cells[at] ??= { current: first };
        return cells[at];
      },
      useEffect(run: () => (() => void) | void, deps: unknown[]) {
        const at = slot++;
        const before = cells[at] as { deps: unknown[]; stop: (() => void) | void } | undefined;
        if (before && deps.every((dep, i) => Object.is(dep, before.deps[i]))) return;
        pending.push(() => {
          before?.stop?.();
          cells[at] = { deps, stop: run() };
        });
      },
    };
    const exported: { Countdown?: (props: Props) => unknown } = {};
    const load = vm.runInThisContext(
      `(function (exports, require, useState, useRef, useEffect, clockMayBeHidden, ClockButton, ShowClockButton, LastMinutesClock, performance, setInterval, clearInterval, examClockAnchors, useT) {\n${js}\n})`
    ) as (...args: unknown[]) => void;
    load(
      exported,
      () => ({ jsx, jsxs: jsx, Fragment: "fragment" }),
      react.useState,
      react.useRef,
      react.useEffect,
      clockMayBeHidden,
      "hide",
      "show",
      "last",
      { now: () => now },
      (tick: () => void) => {
        ticks.push(tick);
        return tick;
      },
      (tick: () => void) => {
        ticks = ticks.filter((t) => t !== tick);
      },
      createAnchorMemory(() => now),
      // The screen's words, in English: what the checks below listen for.
      () => makeT("en")
    );

    const flat = (node: unknown): Node[] => {
      if (Array.isArray(node)) return node.flatMap(flat);
      if (!node || typeof node !== "object") return [];
      const { type, props } = node as Node;
      return [node as Node, ...(type === "fragment" ? flat(props.children) : [])];
    };
    const seen = { shown: "", time: "", said: [] as string[], ended: 0, region: false };
    let clock: Node | undefined;
    const props: Props = {
      anchorKey: "read-1",
      remainingAtLoadMs: remainingMs,
      visible: true,
      onHide: () => redraw({ visible: false }),
      onShow: () => redraw({ visible: true }),
      onExpire: () => (seen.ended += 1),
    };
    function draw() {
      let nodes: Node[] = [];
      do {
        changed = false;
        slot = 0;
        pending = [];
        nodes = flat(exported.Countdown!(props));
      } while (changed);
      for (const effect of pending) effect();
      clock = nodes.find(({ type }) => type === "hide" || type === "show" || type === "last");
      seen.shown = String(clock?.type);
      seen.time = String(clock?.props.time ?? "");
      const region = nodes.find(({ props: p }) => p.role === "status");
      seen.region = region !== undefined;
      const words = String(region?.props.children ?? "");
      // A screen reader speaks when the words in the region change to new ones.
      if (words !== (seen.said.at(-1) ?? "")) seen.said.push(words);
    }
    function redraw(change: Props) {
      Object.assign(props, change);
      draw();
    }
    draw();
    return {
      seen,
      press: () => (clock!.props.onClick as () => void)(),
      canPress: () => typeof clock!.props.onClick === "function",
      // Four ticks a second, as in the browser.
      wait(ms: number) {
        for (let passed = 0; passed < ms; passed += 250) {
          now += 250;
          for (const tick of [...ticks]) tick();
          if (changed) draw();
        }
      },
      // A new server read comes with its own key, as on the exam screen.
      serverSays: (ms: number) => redraw({ remainingAtLoadMs: ms, anchorKey: `read-at-${now}` }),
    };
  }

  test("before them it is hidden and shown as the student likes", () => {
    const sitting = sit(35 * MINUTE);
    assert.equal(sitting.seen.shown, "hide");
    sitting.press();
    assert.equal(sitting.seen.shown, "show");
    sitting.wait(10 * MINUTE);
    assert.equal(sitting.seen.shown, "show");
    sitting.press();
    assert.equal(sitting.seen.shown, "hide");
    assert.equal(sitting.seen.time, "25:00");
    assert.deepEqual(sitting.seen.said, []);
  });

  test("a hidden clock comes back by itself at 5:00, and there is nothing to hide it with", () => {
    const sitting = sit(35 * MINUTE);
    sitting.press();
    sitting.wait(30 * MINUTE - 250);
    assert.equal(sitting.seen.shown, "show", "it came back early");
    sitting.wait(250);
    assert.equal(sitting.seen.shown, "last");
    assert.equal(sitting.seen.time, "5:00");
    assert.equal(sitting.canPress(), false);
  });

  test("a clock that was never hidden loses its Hide at the same moment", () => {
    const sitting = sit(6 * MINUTE);
    sitting.wait(MINUTE - 250);
    assert.equal(sitting.seen.shown, "hide");
    sitting.wait(250);
    assert.equal(sitting.seen.shown, "last");
    assert.equal(sitting.canPress(), false);
  });

  test("a screen reader is told once, in a region that was there before the words", () => {
    const sitting = sit(6 * MINUTE);
    assert.equal(sitting.seen.region, true, "a region that arrives with its words is mostly not read out");
    sitting.wait(6 * MINUTE);
    assert.equal(sitting.seen.said.length, 1);
    assert.match(sitting.seen.said[0], /last five minutes/i);
  });

  test("the server handing back a second does not hide it again or say it twice", () => {
    // The check runs once a minute from the start of the module, so it lands on
    // the five-minute mark, and its answer is as old as the phone is slow.
    const sitting = sit(35 * MINUTE);
    sitting.press();
    sitting.wait(30 * MINUTE + 500);
    sitting.serverSays(5 * MINUTE + 900);
    assert.equal(sitting.seen.time, "5:01");
    assert.equal(sitting.seen.shown, "last");
    sitting.wait(2000);
    assert.equal(sitting.seen.shown, "last");
    assert.equal(sitting.seen.said.length, 1);
  });

  test("a server check long before them does not start them early", () => {
    // The new time minus the old elapsed count is up to a minute too low, for
    // the one draw in which React puts the count back to nothing.
    const sitting = sit(7 * MINUTE);
    sitting.press();
    sitting.wait(MINUTE);
    sitting.serverSays(6 * MINUTE - 400);
    assert.equal(sitting.seen.shown, "show");
    sitting.wait(250);
    assert.equal(sitting.seen.shown, "show");
    assert.deepEqual(sitting.seen.said, []);
  });

  test("a page opened inside them shows the clock from the first moment", () => {
    const sitting = sit(3 * MINUTE);
    assert.equal(sitting.seen.shown, "last");
    assert.equal(sitting.seen.time, "3:00");
  });

  test("the module is still handed in at zero, once, whatever the student hid", () => {
    const sitting = sit(6 * MINUTE);
    sitting.press();
    sitting.wait(6 * MINUTE - 250);
    assert.equal(sitting.seen.ended, 0);
    sitting.wait(5000);
    assert.equal(sitting.seen.ended, 1);
    assert.equal(sitting.seen.time, "0:00");
  });
});

// E2: after a hand-in that failed, the exam clock jumped back up to the time
// left at the last server read.
describe("the exam clock counts from the server read, not from a mount", () => {
  test("a countdown mounted again for the same read keeps the time that has passed", () => {
    let t = 1000;
    const memory = createAnchorMemory(() => t);
    assert.equal(memory.elapsedSince("read-1"), 0, "the first countdown starts at the read");
    t += 5 * 60_000; // five minutes of an offline module, then a failed hand-in
    assert.equal(memory.elapsedSince("read-1"), 5 * 60_000, "the new countdown gave the five minutes back");
  });

  test("a new server read starts from its own moment", () => {
    let t = 0;
    const memory = createAnchorMemory(() => t);
    memory.firstSeenAt("read-1");
    t = 60_000;
    assert.equal(memory.elapsedSince("read-2"), 0);
  });

  test("a failed hand-in at 0:00 is tried again after a pause that grows and stops growing", () => {
    const delays = [1, 2, 3, 4, 5, 6, 10].map(handInRetryDelayMs);
    assert.deepEqual(delays, [2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  test("the exam screen gives each countdown the key of its server read", () => {
    const screen = readFileSync(path.join(__dirname, "..", "src/components/mock/ExamScreen.tsx"), "utf8");
    assert.match(screen, /examClockAnchors\.firstSeenAt\(anchorKey\)/);
    assert.match(screen, /anchorKey=\{/);
    assert.match(screen, /handInRetryDelayMs\(/);
  });
});

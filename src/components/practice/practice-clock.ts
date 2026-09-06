"use client";

import { useState, useSyncExternalStore } from "react";

// ONE INTERVAL, AND NOTHING ABOVE THE CLOCK RE-RENDERS.
//
// QuestionScreen used to hold both clocks as its own state:
//
//     const [seconds, setSeconds] = useState(0);
//     const [totalSeconds, setTotalSeconds] = useState(session?.elapsedSeconds ?? 0);
//     ...
//     setInterval(() => { setSeconds(s => s + 1); setTotalSeconds(s => s + 1); }, 1000)
//
// Two setState calls a second on the component that renders the ENTIRE
// question surface - the top bar, both progress strips, QuestionBody with its
// MathML, the annotatable passage, the split-pane drag logic, the answer
// list, the action bar, the explanation sheet and the mounted-but-hidden
// calculator. Nothing in src/components uses React.memo, so all of it
// re-rendered and re-diffed every second, for the whole length of every
// practice session, on the low-end Android phones this product is built for.
//
// The mock exam already had the right shape: ExamScreen's Countdown owns its
// own ticking state in a leaf, so the screen above it never re-renders. This
// is the same idea, made shareable, because practice has TWO clocks that are
// read in three different places.
//
// The values live in a plain mutable closure and components subscribe with
// useSyncExternalStore. The interval calls tick() and no setState happens at
// all - only the two little components actually displaying a number re-render.
// The screen keeps owning the clock, exactly as ExamTimer's own comment
// requires ("a timer with a private setInterval is a timer nothing else in
// the app can see"); what changes is that owning it no longer costs a render
// of everything else.
//
// Reading the value outside React - clock.questionSeconds() when recording a
// result - is deliberate and is a bonus of this shape: it is always the
// current number, never a stale closure from whichever render a callback was
// created in.

export type PracticeClock = {
  subscribe: (onChange: () => void) => () => void;
  /** Seconds on the CURRENT question. Reset by every navigation. */
  questionSeconds: () => number;
  /** Seconds across the whole run, seeded from the server so a refresh does
   *  not hand the student a fresh stopwatch. */
  totalSeconds: () => number;
  tick: () => void;
  resetQuestion: () => void;
};

export function createPracticeClock(initialTotal: number): PracticeClock {
  let question = 0;
  let total = initialTotal;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) listener();
  };

  return {
    subscribe(onChange) {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    questionSeconds: () => question,
    totalSeconds: () => total,
    tick() {
      question += 1;
      total += 1;
      emit();
    },
    resetQuestion() {
      // Guarded so navigating twice in the same second does not notify
      // subscribers for a value that did not change.
      if (question === 0) return;
      question = 0;
      emit();
    },
  };
}

/**
 * Creates the clock once for the life of the screen.
 *
 * useState with a lazy initialiser rather than the useRef-and-fill-it-in
 * pattern: React 19 forbids touching a ref during render, and a lazy
 * initialiser is the supported way to build a stable object exactly once. The
 * setter is deliberately discarded - this state is never written, so it never
 * causes a render, which is the entire purpose of this file.
 */
export function usePracticeClock(initialTotal: number): PracticeClock {
  const [clock] = useState(() => createPracticeClock(initialTotal));
  return clock;
}

// getSnapshot and getServerSnapshot are the same function on purpose. On the
// server the closure still holds its initial values - 0 for the question and
// the server-provided elapsed total for the run - so the first client render
// matches the HTML and there is no hydration mismatch to paper over.

export function useQuestionSeconds(clock: PracticeClock): number {
  return useSyncExternalStore(clock.subscribe, clock.questionSeconds, clock.questionSeconds);
}

export function useTotalSeconds(clock: PracticeClock): number {
  return useSyncExternalStore(clock.subscribe, clock.totalSeconds, clock.totalSeconds);
}

"use client";

import { PauseIcon, PlayIcon } from "@/components/practice/exam-icons";

// The Bluebook clock (spec items 10-12): mm:ss, with a pause control and a
// Hide control beneath it, and a Show button in its place once hidden.
//
// This component owns NO interval. It renders whatever number it is handed.
// That is the whole point: a timer with a private setInterval is a timer
// nothing else in the app can see, which is exactly how a "paused" clock ends
// up disagreeing with the server about how long a module really took. The
// owner of the screen owns the clock; when Agent 5 makes the exam clock
// server-authoritative, it passes a different number in here and nothing in
// this file changes.
export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function ExamTimer({
  seconds,
  paused,
  onTogglePause,
  hidden,
  onToggleHidden,
}: {
  seconds: number;
  paused: boolean;
  onTogglePause: () => void;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  // Every control here is at least 44x44 (CLAUDE.md #6), and min-w-11 says so
  // in the class rather than leaving it to the label: "Hide" in 12px text with
  // px-2 measured 41.5px wide, under the minimum. Show is wider than 44px on
  // its own and carries the class anyway, so the rule holds by construction.
  //
  // Width cost on the practice top bar (ExamTopBar.tsx): the clock column is
  // 88px, the 44px pause button beside the 44px Hide. That bar gives the
  // shortfall to its left group, never to the tools - see its header.
  if (hidden) {
    return (
      <div className="flex shrink-0 flex-col items-center justify-center">
        <button
          type="button"
          onClick={onToggleHidden}
          className="min-h-11 min-w-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
        >
          Show
        </button>
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col items-center">
      {/* tabular-nums so the strip does not twitch sideways every second as
          the digits change width. */}
      <span
        className="font-heading text-base leading-6 tabular-nums text-text"
        role="timer"
        aria-live="off"
        aria-label={`${formatClock(seconds)} elapsed${paused ? ", paused" : ""}`}
      >
        {formatClock(seconds)}
      </span>
      <div className="flex items-center">
        <button
          type="button"
          onClick={onTogglePause}
          aria-pressed={paused}
          aria-label={paused ? "Resume the timer" : "Pause the timer"}
          title={paused ? "Resume" : "Pause"}
          className={`flex min-h-11 min-w-11 items-center justify-center ${
            paused ? "text-yellow" : "text-text-2 hover:text-text"
          }`}
        >
          {paused ? <PlayIcon className="h-4 w-4" /> : <PauseIcon className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleHidden}
          className="min-h-11 min-w-11 px-2 text-xs text-text-2 hover:text-text"
        >
          Hide
        </button>
      </div>
    </div>
  );
}

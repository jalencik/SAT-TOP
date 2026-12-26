"use client";

import { TimerIcon } from "@/components/app/icons";
import { PauseIcon, PlayIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

// The clock in the strip above every question.
//
// The time IS the button that hides it, with the word under the digits, the
// way the real exam has it. The two used to be stacked rows, 68px in a 56px
// strip, so a phone cut the bottom one off.
//
// Its three faces - the clock, the button that brings it back, the clock that
// cannot be hidden - are one box, so changing between them moves nothing. Under
// 360px the box is narrower: on Math the wide one lay over Exit.
//
// Nothing here counts: the screen owns the clock and hands the number in, so
// one tick a second re-renders this and not the question.

// Hours from 100 minutes on: "1h 40", and "25h" from ten. A set that was left
// open keeps counting, and "1505:03" covered most of Exit on a 320px phone.
export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  if (m >= 100) {
    const h = Math.floor(m / 60);
    return h >= 10 ? `${h}h` : `${h}h ${(m % 60).toString().padStart(2, "0")}`;
  }
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// tabular-nums: the strip must not twitch sideways once a second.
const DIGITS = "font-heading text-lg leading-[1.375rem] font-semibold tabular-nums max-[359px]:text-base";

// The mock exam's countdown is drawn with this one too.
export function ClockButton({
  time,
  note,
  label,
  onClick,
}: {
  time: string;
  // The word under the digits.
  note: string;
  // Begins with what a press does. Not role="timer": this control hides the
  // clock, and calling it one would leave the control without a name.
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex min-h-11 min-w-16 shrink-0 flex-col items-center justify-center rounded-control px-1 hover:bg-surface max-[359px]:min-w-14 max-[359px]:px-0"
    >
      <span className={`${DIGITS} text-text`}>{time}</span>
      <span className="text-xs leading-4 text-text-2">{note}</span>
    </button>
  );
}

// In place of the clock while it is hidden: the picture where the digits were
// and the word where "Hide" was.
export function ShowClockButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("Show the time")}
      className="flex min-h-11 min-w-16 shrink-0 flex-col items-center justify-center rounded-control px-1 text-text-2 hover:bg-surface hover:text-text max-[359px]:min-w-14 max-[359px]:px-0"
    >
      <TimerIcon className="my-px h-5 w-5" />
      <span className="text-xs leading-4">{t("Show")}</span>
    </button>
  );
}

// The clock of an exam's last five minutes: red, and with nothing to press,
// because it cannot be hidden any more (clockMayBeHidden in lib/practice-timing).
// The line that said "Hide" keeps its height, so the digits stay where they were.
export function LastMinutesClock({ time, label }: { time: string; label: string }) {
  return (
    <div
      role="timer"
      aria-label={label}
      className="flex min-h-11 min-w-16 shrink-0 flex-col items-center justify-center px-1 max-[359px]:min-w-14 max-[359px]:px-0"
    >
      <span className={`${DIGITS} text-red`}>{time}</span>
      <span className="h-4" />
    </div>
  );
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
  const t = useT();
  if (hidden) return <ShowClockButton onClick={onToggleHidden} />;

  const time = formatClock(seconds);
  return (
    <div className="flex shrink-0 items-center">
      <ClockButton
        time={time}
        note={paused ? t("Paused") : t("Hide")}
        label={paused ? t("Hide the time, {time}, paused", { time }) : t("Hide the time, {time}", { time })}
        onClick={onToggleHidden}
      />
      <button
        type="button"
        onClick={onTogglePause}
        aria-pressed={paused}
        aria-label={paused ? t("Resume the timer") : t("Pause the timer")}
        title={paused ? t("Resume") : t("Pause")}
        className={`flex min-h-11 min-w-11 items-center justify-center rounded-control ${
          paused ? "bg-lift text-text" : "text-text-2 hover:bg-surface hover:text-text"
        }`}
      >
        {paused ? <PlayIcon className="h-5 w-5" /> : <PauseIcon className="h-5 w-5" />}
      </button>
    </div>
  );
}

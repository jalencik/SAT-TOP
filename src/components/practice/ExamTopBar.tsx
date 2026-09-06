"use client";

import { useEffect } from "react";
import Link from "next/link";
import { MountainIcon, ArrowLeftIcon, SavedIcon } from "@/components/app/icons";
import { CalculatorIcon, ReferenceIcon, CloseIcon } from "@/components/practice/exam-icons";
import { ExamTimer } from "@/components/practice/ExamTimer";
import { type PracticeClock, useTotalSeconds } from "@/components/practice/practice-clock";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BatteryIndicator } from "@/components/practice/BatteryIndicator";
import { warmDesmos, prefetchDesmosNow } from "@/components/practice/DesmosCalculator";

// The Bluebook navigation strip (spec items 8, 10-12, 14-21, 23, 54-55).
//
// Three regions, and the timer is the middle one: both side regions are
// flex-1 from a zero basis, so they take equal width and the clock sits dead
// centre without any measuring.
//
// Everything here is >=44x44 (CLAUDE.md #6). At 375px the strip carries Back,
// the mountain, the clock, the two tools, Mark and More with about 11px to
// spare, which is why the labels - not the controls - are what disappear on a
// phone.

export type ExamToolsState = {
  calculatorOpen: boolean;
  onToggleCalculator: () => void;
  referenceOpen: boolean;
  onToggleReference: () => void;
};

// The only thing on this strip that changes every second, and therefore the
// only thing that should re-render every second. It subscribes to the screen's
// clock so the tick stops at this component instead of travelling up to
// QuestionScreen and re-rendering the whole question surface with it.
//
// ExamTimer itself still owns no interval and still just renders the number it
// is handed - see its own comment on why that matters.
function LiveExamTimer({
  clock,
  paused,
  onTogglePause,
  hidden,
  onToggleHidden,
}: {
  clock: PracticeClock;
  paused: boolean;
  onTogglePause: () => void;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  const seconds = useTotalSeconds(clock);
  return (
    <ExamTimer
      seconds={seconds}
      paused={paused}
      onTogglePause={onTogglePause}
      hidden={hidden}
      onToggleHidden={onToggleHidden}
    />
  );
}

export function ExamTopBar({
  backHref,
  backLabel = "Go back",
  moduleLabel,
  clock,
  timerPaused,
  onToggleTimerPause,
  timerHidden,
  onToggleTimerHidden,
  // Optional on purpose. Wave 1 moved the single Mark for Review control into
  // QuestionHeaderBar, directly above the question - see
  // QuestionScreen.toggleBookmark for why there is only one bookmark now. A
  // caller that still wants Mark up here (the mock exam, say, which has no
  // QuestionHeaderBar of its own) can pass both; QuestionScreen's practice
  // surface passes neither, and this strip simply renders no Mark button.
  marked,
  onToggleMark,
  // Null on Reading & Writing. The real exam gives a student the calculator
  // and the reference sheet in the Math modules only, and on a 375px R&W
  // screen the two panes need every pixel the strip is not using.
  tools,
  focusActive,
  onToggleFocusMode,
  onBugReport,
  interruptions,
  bannerVisible,
  onDismissBanner,
}: {
  backHref: string;
  backLabel?: string;
  moduleLabel: string;
  clock: PracticeClock;
  timerPaused: boolean;
  onToggleTimerPause: () => void;
  timerHidden: boolean;
  onToggleTimerHidden: () => void;
  marked?: boolean;
  onToggleMark?: () => void;
  tools: ExamToolsState | null;
  focusActive: boolean;
  onToggleFocusMode: () => void;
  onBugReport: () => void;
  interruptions: number;
  bannerVisible: boolean;
  onDismissBanner: () => void;
}) {
  // tools is non-null only on Math, which is the only place the calculator
  // exists - so this is "a Math question is on screen", not "warm it
  // everywhere". Deferred to idle so it never competes with the question
  // itself for the connection; warmDesmos then decides for itself whether this
  // particular connection can afford the download at all.
  const mathTools = tools !== null;
  useEffect(() => {
    if (!mathTools) return;
    const idle = window.requestIdleCallback;
    if (idle) {
      const handle = idle(() => warmDesmos(), { timeout: 3000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    // Safari has no requestIdleCallback. A plain timeout is a fair stand-in
    // here: the work is one script tag, and 2s is well past first paint.
    const timer = window.setTimeout(warmDesmos, 2000);
    return () => window.clearTimeout(timer);
  }, [mathTools]);

  return (
    <>
      <div className="flex min-h-14 shrink-0 items-center gap-1 border-b border-divider px-2 sm:gap-2 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <Link
            href={backHref}
            aria-label={backLabel}
            title={backLabel}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[2px] border border-divider text-sm text-text-2 hover:text-text sm:px-3"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            <span className="hidden lg:inline">{backLabel}</span>
          </Link>
          {/* Spec items 54-55: our mark sits directly above the question, so a
              student reading it knows whose product they are inside. */}
          <MountainIcon className="h-5 w-5 shrink-0 text-yellow" aria-hidden="true" />
          <span className="hidden truncate text-sm text-text-2 md:block">{moduleLabel}</span>
        </div>

        <LiveExamTimer
          clock={clock}
          paused={timerPaused}
          onTogglePause={onToggleTimerPause}
          hidden={timerHidden}
          onToggleHidden={onToggleTimerHidden}
        />

        <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
          {tools && (
            <>
              <ToolButton
                active={tools.calculatorOpen}
                onClick={tools.onToggleCalculator}
                label="Calculator"
                icon={<CalculatorIcon className="h-5 w-5" />}
                // Hover on a desktop, finger-down on a phone. Both land before
                // the click does, and both mean the same thing - this student
                // is about to want the calculator - so the 2 MB download gets a
                // head start instead of beginning from zero on the tap.
                onIntent={prefetchDesmosNow}
              />
              <ToolButton
                active={tools.referenceOpen}
                onClick={tools.onToggleReference}
                label="Reference"
                icon={<ReferenceIcon className="h-5 w-5" />}
              />
            </>
          )}

          {onToggleMark && (
            <button
              type="button"
              onClick={onToggleMark}
              aria-pressed={marked}
              aria-label={marked ? "Remove the review mark" : "Mark this question for review"}
              title={marked ? "Marked for review" : "Mark for review"}
              className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[2px] border text-sm sm:px-3 ${
                marked ? "border-yellow text-yellow" : "border-divider text-text-2 hover:text-text"
              }`}
            >
              <SavedIcon className="h-4 w-4" />
              <span className="hidden lg:inline">{marked ? "Marked" : "Mark for review"}</span>
            </button>
          )}

          {/* Battery sits directly above the More button, and only in focus
              mode (spec item 23). It renders nothing at all on browsers
              without navigator.getBattery. */}
          <div className="flex shrink-0 flex-col items-center gap-0.5">
            {focusActive && <BatteryIndicator />}
            <MoreMenu
              focusActive={focusActive}
              onToggleFocusMode={onToggleFocusMode}
              onBugReport={onBugReport}
            />
          </div>
        </div>
      </div>

      {/* Calm and factual, never punitive: it reports, it does not accuse, and
          it takes itself off screen after a few seconds. */}
      {bannerVisible && (
        <div
          role="status"
          className="flex min-h-11 shrink-0 items-center gap-2 border-b border-divider bg-surface px-3 text-sm text-text-2 sm:px-4"
        >
          <span className="min-w-0">
            You left the question. Focus mode: {interruptions}{" "}
            {interruptions === 1 ? "interruption" : "interruptions"}.
          </span>
          <button
            type="button"
            onClick={onDismissBanner}
            aria-label="Dismiss this notice"
            className="ml-auto flex min-h-11 min-w-11 shrink-0 items-center justify-center text-text-3 hover:text-text"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}

function ToolButton({
  active,
  onClick,
  label,
  icon,
  onIntent,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
  // Fired when the pointer arrives, before any click. Optional, because only
  // the calculator has anything expensive to start early.
  onIntent?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerEnter={onIntent}
      onPointerDown={onIntent}
      onFocus={onIntent}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] border ${
        active ? "border-blue text-blue" : "border-divider text-text-2 hover:text-text"
      }`}
    >
      {icon}
    </button>
  );
}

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
// flex-1 from a zero basis, so when there is room they take equal width and
// the clock sits dead centre without any measuring.
//
// ON A PHONE THERE IS NOT ROOM, AND THE CLOCK MOVES - NEVER THE TOOLS.
// Everything here is >=44x44 (CLAUDE.md #6), which is why the labels, not the
// controls, are what disappear on a phone. Measured with the real fonts
// (2026-10-01): the practice clock column is 88px (its 44px pause button
// beside the 44px "Hide" - Hide was 41.5px wide until it got min-w-11), and on
// Math the right group is Calculator, Reference and More - three 44px boxes
// and two 4px gaps, 140px, or 155px once focus mode puts "100%+" above More.
// Equal halves give each side (width - 16 padding - 8 gaps - 88) / 2: 131.5px
// at 375, 124px at 360, 104px at 320. All short of 140. The right group used to be min-w-0 too, so it was squeezed below its
// own buttons and justify-end spilled them LEFT, onto the clock: 3px into it
// at 375, 11px at 360 (where the Calculator's border crossed "Hide" and took
// its taps), 31px at 320, and 18-46px with the battery showing. This comment
// used to say "about 11px to spare at 375"; that sum forgot the equal-halves
// split.
//
// So the right group is min-w-fit - never narrower than its tools - and the
// left group absorbs the shortfall. The clock sits left of centre on a phone
// (8.5px at 375, 16px at 360, 36px at 320) and keeps its 4px gap from the
// tools at every width. At 320 on Math the left group is 68px, under the 70px
// (4.375rem) Back and the mountain need together, so the mountain hides by its
// container query and Back stays. See the left group for how it gives way.
//
// Mark, if a caller ever passes it, adds 48px to the right group; nothing
// passes it today (see the prop's comment), and on Math at 320 it would not
// fit beside Back.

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
  // particular connection can afford the download at all. It only ever
  // DOWNLOADS - running 4 MB of calculator mid-question froze taps, so the run
  // waits for the button (see warmDesmos).
  const mathTools = tools !== null;
  useEffect(() => {
    if (!mathTools) return;
    const idle = window.requestIdleCallback;
    if (idle) {
      const handle = idle(() => warmDesmos(), { timeout: 3000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    // Safari has no requestIdleCallback. A plain timeout is a fair stand-in
    // here: the work is a few <link> tags that run no calculator code, and 2s
    // is well past first paint. (Safari also has no navigator.connection, so
    // warmDesmos only preconnects there - see canAffordPrefetch.)
    const timer = window.setTimeout(warmDesmos, 2000);
    return () => window.clearTimeout(timer);
  }, [mathTools]);

  return (
    <>
      <div
        data-bar="top"
        className="flex min-h-14 shrink-0 items-center gap-1 border-b border-divider px-2 sm:gap-2 sm:px-4"
      >
        {/* The region that gives way when a phone is too narrow for equal
            halves (see the header). It holds Back (44px), a 6px gap and the
            20px mountain: 70px. At 320 with focus mode's battery showing it
            gets only ~55px, and a flex row that is too small does not
            squash its children - it spills them right, under the clock. So
            this group is a size container and the mountain is hidden below
            exactly the 4.375rem it needs (container-queried, because only
            THIS group's width decides whether it fits). Back never shrinks
            or hides; below ~310px with the battery (~295px without) even
            Back no longer fits beside the clock, and no phone this app
            targets is that narrow. */}
        <div className="@container flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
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
          <MountainIcon className="h-5 w-5 shrink-0 text-yellow @max-[4.375rem]:hidden" aria-hidden="true" />
          <span className="hidden truncate text-sm text-text-2 md:block">{moduleLabel}</span>
        </div>

        <LiveExamTimer
          clock={clock}
          paused={timerPaused}
          onTogglePause={onToggleTimerPause}
          hidden={timerHidden}
          onToggleHidden={onToggleTimerHidden}
        />

        {/* min-w-fit, NOT min-w-0. With min-w-0 this group took exactly half
            the leftover width even when its buttons needed more, and
            justify-end pushed the overflow LEFT, over the clock - where the
            Calculator, coming later in the DOM, stole taps meant for "Hide".
            Every child below is shrink-0, so "fit" is the true width of the
            tools and the left group absorbs the difference instead. */}
        <div className="flex min-w-fit flex-1 items-center justify-end gap-1 sm:gap-2">
          {tools && (
            <>
              <ToolButton
                active={tools.calculatorOpen}
                onClick={tools.onToggleCalculator}
                label="Calculator"
                icon={<CalculatorIcon className="h-5 w-5" />}
                // Hover on a desktop, finger-down on a phone. Both land before
                // the click does, and both mean the same thing - this student
                // is about to want the calculator - so the ~1 MB download (or,
                // if the idle prefetch already fetched it, running it) gets a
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

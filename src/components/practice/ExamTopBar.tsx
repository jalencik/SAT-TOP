"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon, VocabIcon } from "@/components/app/icons";
import { CalculatorIcon, ReferenceIcon, CloseIcon } from "@/components/practice/exam-icons";
import { ExamTimer } from "@/components/practice/ExamTimer";
import { type PracticeClock, useTotalSeconds } from "@/components/practice/practice-clock";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BatteryIndicator } from "@/components/practice/BatteryIndicator";
import { QuestionBar, BarButton } from "@/components/practice/QuestionBar";
import { warmDesmos, prefetchDesmosNow } from "@/components/practice/DesmosCalculator";
import { useT } from "@/lib/i18n/client";

export type ExamToolsState = {
  calculatorOpen: boolean;
  onToggleCalculator: () => void;
  referenceOpen: boolean;
  onToggleReference: () => void;
};

// The only thing on this strip that changes every second, so the only thing
// that re-renders every second: the tick stops here instead of travelling
// through QuestionScreen and taking the whole question with it.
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

// Practice's top strip. The mock exam fills the same strip in ExamScreen.tsx.
export function ExamTopBar({
  backHref,
  moduleLabel,
  clock,
  timerPaused,
  onToggleTimerPause,
  timerHidden,
  onToggleTimerHidden,
  tools,
  onAddVocab,
  focusActive,
  onToggleFocusMode,
  onBugReport,
  showClock = true,
  interruptions,
  bannerVisible,
  onDismissBanner,
  pageSwitch,
  children,
}: {
  backHref: string;
  moduleLabel: string;
  clock: PracticeClock;
  timerPaused: boolean;
  onToggleTimerPause: () => void;
  timerHidden: boolean;
  onToggleTimerHidden: () => void;
  // Null on Reading & Writing: the real exam has the calculator and the
  // reference sheet in the Math modules only.
  tools: ExamToolsState | null;
  // Reading & Writing's own tool, in the same place.
  onAddVocab?: () => void;
  focusActive: boolean;
  onToggleFocusMode: () => void;
  onBugReport: () => void;
  // False where a set has no running clock to show (Dec 26 audit, F-017 and
  // F-018): an untimed set promised "No clock", and a timed one already counts
  // down beside the question, so a second clock counting up only confused.
  showClock?: boolean;
  interruptions: number;
  bannerVisible: boolean;
  onDismissBanner: () => void;
  pageSwitch?: boolean;
  children?: ReactNode;
}) {
  // A Math question is on screen, so the calculator may be wanted. Left until
  // the browser is idle, and warmDesmos decides for itself whether this
  // connection can afford the download. It only ever DOWNLOADS: running 4 MB of
  // calculator in the middle of a question froze taps, so running it waits for
  // the button.
  const t = useT();
  const mathTools = tools !== null;
  useEffect(() => {
    if (!mathTools) return;
    const idle = window.requestIdleCallback;
    if (idle) {
      const handle = idle(() => warmDesmos(), { timeout: 3000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    // Safari has no requestIdleCallback. Two seconds is long enough for the
    // question to be on screen first.
    const timer = window.setTimeout(warmDesmos, 2000);
    return () => window.clearTimeout(timer);
  }, [mathTools]);

  return (
    <QuestionBar
      start={
        <>
          {/* Read as a button (Dec 26, the owner: "exit button right over there
              kinda looks faint"). It was grey words on the bar; now the bar's own text colour
              with an arrow on a soft plate, in the same place and size. */}
          <Link
            href={backHref}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-control bg-text/10 px-3 text-base font-medium text-text transition-colors duration-150 hover:bg-text/20"
          >
            <ArrowLeftIcon className="h-4 w-4" strokeWidth={2.25} />
            {t("Exit")}
          </Link>
          <span className="hidden min-w-0 truncate text-sm text-text-2 md:block">{moduleLabel}</span>
        </>
      }
      clock={
        showClock ? (
          <LiveExamTimer
            clock={clock}
            paused={timerPaused}
            onTogglePause={onToggleTimerPause}
            hidden={timerHidden}
            onToggleHidden={onToggleTimerHidden}
          />
        ) : null
      }
      end={
        <>
          {tools && (
            <>
              <BarButton
                active={tools.calculatorOpen}
                onClick={tools.onToggleCalculator}
                label={t("Calculator")}
                shortLabel={t("Calc")}
                icon={<CalculatorIcon className="h-5 w-5" />}
                onIntent={prefetchDesmosNow}
              />
              <BarButton
                active={tools.referenceOpen}
                onClick={tools.onToggleReference}
                label={t("Reference")}
                icon={<ReferenceIcon className="h-5 w-5" />}
              />
            </>
          )}
          {onAddVocab && (
            <BarButton
              onClick={onAddVocab}
              label={t("Add a word")}
              shortLabel={t("Word")}
              icon={<VocabIcon className="h-5 w-5" />}
            />
          )}
          {/* The battery is over the menu, and only in focus mode: that is when
              the browser covers the phone's own. */}
          <div className="flex shrink-0 flex-col items-center">
            {focusActive && <BatteryIndicator />}
            <MoreMenu
              focusActive={focusActive}
              onToggleFocusMode={onToggleFocusMode}
              onBugReport={onBugReport}
              pageSwitch={pageSwitch}
            />
          </div>
        </>
      }
    >
      {children}
      {/* Calm and factual: it reports, it does not accuse, and it goes away by
          itself. Nothing in focus mode is prevented, only noticed. */}
      {bannerVisible && (
        <div
          role="status"
          className="flex min-h-11 items-center gap-2 bg-surface px-3 text-sm text-text-2 sm:px-4"
        >
          <span className="min-w-0">
            {interruptions === 1
              ? t("You left the question. Focus mode: {n} interruption.", { n: interruptions })
              : t("You left the question. Focus mode: {n} interruptions.", { n: interruptions })}
          </span>
          <button
            type="button"
            onClick={onDismissBanner}
            aria-label={t("Dismiss this notice")}
            className="ml-auto flex min-h-11 min-w-11 shrink-0 items-center justify-center text-text-3 hover:text-text"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </QuestionBar>
  );
}

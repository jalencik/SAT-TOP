"use client";

import type { ReactNode } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/app/icons";
import { ChevronUpIcon } from "@/components/practice/exam-icons";
import { BottomBar, BACK_BUTTON, MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { useLocale, useT } from "@/lib/i18n/client";

// Under every question of practice and the mock exam: back, where you are, and
// the one yellow button that is always the next thing to do.
export function ExamActionBar({
  onPrevious,
  previousDisabled,
  onNext,
  nextLabel,
  nextDisabled = false,
  positionLabel,
  onOpenNavigator,
  navigatorOpen,
  children,
}: {
  onPrevious: () => void;
  previousDisabled: boolean;
  onNext: () => void;
  // "Next", "Check", "Finish", "Review"... The button is one width whatever it
  // says, so a word that changes under a finger moves nothing.
  nextLabel: string;
  nextDisabled?: boolean;
  positionLabel: ReactNode;
  onOpenNavigator: () => void;
  // Whether the list this opens is on screen, for a screen reader. Optional so
  // a screen that has not worked it out says nothing instead of "collapsed".
  navigatorOpen?: boolean;
  // What the last press led to: "Correct", with its buttons. A row of its own
  // above the others on a phone, in the same row where there is width.
  children?: ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  // "Finish" is also the word on the flag at the top of the mock's mountain,
  // which Uzbek says another way; on this button it ends the set.
  const word = nextLabel === "Finish" && locale !== "en" ? t("Finish (end the set)") : t(nextLabel);
  return (
    <BottomBar className="flex-wrap md:flex-nowrap">
      <button
        type="button"
        onClick={onPrevious}
        disabled={previousDisabled}
        aria-label={t("Back to the previous question")}
        className={`${BACK_BUTTON} md:px-5`}
      >
        <ArrowLeftIcon className="h-5 w-5" />
        <span className="hidden md:inline">{t("Back")}</span>
      </button>

      {children}

      {/* The action is hidden text INSIDE the button. An aria-label would
          have to say the position again, and this file is handed it already
          drawn. */}
      <button
        type="button"
        onClick={onOpenNavigator}
        aria-haspopup="dialog"
        aria-expanded={navigatorOpen}
        className="flex min-h-12 items-center gap-1.5 rounded-control px-1 text-base whitespace-nowrap text-text-2 hover:bg-surface hover:text-text min-[360px]:px-3"
      >
        <span>{positionLabel}</span>
        <span className="sr-only">{t("Open the question navigator")}</span>
        <ChevronUpIcon className="h-4 w-4 shrink-0" />
      </button>

      <button
        type="button"
        onClick={onNext}
        disabled={nextDisabled}
        // Uzbek words run longer ("Ko'rib chiqish", "Saqlanmoqda…"), so the
        // fixed width that keeps the button from jumping is a little wider.
        className={`${MAIN_BUTTON} ${
          locale === "uz" ? "w-[8.5rem] shrink-0 px-2 text-center leading-tight" : "w-[6.75rem] shrink-0 min-[360px]:w-[7.25rem]"
        }`}
      >
        {/* Handed in in English ("Next", "Check", "Finish", "Review"), so the
            comparison below holds in every language. */}
        {word}
        {nextLabel === "Next" && <ArrowRightIcon className="h-5 w-5" />}
      </button>
    </BottomBar>
  );
}

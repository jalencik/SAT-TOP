"use client";

import { useDialog } from "@/components/app/useDialog";
import { MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { useT } from "@/lib/i18n/client";

// ASKED BEFORE A SET ENDS WITH QUESTIONS LEFT BLANK (Dec 26 audit, F-012: one
// tap on Finish with 7 of 10 unanswered ended the set without a word). The
// yellow button takes the student to the first blank question, because that
// is the choice they can still change their mind about; Escape does the same.
export function FinishCheck({
  blank,
  firstBlankNumber,
  onGoTo,
  onFinish,
}: {
  blank: number;
  firstBlankNumber: number;
  onGoTo: () => void;
  onFinish: () => void;
}) {
  const t = useT();
  const { ref, dialogProps } = useDialog({
    open: true,
    onClose: onGoTo,
    labelledBy: "finish-check-heading",
    describedBy: "finish-check-detail",
    role: "alertdialog",
  });
  return (
    <div className="animate-fade-in fixed inset-0 z-[65] flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div
        ref={ref}
        {...dialogProps}
        data-theme="dark"
        className="animate-scale-in w-full max-w-sm rounded-card bg-surface p-6 text-center text-text"
      >
        <p id="finish-check-heading" className="font-heading text-xl font-semibold">
          {blank === 1 ? t("1 question is not answered") : t("{n} questions are not answered", { n: blank })}
        </p>
        <p id="finish-check-detail" className="mt-2 text-base text-text-2">
          {blank === 1
            ? t("If you finish now, it is left out of your result.")
            : t("If you finish now, they are left out of your result.")}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button type="button" onClick={onGoTo} data-dialog-autofocus className={`${MAIN_BUTTON} px-6`}>
            {t("Go to question {n}", { n: firstBlankNumber })}
          </button>
          <button
            type="button"
            onClick={onFinish}
            className="flex min-h-12 items-center justify-center rounded-control border border-input-border px-6 text-base text-text hover:bg-lift"
          >
            {t("Finish anyway")}
          </button>
        </div>
      </div>
    </div>
  );
}

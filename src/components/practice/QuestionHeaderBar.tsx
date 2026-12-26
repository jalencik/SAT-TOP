"use client";

import type { ReactNode } from "react";
import { SavedIcon } from "@/components/app/icons";
import { useT } from "@/lib/i18n/client";

// The plain row over the question: its number, Mark, the cross-out switch and
// Report. No box and no rule under it, so the question is the first thing with
// any weight on the page.
//
// This is the ONLY bookmark on the screen. There used to be two, and the owner
// reported it - see QuestionScreen.toggleBookmark for what one tap writes.
export function QuestionHeaderBar({
  questionNumber,
  marked,
  onToggleMark,
  eliminateVisible,
  onToggleEliminateVisible,
  crossOutAvailable = true,
  onReport,
  countdown,
}: {
  questionNumber: number;
  marked: boolean;
  onToggleMark: () => void;
  // The ABC switch: on while the cross-out circles are showing.
  eliminateVisible: boolean;
  onToggleEliminateVisible: () => void;
  // False on a typed-answer question and once a question is checked, where
  // there are no choices to cross out (Dec 26 audit, F-039: the switch lit up
  // and nothing happened).
  crossOutAvailable?: boolean;
  onReport?: () => void;
  // The time left for this one question, in a set that is timed.
  countdown?: ReactNode;
}) {
  const t = useT();
  return (
    // A size container: this row lives in a pane the student can drag, so only
    // its own width says whether a word fits.
    <div className="@container shrink-0 pt-2 pr-3 pl-5 sm:pr-4 sm:pl-6">
      <div className="flex items-center gap-1">
        <span
          data-question-number
          className="mr-1 flex h-8 min-w-8 shrink-0 items-center justify-center rounded-chip border border-transparent bg-lift px-1.5 font-heading text-sm font-semibold text-text tabular-nums"
        >
          {questionNumber}
        </span>

        {/* The bookmark fills in as well, so colour is not the only sign. */}
        <button
          type="button"
          onClick={onToggleMark}
          aria-pressed={marked}
          title={marked ? t("Marked for review") : t("Mark for review")}
          className={`flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-control px-2 text-base ${
            marked ? "text-blue" : "text-text-2 hover:text-text"
          }`}
        >
          <SavedIcon
            className="h-5 w-5"
            fill={marked ? "currentColor" : "none"}
          />
          {marked ? t("Marked") : t("Mark")}
        </button>

        <div className="ml-auto flex shrink-0 items-center">
          {countdown}
          {crossOutAvailable && (
            <button
              type="button"
              onClick={onToggleEliminateVisible}
              aria-pressed={eliminateVisible}
              aria-label={
                eliminateVisible
                  ? t("Hide the cross-out buttons")
                  : t("Show the cross-out buttons")
              }
              title={
                eliminateVisible
                  ? t("Hide the cross-out buttons")
                  : t("Show the cross-out buttons")
              }
              className="flex min-h-11 min-w-11 items-center justify-center rounded-control px-1"
            >
              <span
                className={`relative rounded-chip px-1.5 py-1 text-sm font-medium ${
                  eliminateVisible ? "bg-lift text-blue-on-wash" : "text-text-2"
                }`}
              >
                ABC
                <span
                  aria-hidden="true"
                  className="absolute inset-x-1 top-1/2 h-px bg-current"
                />
              </span>
              {/* The word beside it where the row has room: "ABC" alone did not
                say what it does. */}
              <span
                className={`ml-1.5 hidden text-base ${countdown ? "@2xl:inline" : "@lg:inline"} ${
                  eliminateVisible ? "text-blue-on-wash" : "text-text-2"
                }`}
              >
                {t("Cross out")}
              </span>
            </button>
          )}
          {onReport && (
            <button
              type="button"
              onClick={onReport}
              aria-label={t("Report a problem with this question")}
              title={t("Report a problem with this question")}
              className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control px-2 text-base text-text-2 hover:text-text"
            >
              <FlagGlyph />
              <span
                className={
                  countdown ? "hidden @md:inline" : "@max-[20rem]:hidden"
                }
              >
                {t("Report")}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function FlagGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-5 w-5"
    >
      <path d="M5 21V4M5 4h13l-3 4.5 3 4.5H5" />
    </svg>
  );
}

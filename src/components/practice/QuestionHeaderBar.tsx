"use client";

import { SavedIcon } from "@/components/app/icons";

// The grey bar that sits directly above the question, the way Bluebook lays it
// out. Left to right:
//
//   [12] 🔖 Mark for Review ................... [notes] [⚑ Report] [A̶B̶C̶]
//
// The bookmark here is the ONLY bookmark on the question surface. There used to
// be two - a "Mark for review" button in the top bar and a second bookmark icon
// next to the stem - which is the duplicate the owner reported. See
// QuestionScreen.toggleBookmark for what one tap now writes.
//
// Round 2 (owner's Bluebook screenshots): the real control here is minimal -
// a bookmark-outline glyph plus plain text, no filled button or box around
// it. Notes and Report, a few pixels to the right, keep their bordered-box
// treatment on purpose: the owner's spec only called this one control out as
// too heavy, and those two were not mentioned.

export function QuestionHeaderBar({
  questionNumber,
  marked,
  onToggleMark,
  eliminateVisible,
  onToggleEliminateVisible,
  onOpenNotes,
  onReport,
}: {
  questionNumber: number;
  marked: boolean;
  onToggleMark: () => void;
  // The ABC toggle: blue when the cross-out circles are showing, unfilled when
  // they are hidden.
  eliminateVisible: boolean;
  onToggleEliminateVisible: () => void;
  // Optional so the annotation surface can be wired in without this bar having
  // to know anything about how notes are drawn.
  onOpenNotes?: () => void;
  onReport?: () => void;
}) {
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-divider bg-surface px-3 py-2">
      <span
        data-question-number
        className="flex h-9 min-w-9 shrink-0 items-center justify-center rounded-[2px] border border-divider bg-canvas px-1 font-heading text-sm text-text"
      >
        {questionNumber}
      </span>

      {/* No border, no fill - just the glyph and the words, the way the real
          exam draws it. The glyph itself carries the "marked" state (filled
          vs outline), same idea as a native bookmark toggle, so the colour
          change on the text is not the only signal. */}
      <button
        type="button"
        onClick={onToggleMark}
        aria-pressed={marked}
        className={`flex min-h-11 items-center gap-1.5 text-sm ${
          marked ? "text-yellow" : "text-text-2 hover:text-text"
        }`}
      >
        <SavedIcon className="h-4 w-4" fill={marked ? "currentColor" : "none"} />
        <span className="hidden sm:inline">{marked ? "Marked for Review" : "Mark for Review"}</span>
        <span className="sm:hidden">{marked ? "Marked" : "Mark"}</span>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {onOpenNotes && (
          <button
            type="button"
            onClick={onOpenNotes}
            aria-label="Notes and highlights"
            title="Notes and highlights"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-2 hover:text-text"
          >
            <NotesGlyph />
          </button>
        )}

        {onReport && (
          <button
            type="button"
            onClick={onReport}
            aria-label="Report a problem with this question"
            title="Report a problem with this question"
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[2px] border border-divider px-2 text-sm text-text-2 hover:text-text"
          >
            <FlagGlyph />
            <span className="hidden md:inline">Report</span>
          </button>
        )}

        {/* Blue fill = circles visible. Unfilled = circles hidden and the
            option boxes take back that horizontal space. text-canvas rather
            than text-on-blue because canvas flips with the theme and stays
            readable on both blues. */}
        <button
          type="button"
          onClick={onToggleEliminateVisible}
          aria-pressed={eliminateVisible}
          aria-label={
            eliminateVisible ? "Hide the cross-out buttons" : "Show the cross-out buttons"
          }
          title={eliminateVisible ? "Hide the cross-out buttons" : "Show the cross-out buttons"}
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border px-3 text-sm font-medium ${
            eliminateVisible
              ? "border-blue bg-blue text-canvas"
              : "border-input-border bg-canvas text-text-2 hover:text-text"
          }`}
        >
          <span className="relative">
            ABC
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current"
            />
          </span>
        </button>
      </div>
    </div>
  );
}

function NotesGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path d="M5 4h14v11l-5 5H5V4Z" />
      <path d="M14 20v-5h5M8 8h8M8 12h6" />
    </svg>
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
      className="h-4 w-4"
    >
      <path d="M5 21V4M5 4h11l-2 3.5L16 11H5" />
    </svg>
  );
}

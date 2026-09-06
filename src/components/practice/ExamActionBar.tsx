"use client";

import { VocabIcon, ArrowLeftIcon } from "@/components/app/icons";

// The bar under the question: Previous on the LEFT, Next on the RIGHT, with the
// position readout, the vocabulary shortcut and the Explanation control between
// them.
//
// It renders INSIDE the answer-choice pane rather than across the foot of the
// screen. That is deliberate and is the whole point of the placement: when
// Reading & Writing splits the screen, Previous / Next belong on the side the
// student is answering on, never floating under the passage. Putting the bar
// in the pane makes that true by construction instead of by a media query.
//
// It does NOT contain Check. Check is inline at the end of the selected option
// - see AnswerChoiceList.
//
// This file owns the Explanation BUTTON and nothing else. The panel it opens is
// somebody else's component; this only reports the open/closed intent up
// through onToggleExplanation.
//
// Round 2 (owner's Bluebook screenshots): Previous/Next and the position
// readout are rounded PILLS here, not the 2px-radius rectangles the rest of
// the app uses - same exception AnswerChoice.tsx already takes for its letter
// badge, because this is the control the reference screenshot is specifically
// about. Previous/Next are blue; the middle position pill is drawn with
// `bg-text text-canvas` rather than a literal black fill - canvas flips with
// the theme (see AnswerChoice.tsx's own note on that), so this is a near-black
// pill on the light theme and, on this app's dark theme where a literal black
// would vanish into the canvas behind it, the same inverted-contrast pill the
// rest of the app already uses for "the one control that has to read as
// unmistakably not blue".
//
// REVERSED on the owner seeing it in place: on this dark-first canvas that
// inverted fill lands as a solid near-white blob, and his verdict was blunt -
// white on black, "I do not think this is cool". The pill SHAPE stays, since
// that is what the Bluebook reference was actually about; only the fill
// changes, to the bordered-surface treatment the rest of this bar uses. It
// still reads as "not blue" without shouting louder than the question.

// Radii here are 2px, like every other control in the app.
//
// Back, the question-navigator opener and Next were rounded-full while the
// two buttons sitting BETWEEN them in the same row - add-to-vocabulary and
// the explanation toggle - were rounded-[2px]. One toolbar, five controls,
// two corner styles, on the highest-traffic row in the product. CLAUDE.md is
// explicit ("Radius: 2px on controls") and the codebase agrees with it 400+
// times over; these three were the exception, and on a 375px phone the
// mismatch is the first thing the eye lands on.
export function ExamActionBar({
  onPrevious,
  previousDisabled,
  onNext,
  nextLabel,
  positionLabel,
  onOpenNavigator,
  navigatorOpen,
  onAddVocab,
  explanationOpen,
  onToggleExplanation,
  explanationDisabled = false,
}: {
  onPrevious: () => void;
  previousDisabled: boolean;
  onNext: () => void;
  nextLabel: string;
  positionLabel: React.ReactNode;
  onOpenNavigator: () => void;
  // Whether the navigator sheet this button opens is on screen right now.
  // Optional, and deliberately NOT defaulted to false: a caller that has not
  // wired its state through yet leaves the attribute off the button entirely,
  // which is honest, rather than announcing a confident "collapsed" over an
  // open sheet. Pass it and the button becomes a proper disclosure.
  navigatorOpen?: boolean;
  // Reading & Writing only - collecting unknown words is not a Math habit.
  onAddVocab?: () => void;
  explanationOpen: boolean;
  // AGENT 4 WIRES IN HERE: this is the only thing that opens or closes the
  // explanation panel. Undefined hides the control entirely (the mock exam).
  onToggleExplanation?: () => void;
  explanationDisabled?: boolean;
}) {
  return (
    // The top border is the horizontal rule the owner's layout puts under the
    // question. Full-bleed across the pane, with the controls inset.
    // @container, and the labels below use @sm/@md rather than sm/md. This is
    // the actual root cause of the overlap, not just a way to avoid it: sm: and
    // md: ask how wide the WINDOW is, and this bar lives inside the answer pane
    // of a split screen. On a 1400px window with a 440px Reading & Writing
    // pane, md: was true, so "Explanation" rendered its label and the button
    // grew from 44px to 119px inside a box with no room for it. Container
    // queries ask how wide THIS BAR is, which is the only width that decides
    // whether a label fits.
    <div className="@container mt-8 shrink-0 border-t border-divider bg-canvas">
      {/* flex-wrap is load-bearing, not cosmetic. Flexbox items never overlap
          each other; they overflow their CONTAINER. That is exactly what was
          happening here - see the middle group below - and the overflow slid
          under Next, which paints later because it comes later in the DOM. On
          Reading & Writing the pane is the narrowest, so the Explanation
          button was covered completely and the feature looked as though it did
          not exist. With wrapping, a row that cannot fit moves a group to a
          second line instead of stacking controls on top of each other, and it
          does so at whatever width actually runs out rather than at a
          breakpoint someone guessed. */}
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-1.5 gap-y-2 px-3 py-2 @sm:gap-x-2 @sm:px-6">
        <button
          type="button"
          onClick={onPrevious}
          disabled={previousDisabled}
          aria-label="Back to the previous question"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[2px] border border-blue px-3 text-sm font-medium text-blue enabled:hover:bg-blue/10 disabled:opacity-40 @sm:px-5"
        >
          <ArrowLeftIcon className="h-4 w-4 @sm:hidden" />
          <span className="hidden @sm:inline">Back</span>
        </button>

        {/* NOT min-w-0. That let this group shrink below its own contents
            while every control inside it is shrink-0 and refused to follow, so
            the contents burst out of the box - measured on a Reading & Writing
            question at 101 of the Explanation button's 123.5px width covered,
            with zero pixels left visible. Sizing to its content instead means
            the row wraps when space runs out, which is the outcome that keeps
            every control clickable. */}
        <div className="flex items-center gap-1.5 @sm:gap-2">
          {/* This is the opener for the question navigator, and for a screen
              reader it used to be nothing of the kind: its whole accessible
              name was "4 of 25" - a position readout, with the chevron marked
              aria-hidden and no hint that pressing it does anything at all.
              The action is added as hidden text INSIDE the button rather than
              as an aria-label, because positionLabel is a ReactNode the
              callers assemble ("4 of 25" with its own markup) and an
              aria-label would have to re-state a number this component cannot
              read. Name from contents, so the two stay in step for free.
              haspopup + expanded are the same pair MobileBottomBar's More
              button uses for its sheet. */}
          <button
            type="button"
            onClick={onOpenNavigator}
            aria-haspopup="dialog"
            aria-expanded={navigatorOpen}
            className="flex min-h-11 items-center gap-1.5 rounded-[2px] border border-divider bg-surface px-4 text-sm font-medium text-text"
          >
            <span className="whitespace-nowrap">{positionLabel}</span>
            <span className="sr-only">Open the question navigator</span>
            <ChevronDownGlyph />
          </button>

          {onAddVocab && (
            <button
              type="button"
              onClick={onAddVocab}
              aria-label="Add a word to your vocabulary"
              title="Add a word to your vocabulary"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] border border-divider text-text-3 hover:text-text"
            >
              <VocabIcon />
            </button>
          )}

          {onToggleExplanation && (
            <button
              type="button"
              onClick={onToggleExplanation}
              disabled={explanationDisabled}
              aria-pressed={explanationOpen}
              aria-label={explanationOpen ? "Hide the explanation" : "Show the explanation"}
              title={
                explanationDisabled
                  ? "Answer the question to see the explanation"
                  : explanationOpen
                    ? "Hide the explanation"
                    : "Show the explanation"
              }
              className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[2px] border px-2 text-sm disabled:opacity-40 @sm:px-3 ${
                explanationOpen
                  ? "border-blue text-blue"
                  : "border-divider text-text-2 enabled:hover:text-text"
              }`}
            >
              <BulbGlyph />
              <span className="hidden @md:inline">Explanation</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent @sm:px-6"
        >
          <span>{nextLabel}</span>
          <ArrowRightGlyph />
        </button>
      </div>
    </div>
  );
}

function BulbGlyph() {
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
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3Z" />
    </svg>
  );
}

function ChevronDownGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function ArrowRightGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

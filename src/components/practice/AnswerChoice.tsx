"use client";

import type { ReactNode } from "react";

// One answer option, drawn the way Bluebook draws it.
//
// Layout of a row, left to right:
//
//   [ (A)  choice text ............  42%  ✓ Correct ] [ (A̶) ]
//     ^letter circle                  ^stat ^outcome    ^cross-out circle
//
// The cross-out circle sits OUTSIDE the option box, to its right. Clicking it
// strikes out the whole option - not just the letter - and turns itself into
// an underlined "Undo" in the same slot, which is where the real Bluebook puts
// it. A struck option cannot be picked until it is undone.
//
// Two deliberate notes against CLAUDE.md's "radius 2px on controls":
// the letter badge and the cross-out control are CIRCLES, because that is what
// the exam surface being copied uses and the owner's spec asks for "a small
// circle containing that choice's letter with a line struck through it". The
// option box itself keeps the 2px radius.
//
// Round 3 (owner: "when I actually choose one answer, it is bouncing up and
// down"): the row used to be min-h-14 until it was selected and min-h-16 with
// pr-28 afterwards, because the Check pill only exists on the selected row.
// Picking an answer therefore re-flowed that row and shoved every option under
// it down the screen - measured at 375px, the tapped row went from 129px to
// 218px and the three below it jumped 89px out from under the student's
// finger. The space the pill needs is now reserved on EVERY row of a list that
// can show a Check at all (reserveCheckSlot), so selecting changes colour and
// nothing else.
//
// It is reserved in DIFFERENT DIRECTIONS by width, because a phone cannot
// afford the desktop answer. The pill is 70px wide; reserving that beside the
// text costs a 375px screen 100px of its ~209px option-text column, which
// crushes an English answer choice to six characters a line on every row.
// Below sm the pill therefore sits at the BOTTOM-right of the option and the
// row reserves a band under the text instead (pb-14) - vertical space is the
// one thing a phone has. From sm up, where the text column is 376px or wider,
// it goes back beside the text (sm:pr-28) exactly as before. Either way every
// row books the same space as every other row, which is the whole point.
//
// reserveCheckSlot is a prop rather than "always on" because the mock exam has
// no Check pill: reserving empty space there would push the option text off
// Bluebook's own line for no reason.
//
// Round 2 (owner's Bluebook screenshots): the real exam draws a NEUTRAL option
// as a plain row - letter badge plus text, no visible box at all - and only
// puts a border/fill on it once it means something (selected, correct,
// incorrect). Neutral now uses `border-transparent` rather than dropping the
// border utility outright, so the row's box-sizing and padding never shift
// by a pixel the moment a state IS applied - only the colour appears. The
// coloured states below (selected/correct/incorrect) are unchanged; that
// feedback is the part that already worked.

export type AnswerChoiceState = "neutral" | "correct" | "incorrect";

// Filled accent surfaces use text-canvas rather than text-on-blue: canvas
// flips with the theme (dark ink on the light-blue dark-theme fill, light ink
// on the dark-blue light-theme fill), where --color-on-blue is only ever the
// dark value and drops to ~1.9:1 on the light theme's blue.
const STATE_BOX: Record<AnswerChoiceState, string> = {
  neutral: "",
  correct: "border-green bg-green/15",
  incorrect: "border-red bg-red/15",
};

const STATE_BADGE: Record<AnswerChoiceState, string> = {
  neutral: "",
  correct: "border-green bg-green text-canvas",
  incorrect: "border-red bg-red text-canvas",
};

export function AnswerChoice({
  label,
  html,
  selected,
  eliminated,
  locked,
  state = "neutral",
  showEliminate,
  onPick,
  onToggleEliminate,
  checkSlot,
  reserveCheckSlot = false,
  communityPercent,
}: {
  label: string;
  html: string;
  selected: boolean;
  eliminated: boolean;
  // The whole list is locked once practice has revealed the answer. An exam
  // never locks - a student can change any answer until time is up.
  locked: boolean;
  // Only ever anything but "neutral" once the answer has been revealed.
  state?: AnswerChoiceState;
  // Driven by the ABC toggle in the question header. False hides the cross-out
  // slot entirely so the option box reclaims that horizontal space.
  showEliminate: boolean;
  onPick: () => void;
  onToggleEliminate: () => void;
  // The inline "Check" pill, rendered by AnswerChoiceList on the selected row
  // only. Passed as a sibling overlay rather than a child of the option button,
  // because a <button> inside a <button> is invalid HTML and browsers recover
  // from it by breaking the outer one.
  checkSlot?: ReactNode;
  // True for every row of a list where a Check pill can appear at all - not
  // just the row currently showing one. This is what stops the list bouncing
  // when a choice is picked; see the Round 3 note at the top of this file.
  reserveCheckSlot?: boolean;
  // AGENT 4 WIRES IN HERE: "X% of students chose this", shown inside the option
  // box. Null/undefined renders nothing at all.
  communityPercent?: number | null;
}) {
  const boxState = eliminated ? "neutral" : state;
  const showOutcome = boxState !== "neutral";

  return (
    <li className="flex items-stretch gap-2">
      {/* bg-surface lives on this wrapper, not on the button, so the tinted
          states composite over the card colour instead of over the near-black
          canvas - the option stays a readable dark card in every state. */}
      <div className="relative min-w-0 flex-1 rounded-[2px] bg-surface">
        <button
          type="button"
          disabled={locked || eliminated}
          onClick={onPick}
          aria-pressed={selected}
          // Sized off reserveCheckSlot, NEVER off checkSlot: the reserved
          // band has to be identical on the row showing the pill and on the
          // three that are not, or the list jumps every time the selection
          // moves. transition-colors, not transition-all, for the same reason
          // - colour is the only thing allowed to change here.
          className={`relative flex w-full items-center gap-3 rounded-[2px] border px-3 py-3 text-left text-sm transition-colors ${
            reserveCheckSlot ? "min-h-16 pb-14 sm:pr-28 sm:pb-3" : "min-h-14"
          } ${
            showOutcome
              ? `${STATE_BOX[boxState]} text-text`
              : selected
                ? "border-blue bg-blue/15 text-text"
                : "border-transparent text-text-2 enabled:hover:text-text"
          } ${eliminated ? "text-text-3 line-through opacity-60" : ""}`}
        >
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium ${
              showOutcome
                ? STATE_BADGE[boxState]
                : selected
                  ? "border-blue bg-blue text-canvas"
                  : "border-input-border text-text-2"
            }`}
          >
            {label}
          </span>

          <span
            className="prose-question min-w-0 flex-1 text-sm"
            dangerouslySetInnerHTML={{ __html: html }}
          />

          {communityPercent != null && (
            <span
              className="shrink-0 self-center text-xs text-text-3"
              title="Percent of students who chose this"
            >
              {communityPercent}%
            </span>
          )}

          {/* Colour is never the only signal that an option was right or wrong
              - the icon and the word carry it too. A colour-only state was a
              real bug here once (commit 48a1cb8); this is what replaced it. */}
          {showOutcome && (
            <span
              className={`flex shrink-0 items-center gap-1 self-center text-xs font-medium ${
                boxState === "correct" ? "text-green" : "text-red"
              }`}
            >
              {boxState === "correct" ? <TickGlyph /> : <CrossGlyph />}
              {boxState === "correct" ? "Correct" : "Incorrect"}
            </span>
          )}

          {/* The rule that crosses the WHOLE option. line-through above strikes
              the text; MathML children ignore text-decoration, and neither
              reaches the empty space at the end of a short option, so the line
              is drawn across the box as well. */}
          {eliminated && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-text-3"
            />
          )}
        </button>

        {/* Bottom-right on a phone, centred beside the text from sm up - the
            two places the row reserves space for above. Absolute either way,
            so the pill appearing never moves anything. */}
        {checkSlot && (
          <div className="absolute right-2 bottom-2 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2">
            {checkSlot}
          </div>
        )}
      </div>

      {showEliminate && (
        <button
          type="button"
          onClick={onToggleEliminate}
          aria-pressed={eliminated}
          aria-label={
            eliminated ? `Undo cross out on choice ${label}` : `Cross out choice ${label}`
          }
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] text-text-2 hover:text-text"
        >
          {eliminated ? (
            <span className="text-xs underline underline-offset-2">Undo</span>
          ) : (
            <span className="relative flex h-6 w-6 items-center justify-center rounded-full border border-input-border text-[11px] font-medium">
              {label}
              <span
                aria-hidden="true"
                className="absolute inset-x-[3px] top-1/2 h-px -translate-y-1/2 bg-current"
              />
            </span>
          )}
        </button>
      )}
    </li>
  );
}

function TickGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5"
    >
      <path d="m4 12.5 5.5 5.5L20 6" />
    </svg>
  );
}

function CrossGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

"use client";

import type { ReactNode } from "react";

// One answer option, drawn the way Bluebook draws it.
//
// Layout of a row, left to right and then down:
//
//   [ (A)  choice text .......................... ] [ (A̶) ]
//   [      ✓ Correct   42%              [ Check ] ]   ^cross-out circle
//     ^letter badge  ^outcome  ^stat  ^Check pill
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
// ─────────────────────────────────────────────────────────────────────────
// THE ONE RULE THIS FILE EXISTS TO ENFORCE
//
// The choice text gets EXACTLY the same column, in every state, on every row.
// Nothing that appears or disappears - the Check pill, "Correct",
// "Incorrect", "42% chose this" - is allowed to sit on the text's own line and
// eat into it. All of it lives in a band UNDER the text that is reserved on
// every row of the list at once (reserveChrome), and every piece of it is
// absolutely positioned inside that band, so it cannot move a single pixel of
// anything.
//
// Round 4 (owner: the picked answer's text "collapses to about 41px wide and
// wraps one word per line"). Both halves of that were real and both were
// measured, at a 288px option box in the Reading & Writing split:
//
//   * The "Incorrect" flag used to be a `shrink-0` sibling of the text on the
//     same flex line. It is 69px wide plus a 12px gap, and `flex-1 min-w-0` on
//     the text means the text - and only the text - pays for it. The row the
//     student just tapped lost 81px of reading width that its untouched
//     neighbours kept: measured 41.9px of text against 123.2px on the rows
//     beside it, and the row grew from 382px tall to 619px because of it.
//
//   * The previous round's fix reserved the pill's space sideways above sm
//     (`sm:pr-28`). `sm:` is a VIEWPORT query, but the width that matters is
//     the option box's, and that is set by the drag-resizable split pane -
//     at an 876px window the box is only 289px, so 112px of padding was
//     taking 39% of it away from EVERY row, selected or not. Measured in the
//     running app at 876px: 305.6px of text with the reserve against 457.6px
//     without. That is why the owner said the fix made the neutral rows
//     worse. It did. No breakpoint can be right here, because no media query
//     can see how far the student dragged the divider - so there is no
//     breakpoint any more. The band is under the text at every width.
//
// Round 3 (owner: "when I actually choose one answer, it is bouncing up and
// down"): the row used to be min-h-14 until it was selected and taller
// afterwards, because the Check pill only exists on the selected row. Picking
// an answer therefore re-flowed that row and shoved every option under it down
// the screen. Reserving the band on every row fixed that, and it still does -
// that part of round 3 was right and is kept.
//
// Round 2 (owner's Bluebook screenshots): the real exam draws a NEUTRAL option
// as a plain row - letter badge plus text, no visible box at all - and only
// puts a border/fill on it once it means something (selected, correct,
// incorrect). Neutral uses `border-transparent` rather than dropping the
// border utility outright, so the row's box-sizing and padding never shift
// by a pixel the moment a state IS applied - only the colour appears.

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
  reserveChrome = false,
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
  // True for every row of a list that can EVER show a Check pill or an
  // outcome - not just the row currently showing one, and not only while the
  // list is unlocked. Both of those "not only"s are load-bearing: sizing this
  // off the row's own state is what made the list bounce when a choice was
  // picked, and switching it off at lock is what made all four rows jump 43px
  // shorter the instant Check was pressed (measured in Past Papers at 375px:
  // 99.3px rows became 56px rows).
  reserveChrome?: boolean;
  // "X% of students chose this", shown in the band under the text. Null or
  // undefined renders nothing at all.
  communityPercent?: number | null;
}) {
  const boxState = eliminated ? "neutral" : state;
  const showOutcome = boxState !== "neutral";
  const showPercent = communityPercent != null;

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
          // Sized off reserveChrome, NEVER off this row's own state: the
          // reserved band has to be identical on the row showing the pill and
          // on the three that are not, or the list jumps every time the
          // selection moves. transition-colors, not transition-all, for the
          // same reason - colour is the only thing allowed to change here.
          className={`relative flex w-full items-start gap-3 rounded-[2px] border px-3 py-3 text-left text-sm transition-colors ${
            reserveChrome ? "min-h-16 pb-14" : "min-h-14"
          } ${
            showOutcome
              ? `${STATE_BOX[boxState]} text-text`
              : selected
                ? "border-blue bg-blue/15 text-text"
                : "border-transparent text-text-2 enabled:hover:text-text"
          } ${eliminated ? "text-text-3 line-through opacity-60" : ""}`}
        >
          {/* items-start, not items-center: on a four-line answer choice a
              centred badge floats down beside the middle of the paragraph
              instead of labelling it. mt-px centres the 28px badge on the
              first 29.7px line. */}
          <span
            className={`mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium ${
              showOutcome
                ? STATE_BADGE[boxState]
                : selected
                  ? "border-blue bg-blue text-canvas"
                  : "border-input-border text-text-2"
            }`}
          >
            {label}
          </span>

          {/* No text-sm on this span: .prose-question is unlayered in
              globals.css and sets 18px, so a Tailwind font-size utility never
              applied to it and claiming otherwise just misleads the next
              reader. break-words is not cosmetic - a single unbreakable token
              (a long chemical name, a URL) ran 185px past the option box at
              375px, because min-w-0 lets the column shrink below its longest
              word. Now it wraps inside the box like everything else. */}
          <span
            className="prose-question min-w-0 flex-1 break-words"
            dangerouslySetInnerHTML={{ __html: html }}
          />

          {/* THE CHROME BAND. Absolutely positioned inside the space pb-14 has
              already reserved above, so nothing in here can change the size of
              anything. right-24 keeps it clear of the Check pill, which sits
              in the same band on the other side when a wrong answer has been
              checked but not yet corrected - that is a real state, not a
              hypothetical: the pill and "Incorrect" are on screen together
              until the student picks something else.

              Colour is never the only signal that an option was right or wrong
              - the icon and the word carry it too. A colour-only state was a
              real bug here once (commit 48a1cb8); this is what replaced it. */}
          {(showOutcome || showPercent) && (
            <span className="absolute right-24 bottom-3 left-3 flex items-center gap-3 text-xs font-medium">
              {showOutcome && (
                <span
                  className={`flex shrink-0 items-center gap-1 ${
                    boxState === "correct" ? "text-green" : "text-red"
                  }`}
                >
                  {boxState === "correct" ? <TickGlyph /> : <CrossGlyph />}
                  {boxState === "correct" ? "Correct" : "Incorrect"}
                </span>
              )}
              {showPercent && (
                <span
                  className="shrink-0 font-normal text-text-3"
                  title="Percent of students who chose this"
                >
                  {communityPercent}%
                </span>
              )}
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

        {/* Bottom-right of the band the row reserves above, at every width.
            Absolute, so the pill appearing never moves anything. */}
        {checkSlot && <div className="absolute right-2 bottom-2">{checkSlot}</div>}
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

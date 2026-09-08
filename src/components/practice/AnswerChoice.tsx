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
// option box's own radius is no longer one number - see CHOICE_RADIUS below.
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

// WHICH SCREEN IS THIS OPTION DRAWN ON - which is the same question as how
// round its box is.
//
// The owner said the option boxes looked too "sharply rectangular" and wanted
// them rounded so they look "more professional", then drew the line himself:
// "everywhere except the mock exam and past papers man". Those two screens are
// imitations - one of Bluebook, one of a printed paper - and square corners
// are part of the imitation. So roundness belongs to the SCREEN, not to this
// component: hence a named surface rather than a `rounded` boolean, and hence
// a default that leaves every caller exactly as it was.
//
// WHY 8px, AND WHERE THE CEILING ACTUALLY IS.
//
// Four things are absolutely positioned in the corners of this box and none of
// them may move - that is the one rule this file exists to enforce. Measured
// off the markup below, each sits this far in from BOTH edges of its corner:
//
//   the Check pill      right-2 bottom-2                        8px
//   the Enlarge chip    a 28px chip centred in a 44px target    8px
//   the outcome band    bottom-3 left-3                        12px
//   the letter badge    px-3 plus the 1px border               13px
//
// A corner of radius r takes the fill away outside a quarter-circle drawn r px
// in from each edge, so a square corner sitting d px in from both edges is
// still wholly on the box while sqrt(2) * (r - d) <= r - that is, while
// r <= 3.414 * d. The tightest d is 8, so the hard ceiling is 27.3px.
//
// 8px is a choice well under that ceiling, and it has to be, because near the
// ceiling this stops being a rectangle at all. The shortest row the list draws
// is min-h-14, 56px, and rounded-full on a 56px row computes to a 28px corner
// - the ceiling, to within a pixel. "As round as the corners allow" and "a
// capsule" are the same number here, so the radius has to stay a small
// fraction of the row instead. At 8px the straight part of a 56px row's short
// edge is still 40 of its 56px, and on a reserved-chrome row (99.3px measured
// at 375px, see AnswerChoiceList) it is 83px: plainly a rounded rectangle at
// every height this list produces, four times the 2px control radius so the
// change is unmistakable, and under a third of the ceiling.
//
// The same arithmetic is what rules a pill out, and it rules it out on EVERY
// row rather than only tall ones: 28px on the shortest row and 49.65px on a
// reserved-chrome one both clear 27.3px, so the Check pill and the Enlarge
// chip start hanging off the outside of the box.
//
// These are COMPLETE class strings picked out of a table, never assembled.
// Tailwind reads this file as plain text and generates only the classes it can
// literally see, so `rounded-[${n}px]` would type-check, build, ship, and draw
// no corner at all.
export type AnswerChoiceSurface = "practice" | "exam" | "paper";

export const CHOICE_RADIUS: Record<AnswerChoiceSurface, string> = {
  practice: "rounded-[8px]",
  // The 2px these two keep is not a special case, it is the app-wide control
  // radius (--radius-control in globals.css) staying exactly where it was.
  exam: "rounded-[2px]",
  paper: "rounded-[2px]",
};

// A formula that happens to be stored as a picture, e.g.
// `<img class="math-img" alt="one half y equals 4">`. Counted in the exported
// bank on 2026-09-08: 753 of the 781 <img>s inside answer choices are these.
// They are glyphs inside a sentence, not diagrams - which is exactly the
// carve-out QuestionBody's markFigures() makes, and this has to agree with it
// or an option would grow an Enlarge button that opens a dialog on "y = 4".
// Both quote styles, because the bank writes `class='image'` in single quotes
// on the figure wrapper and `class="math-img"` in double on the formula.
const FORMULA_IMAGE = /<img\b[^>]*\bclass\s*=\s*["'][^"']*\bmath-img\b[^"']*["'][^>]*>/gi;

// Is this option a PICTURE - a graph, a plot, a table drawn as an image -
// rather than words?
//
// Asked of the raw HTML at render time, because the Enlarge control has to be
// in the markup React draws; nothing else on this row can see inside the
// question's own HTML. 48 figures in the bank sit inside answer choices (20
// inline <svg>, 28 <img>), and on 12 math questions all four options are one.
export function choiceHasFigure(html: string): boolean {
  const withoutFormulas = html.replace(FORMULA_IMAGE, "");
  return /<svg[\s>]/i.test(withoutFormulas) || /<img\b/i.test(withoutFormulas);
}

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
  surface = "exam",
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
  // The screen this option is drawn on. It decides the corner radius and
  // nothing else - see CHOICE_RADIUS. The default is "exam", i.e. square: this
  // component is reached through two other files, and a caller that has not
  // been told about this prop yet has to keep drawing what it drew yesterday
  // rather than silently changing the mock exam.
  surface?: AnswerChoiceSurface;
}) {
  const boxState = eliminated ? "neutral" : state;
  const showOutcome = boxState !== "neutral";
  const showPercent = communityPercent != null;
  const hasFigure = choiceHasFigure(html);
  // Read once and spent on BOTH the wrapper and the button below, because they
  // have to round together. bg-surface is on the wrapper and the border is on
  // the button, so rounding only one of them leaves the card colour with its
  // old square corners underneath - four small tabs of surface poking out past
  // the new curve.
  const radius = CHOICE_RADIUS[surface];

  return (
    <li className="flex items-stretch gap-2">
      {/* bg-surface lives on this wrapper, not on the button, so the tinted
          states composite over the card colour instead of over the near-black
          canvas - the option stays a readable dark card in every state.

          data-choice-figure is how QuestionBody's zoom dialog finds WHICH
          picture the Enlarge button at the foot of this box belongs to. The
          button and the picture are the only two things here that need to know
          about each other, and they find each other through the DOM rather
          than through a prop, because the list between them
          (AnswerChoiceList) has no reason to carry a zoom. It sits on this box
          rather than on the <li> so that the marker and both of the things it
          joins are inside one element. */}
      <div
        className={`relative min-w-0 flex-1 bg-surface ${radius}`}
        data-choice-figure={hasFigure ? "1" : undefined}
      >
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
          className={`relative flex w-full items-start gap-3 ${radius} border px-3 py-3 text-left text-sm transition-colors ${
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
              word. Now it wraps inside the box like everything else.

              choice-figures is the hook QuestionBody's markFigures() looks for.
              It is deliberately NOT `question-figures`: that class also carries
              the 320px minimum width, and 320px inside a 275px option box is
              not a bigger graph, it is a list that stopped fitting - globals.css
              says so in its own comment. This class buys the ENLARGE
              affordance and nothing else. */}
          <span
            className="prose-question choice-figures min-w-0 flex-1 break-words"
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

        {/* ENLARGE, for an option that IS a picture.
            Measured at 375px: the option box is 275px, so after the letter
            badge, the padding and the figure card's own 14px plate padding, a
            graph the College Board authored 377px wide draws 181px of actual
            ink - 48% of the size it was drawn at - and the numbers on its axes
            shrink by the same half. Reading those numbers IS the question on
            the 12 items where all four options are graphs. The stimulus figure
            directly above them has opened in the zoom dialog on a tap since
            Wave 5; these never could.

            OUTSIDE the option button, not in it, and that is the load-bearing
            part. The option button carries `disabled` the moment practice
            reveals the answer or the student crosses the option out, and a
            browser dispatches no click anywhere inside a disabled button - so
            an Enlarge drawn in there would go dead during review, which is the
            exact moment a student is comparing the four graphs against the
            explanation. Out here it works in every state.

            Absolutely positioned, so it obeys this file's one rule: it can
            never move a pixel of the text. The 44x44 target sits in the box's
            top-right corner and the visible chip inside it is 28px, which is
            what keeps it off the drawing: the figure card starts 28px down
            (py-3 plus the card's own 1rem top margin) and its frame and 14px
            plate padding hold the first ink 43px down, while the chip ends at
            36px. It covers the card's blank top strip and nothing that was
            drawn. No words reach up there either - on all 48 of these the
            visible content of the option IS the picture, and where the College
            Board ships a long description with it (24 of the 48) that
            description is inside an .sr-only block. */}
        {hasFigure && (
          <button
            type="button"
            data-figure-zoom-open="1"
            aria-label={`Enlarge the picture in choice ${label}`}
            className="group absolute top-0 right-0 flex h-11 w-11 items-center justify-center"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-[2px] border border-divider bg-surface text-text-2 group-hover:text-text">
              <ExpandGlyph />
            </span>
          </button>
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

// Two arrows pushing out of opposite corners - the same "make this bigger"
// mark the zoom dialog's own controls imply. Drawn rather than lettered
// because "Enlarge" does not fit in 28px, and stroke-only so it inherits its
// colour from the chip in both themes. The words are on the button's
// aria-label, so a screen reader gets "Enlarge the picture in choice B".
function ExpandGlyph() {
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
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </svg>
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

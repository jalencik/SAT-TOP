"use client";

import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnswerChoiceList } from "@/components/practice/AnswerChoiceList";

// The one place a question is drawn on screen. Practice and the mock exam both
// render through this - they differ in the chrome around it (practice has
// Check / explanation / Try again, the exam has a countdown and a navigator),
// never in how a question itself looks.
//
// Extracted from QuestionScreen rather than copied. If a question renders
// wrong, this is the file to fix, and fixing it fixes both screens at once
// (CLAUDE.md non-negotiable #8: fix the renderer, never the question data).
//
// Phase 10 added two OPTIONAL props, renderHtml and splitResizable, both
// defaulting to the exact behaviour that was here before. Wave 2 Agent 1 is
// the "new decision" this comment used to warn about: ExamScreen now passes
// renderHtml (AnnotatableHtml, backed by lib/mock-annotations.ts - NOT
// practice's lib/annotations.ts, see that migration's comment for why) and
// notesPanel, so highlighting and notes work inside a timed module too. What
// stayed off: revealAnswer is still always null and onCheck is still never
// passed to the exam's QuestionBody call, so none of this can touch scoring
// or expiresAt - only the passage/stem markup gets touched.

export const CHOICE_KEYS = ["a", "b", "c", "d", "e"];

// The minimum a question needs to be drawn. Practice's QuestionData carries
// more (correct answer, rationale, difficulty); the exam's ExamQuestion
// deliberately carries less. Both satisfy this.
export type RenderableQuestion = {
  id: string;
  section: "rw" | "math";
  questionType: "mcq" | "spr";
  stimulusHtml: string | null;
  stemHtml: string;
  choices: { label: string; html: string }[] | null;
};

// Which block of question HTML is being drawn. Passage and stem are separate
// offset spaces for annotation purposes, so a renderer has to be told which
// one it is looking at.
export type HtmlBlock = "stimulus" | "stem";

// Bluebook's divider stops well before either pane becomes unusable. Reset to
// even on every question, which is also what the real app does.
//
// DEFAULT_SPLIT is the DEFAULT, not the only value: it is what the mock exam
// and practice want (Bluebook opens even), and it stays the fallback for both.
// Past Papers passes defaultSplitPercent instead - see that prop.
const DEFAULT_SPLIT = 50;
const MIN_SPLIT = 25;
const MAX_SPLIT = 75;
const KEYBOARD_STEP = 4;

export function QuestionBody({
  question,
  selectedChoice,
  sprValue,
  eliminated,
  locked = false,
  revealAnswer = null,
  wrongChoices,
  onPick,
  onSprChange,
  onToggleEliminate,
  eliminateVisible = true,
  onCheck,
  headerBar,
  actionBar,
  beforeStem,
  stemAside,
  communityStats,
  renderHtml,
  splitResizable = false,
  defaultSplitPercent = DEFAULT_SPLIT,
  notesPanel,
  children,
}: {
  question: RenderableQuestion;
  selectedChoice: string | null;
  sprValue: string;
  eliminated: Set<string>;
  // Practice locks the inputs once an answer is checked. An exam never locks -
  // a student can change any answer until the module's time is up.
  locked?: boolean;
  // The correct answer, ONLY once practice has revealed it. Null in an exam,
  // where the browser is never told which choice is right.
  revealAnswer?: string | null;
  wrongChoices?: ReadonlySet<string>;
  onPick: (label: string) => void;
  onSprChange: (value: string) => void;
  onToggleEliminate: (label: string) => void;
  // The ABC toggle in the question header row. False hides every cross-out
  // circle and lets the option boxes reclaim that horizontal space. Defaults to
  // visible, which is exactly what this file did before the toggle existed, so
  // the mock exam is unchanged by it.
  eliminateVisible?: boolean;
  // Check is drawn INSIDE the selected option, not in a footer. Omitted by the
  // exam, which has no Check at all.
  onCheck?: () => void;
  // The grey bar above the question: number badge, Mark for Review, notes,
  // Report, ABC. Rendered at the top of the ANSWER pane, so on a split Reading
  // & Writing screen it sits over the question, never over the passage.
  headerBar?: ReactNode;
  // Previous / position / Explanation / Next. Rendered at the foot of the
  // ANSWER pane for the same reason - those controls belong on the side the
  // student is answering on.
  actionBar?: ReactNode;
  // Percent of students who picked each choice, only once ~30 responses exist
  // - see getCommunityStats. Undefined/null renders nothing; the exam never
  // passes this, an unrevealed practice question never has one yet either.
  communityStats?: { choice: string; percent: number }[] | null;
  // Practice's domain/skill/difficulty identity panel. The exam's
  // RenderableQuestion carries none of that data, so the exam never passes
  // this - there is nothing for it to show.
  beforeStem?: ReactNode;
  // Practice puts the save-question button here; the exam puts nothing.
  stemAside?: ReactNode;
  // Wave 1. The notes panel, drawn at the TOP of the right-hand pane - which
  // on a desktop split is to the right of the passage, and on a phone, where
  // the panes stack, is directly under it. Practice passes it; the exam has no
  // notes to show and passes nothing, so nothing renders.
  notesPanel?: ReactNode;
  // Phase 10. Given, it draws the passage and the stem instead of the plain
  // dangerouslySetInnerHTML below - practice hands in the highlightable
  // renderer here. Omitted (the exam), the markup is identical to what this
  // file rendered before Phase 10 existed.
  renderHtml?: (args: { html: string; block: HtmlBlock; className: string }) => ReactNode;
  // Phase 10. Makes the R&W passage/question boundary draggable. Off unless
  // asked for, so the exam keeps its fixed even split.
  splitResizable?: boolean;
  // Where the divider starts, as a percent of the row taken by the LEFT
  // (passage) pane. Per-surface rather than one shared constant: the mock
  // exam has to open exactly where Bluebook opens, so it must stay 50, but
  // the Past Papers spec puts the passage on the majority of the width -
  // those legacy papers are long prose passages, not the digital bank's
  // short ones. Clamped to the same MIN/MAX the drag obeys, so a caller
  // cannot start the divider somewhere it could never be dragged back to.
  defaultSplitPercent?: number;
  // Rendered under the choices: practice's feedback, explanation and metadata.
  children?: ReactNode;
}) {
  // Two panes exist when, and only when, there are two things to put in them:
  // a stimulus on the left, the question on the right. That is the rule now,
  // for both sections - it used to be `section === "rw" && stimulusHtml`.
  //
  // This is how the owner's items 32 and 40 fit together, because read
  // literally they disagree. Item 40 says a MATH question is a single column,
  // question above and choices below, with no divider. Item 32 says the
  // divider has to work on math too. Both are true of a real exam, about
  // different questions:
  //
  //   math, no stimulus (most of them)  one column, no divider - item 40. A
  //                                     question with nothing to put on the
  //                                     left has no left pane to drag.
  //   math WITH a stimulus (a figure,   two panes and a draggable divider -
  //   a table, a scenario)              item 32, and the same behaviour as
  //                                     English so a student learns one thing
  //                                     rather than two.
  //   English with a passage            two panes and the divider - item 42.
  //   English standalone                one column.
  //
  // 206 of the math questions in the bank carry a stimulus, so this is a real
  // case rather than a defensive branch.
  const isSplit = Boolean(question.stimulusHtml);
  const resizable = isSplit && splitResizable;

  const initialSplit = Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, defaultSplitPercent));

  const [splitPercent, setSplitPercent] = useState(initialSplit);
  const [splitOwnerId, setSplitOwnerId] = useState(question.id);
  const splitRef = useRef<HTMLDivElement>(null);

  // A new question starts even again. Bluebook does not carry a drag forward,
  // and neither should this.
  //
  // Done during render rather than in an effect. React's documented way to
  // reset state when a prop changes is to compare against the value it was
  // last set for and adjust immediately; doing it in an effect renders the new
  // question once at the OLD split width and then again at 50/50, which is a
  // visible jump on a slow phone as well as the cascading render that
  // react-hooks/set-state-in-effect exists to prevent.
  if (splitOwnerId !== question.id) {
    setSplitOwnerId(question.id);
    setSplitPercent(initialSplit);
  }

  const dragTo = useCallback((clientX: number) => {
    const container = splitRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0) return;
    const percent = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, percent)));
  }, []);

  const beginDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const move = (moveEvent: PointerEvent) => dragTo(moveEvent.clientX);
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        document.body.style.userSelect = "";
        delete document.documentElement.dataset.splitDragging;
        // A drag that began on the divider can still leave a stray selection
        // behind it on some engines. Clearing it here means the toolbar has
        // nothing to open over even if one slipped through both guards.
        window.getSelection()?.removeAllRanges();
      };
      // Without these, sweeping the divider across the passage selects the
      // text it passes over - which in practice mode pops the highlight
      // toolbar open every time the student resizes. This is the single most
      // fragile interaction on the screen, so it is guarded three ways: the
      // inline userSelect below, the `[data-split-dragging]` CSS rule in
      // globals.css that also covers anything setting its own user-select,
      // and AnnotatableHtml refusing to read a selection while the attribute
      // is present.
      document.body.style.userSelect = "none";
      document.documentElement.dataset.splitDragging = "1";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [dragTo]
  );

  const nudge = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home") return;
      event.preventDefault();
      // QuestionScreen has its own window-level ArrowLeft/ArrowRight listener
      // for moving between questions, keyed off tag name - and this handle is a
      // <div role="separator">, not a <button>, so it slips past that check.
      // Without this, resizing the divider from the keyboard also flips to the
      // next or previous question on every press.
      event.stopPropagation();
      if (event.key === "ArrowLeft") {
        setSplitPercent((p) => Math.max(MIN_SPLIT, p - KEYBOARD_STEP));
      } else if (event.key === "ArrowRight") {
        setSplitPercent((p) => Math.min(MAX_SPLIT, p + KEYBOARD_STEP));
      } else {
        // Home resets to where THIS surface opens, not to a hardcoded 50 -
        // otherwise Past Papers' Home key would snap the passage to a width
        // the screen never starts at.
        setSplitPercent(initialSplit);
      }
    },
    [initialSplit]
  );

  // One helper so the plain path and the annotated path can never drift apart.
  // `exam-selectable-text` is what gives the passage and the stem the text
  // I-beam (item 28); it is added here rather than by the caller so the exam
  // and practice cannot end up with different cursors over the same words.
  function block(html: string, which: HtmlBlock, className: string): ReactNode {
    const withCursor = `${className} exam-selectable-text`;
    if (renderHtml) return renderHtml({ html, block: which, className: withCursor });
    return <div className={withCursor} dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return (
    // `exam-surface` is the third of the three cursors: everything on this
    // surface is an arrow unless a rule in globals.css says otherwise. Without
    // it the browser's default turns every label and timer reading into an
    // I-beam, and the I-beam stops meaning "you can select this".
    <div
      ref={splitRef}
      // Below md the two panes stack in one column and share the outer
      // overflow-y-auto - one column, one scroll, correct. At md and up with
      // two panes side by side, that same shared overflow-y-auto used to be
      // the ONLY scroll region for the whole row: scrolling the passage
      // dragged the question pane down with it, and vice versa, because both
      // panes were just flex items inside one scrolling box with nothing of
      // their own. md:overflow-hidden here (plus md:min-h-0, so this row
      // itself is bounded rather than growing to fit its tallest child) hands
      // scrolling to each pane individually below instead.
      className={`exam-surface flex flex-1 flex-col overflow-y-auto ${
        isSplit
          ? `md:min-h-0 md:flex-row md:overflow-hidden ${
              resizable ? "" : "md:divide-x md:divide-divider"
            }`
          : ""
      }`}
      // Read by .split-pane-left in globals.css, which only applies at md and
      // up - below that the panes are stacked and a width would be meaningless.
      style={resizable ? ({ "--split-left": `${splitPercent}%` } as CSSProperties) : undefined}
    >
      {isSplit && (
        <div
          className={`min-w-0 px-6 py-6 md:min-h-0 md:overflow-y-auto ${
            resizable ? "split-pane-left" : "flex-1 md:w-1/2"
          }`}
        >
          {/* The passage reads as a centred column, not as text shoved against
              the left edge of the screen ("the question on the left side of
              the screen is staying like a shi on the corner").
              Two things put it there. A block element with no auto margins
              hugs its container's left edge, and .prose-question's own
              max-width:72ch (globals.css) does NOT hold it back at ordinary
              sizes - measured in Onest at 18px, 72ch is 862px, so the cap only
              bites on a monitor wider than about 1800px. Below that the
              passage simply grew to fill the pane; above it, it stopped at
              862px and dumped every spare pixel in one strip on the right.
              mx-auto with a real measure fixes both cases at once.
              max-w-2xl (672px) is ~56 characters a line in Onest at 18px -
              inside the 45-75 that reads comfortably, and the same cap the
              single-column question pane below already uses, so a passage and
              a standalone question are the same column width.
              What it costs: on a 1440px screen the pane is 738px, so the
              passage narrows from 690px to 672px and gains 33px of margin on
              each side; above ~1800px it narrows more (672 instead of 862) and
              a wide figure or table inside it narrows with it. That is the
              deliberate trade - an even, readable column beats a figure that
              is a couple of hundred pixels wider and text that starts at the
              screen edge.
              At 1024px and below nothing changes AT ALL: the pane's content
              box (482px at 1024, 326px at 375) is already narrower than the
              cap, w-full keeps the wrapper exactly as wide as the pane, and
              mx-auto has no slack to distribute - measured. So a phone wastes
              no space and the mock exam on a laptop is pixel-identical to what
              Bluebook parity was signed off on.
              Horizontal only, on purpose: a long passage scrolls inside this
              pane, and vertically centring it would slide the text up and down
              as its length changed. Top-aligned it stays. */}
          <div className="mx-auto w-full max-w-2xl">
            {block(question.stimulusHtml!, "stimulus", "prose-question")}
          </div>
        </div>
      )}

      {resizable && (
        // 44px wide and full height, so it satisfies the 44x44 minimum with a
        // real hit area rather than a hairline plus a negative-margin trick
        // that would sit on top of the passage text and eat its selections.
        // The visible line is the 1px child; the rest is grab zone, which is
        // also how the real Bluebook divider behaves.
        <div
          role="separator"
          aria-orientation="vertical"
          // Not "the passage and question panes": on a math question the left
          // pane holds a figure or a table, not a passage.
          aria-label="Resize the two panes"
          aria-valuenow={Math.round(splitPercent)}
          aria-valuemin={MIN_SPLIT}
          aria-valuemax={MAX_SPLIT}
          tabIndex={0}
          onPointerDown={beginDrag}
          onKeyDown={nudge}
          className="group relative hidden w-11 shrink-0 cursor-col-resize touch-none select-none md:block"
        >
          <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-divider group-hover:bg-blue group-focus-visible:bg-blue" />
          <span className="pointer-events-none absolute top-1/2 left-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-divider group-hover:bg-blue group-focus-visible:bg-blue" />
        </div>
      )}

      {/* The ANSWER pane. headerBar and actionBar are rendered here, inside it,
          which is what keeps Mark for Review / ABC / Previous / Next / Check on
          the answering side of a split Reading & Writing screen rather than
          floating under the passage. */}
      <div
        className={`flex min-w-0 flex-col ${
          isSplit
            ? resizable
              ? "split-pane-right"
              : "flex-1 md:w-1/2"
            : "mx-auto w-full max-w-2xl flex-1"
        } ${isSplit ? "md:min-h-0" : ""}`}
      >
        {headerBar}
        {/* This inner block, not the pane wrapper above, is the answer
            pane's own scroll region at md+ - headerBar and actionBar stay
            put outside it, so only the stem/choices scroll, independently of
            the passage pane on the left. */}
        <div
          className={`min-w-0 flex-1 px-6 py-6 ${actionBar ? "" : "pb-24"} ${
            isSplit ? "md:min-h-0 md:overflow-y-auto" : ""
          }`}
        >
        {notesPanel}
        {beforeStem}
        <div className="flex items-start justify-between gap-3">
          {block(question.stemHtml, "stem", "prose-question flex-1")}
          {stemAside}
        </div>

        {/* THE CONTRACT WITH THE ANSWER-CHOICE ROWS.
            Everything inside this wrapper gets the hand cursor (item 28),
            whatever markup it is made of - that rule lives in globals.css
            keyed on this class, not on the <button> below, so the rows can be
            rebuilt without the cursor following them out of the door. Keep the
            wrapper; replace freely inside it. */}
        {question.questionType === "mcq" && question.choices && (
          <AnswerChoiceList
            choices={question.choices}
            selectedChoice={selectedChoice}
            eliminated={eliminated}
            locked={locked}
            revealAnswer={revealAnswer}
            wrongChoices={wrongChoices}
            eliminateVisible={eliminateVisible}
            onPick={onPick}
            onToggleEliminate={onToggleEliminate}
            onCheck={onCheck}
            communityStats={communityStats}
          />
        )}

        {question.questionType === "spr" && (
          <div className="mt-5 flex flex-col gap-1">
            <label htmlFor="spr-answer" className="text-sm text-text-2">
              Your answer
            </label>
            {/* A student-produced response has no option to hang Check off, so
                it sits directly beside the box it belongs to - the same rule
                the multiple-choice Check follows, never a distant footer. */}
            <div className="flex items-center gap-2">
              <input
                id="spr-answer"
                type="text"
                inputMode="text"
                autoComplete="off"
                value={sprValue}
                disabled={locked}
                onChange={(e) => onSprChange(e.target.value)}
                className="min-h-11 w-full max-w-xs rounded-[2px] border border-input-border bg-surface px-3 text-text placeholder:text-text-3"
              />
              {onCheck && !locked && (
                <button
                  type="button"
                  onClick={onCheck}
                  disabled={sprValue.trim() === ""}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-40"
                >
                  Check
                </button>
              )}
            </div>
          </div>
        )}

        {children}
        </div>
        {/* Outside the padded block and after a flex-1 sibling, so on a short
            question it settles at the foot of the pane instead of floating
            halfway up the screen. */}
        {actionBar}
      </div>
    </div>
  );
}

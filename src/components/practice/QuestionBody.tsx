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
// Phase 10 added two OPTIONAL props, renderHtml and splitResizable. Both
// default to the exact behaviour that was here before, and ExamScreen passes
// neither, so the exam gained nothing: no highlighting, no notes, no
// draggable divider. That is deliberate - annotating inside a timed exam is a
// separate, higher-stakes scope (it must never touch expiresAt or scoring),
// and the exam's RenderableQuestion carries less data than practice's by
// design. If you are here to add exam annotation, that is a new decision, not
// a missing wire.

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
  // Phase 10. Given, it draws the passage and the stem instead of the plain
  // dangerouslySetInnerHTML below - practice hands in the highlightable
  // renderer here. Omitted (the exam), the markup is identical to what this
  // file rendered before Phase 10 existed.
  renderHtml?: (args: { html: string; block: HtmlBlock; className: string }) => ReactNode;
  // Phase 10. Makes the R&W passage/question boundary draggable. Off unless
  // asked for, so the exam keeps its fixed even split.
  splitResizable?: boolean;
  // Rendered under the choices: practice's feedback, explanation and metadata.
  children?: ReactNode;
}) {
  // Reading & Writing questions carry a passage, and only then does the screen
  // split into two panes on desktop. Math and standalone R&W stay single-column.
  const isSplit = question.section === "rw" && question.stimulusHtml;
  const resizable = isSplit && splitResizable;

  const [splitPercent, setSplitPercent] = useState(DEFAULT_SPLIT);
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
    setSplitPercent(DEFAULT_SPLIT);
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
      };
      // Without this, sweeping the divider across the passage selects the text
      // it passes over - which in practice mode pops the Highlight button open
      // every time the student resizes.
      document.body.style.userSelect = "none";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [dragTo]
  );

  const nudge = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setSplitPercent((p) => Math.max(MIN_SPLIT, p - KEYBOARD_STEP));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setSplitPercent((p) => Math.min(MAX_SPLIT, p + KEYBOARD_STEP));
    } else if (event.key === "Home") {
      event.preventDefault();
      setSplitPercent(DEFAULT_SPLIT);
    }
  }, []);

  // One helper so the plain path and the annotated path can never drift apart.
  function block(html: string, which: HtmlBlock, className: string): ReactNode {
    if (renderHtml) return renderHtml({ html, block: which, className });
    return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return (
    <div
      ref={splitRef}
      className={`flex flex-1 flex-col overflow-y-auto ${
        isSplit ? (resizable ? "md:flex-row" : "md:flex-row md:divide-x md:divide-divider") : ""
      }`}
      // Read by .split-pane-left in globals.css, which only applies at md and
      // up - below that the panes are stacked and a width would be meaningless.
      style={resizable ? ({ "--split-left": `${splitPercent}%` } as CSSProperties) : undefined}
    >
      {isSplit && (
        <div
          className={`min-w-0 px-6 py-6 ${resizable ? "split-pane-left" : "flex-1 md:w-1/2"}`}
        >
          {block(question.stimulusHtml!, "stimulus", "prose-question")}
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
          aria-label="Resize the passage and question panes"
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
        }`}
      >
        {headerBar}
        <div className={`min-w-0 flex-1 px-6 py-6 ${actionBar ? "" : "pb-24"}`}>
        {beforeStem}
        <div className="flex items-start justify-between gap-3">
          {block(question.stemHtml, "stem", "prose-question flex-1")}
          {stemAside}
        </div>

        {question.questionType === "mcq" && question.choices && (
          <AnswerChoiceList
            choices={question.choices}
            selectedChoice={selectedChoice}
            eliminated={eliminated}
            locked={locked}
            revealAnswer={revealAnswer}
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

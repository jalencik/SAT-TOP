"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnswerChoiceList } from "@/components/practice/AnswerChoiceList";

// THE PAPER SAT READING SURFACE.
//
// The owner's correction, twice: "it should look like a real paper sat
// atmosphere... on the left side should be passage like in a real past paper
// sat format, and on the right side its gonna be question which they should be
// scrolled down".
//
// What was wrong before: this screen PAGINATED. One question at a time behind
// a row of numbered buttons, Previous/Next at the bottom. That is a Bluebook
// idea, and these are not Bluebook items - they are the 2017-2020 paper test,
// where the printed page says "Questions 1-10 are based on the following
// passage" and all ten sit under each other. A student answering question 4
// on paper can see 3 and 5 without asking permission, and question 4 is
// routinely "which choice provides the best evidence for the answer to the
// previous question" - which is close to unanswerable when the previous
// question is behind a button.
//
// So: the passage is rendered ONCE on the left, and every question that
// belongs to it is stacked on the right in a column the student scrolls.
//
// WHY A GROUP RATHER THAN A SECTION. Measured against the live bank before
// building this: every Reading section has exactly ONE distinct stimulus
// across its 10-11 questions - except 2017-05-usa-reading-p2, which has 20
// questions and TWO (a paired-passage sitting). Assuming one passage per
// section would have silently shown the first passage above the second
// passage's questions. The runner groups by passage and hands one group here.
//
// Math sections carry no stimulus at all (max stimulus length is 0 across all
// three math sections, 58 questions each), so passageHtml is null for them and
// this renders the single scrolling column the printed math section actually
// is - see the layout note on `hasPassage` below.

export type PaperQuestionSlot = {
  id: string;
  position: number;
  choices: { label: string; html: string }[] | null;
  correctAnswer: string;
  rationaleHtml: string;
  selectedChoice: string | null;
  isCorrect: boolean | null;
  checked: boolean;
  eliminated: Set<string>;
  // Set when an answer did not reach the server. Per question, because a
  // whole passage group is on screen here at once.
  saveFailed: boolean;
};

const MIN_PERCENT = 25;
const MAX_PERCENT = 75;
// Per arrow-key press. QuestionBody's identical handle steps 4; this one has
// always stepped 2, and a smaller step on the wider paper surface is the one
// difference between the two that is deliberate.
const KEYBOARD_STEP = 2;

export function PaperSectionView({
  passageHtml,
  questions,
  eliminateVisible,
  defaultSplitPercent = 55,
  renderPassage,
  renderStem,
  onPick,
  onSprChange,
  sprValueFor,
  onToggleEliminate,
  onCheck,
  headerBar,
  notesPanel,
}: {
  passageHtml: string | null;
  questions: PaperQuestionSlot[];
  eliminateVisible: boolean;
  defaultSplitPercent?: number;
  renderPassage: (html: string) => ReactNode;
  renderStem: (questionId: string) => ReactNode;
  onPick: (questionId: string, label: string) => void;
  onSprChange: (questionId: string, value: string) => void;
  sprValueFor: (questionId: string) => string;
  onToggleEliminate: (questionId: string, label: string) => void;
  onCheck: (questionId: string) => void;
  headerBar?: ReactNode;
  notesPanel?: ReactNode;
}) {
  const hasPassage = Boolean(passageHtml);
  const [percent, setPercent] = useState(defaultSplitPercent);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  // The divider. Pointer events rather than mouse events so it works with a
  // finger and a stylus, and setPointerCapture so a fast drag that leaves the
  // handle does not drop the gesture halfway.
  const onPointerMove = useCallback((event: PointerEvent) => {
    if (!draggingRef.current || !rowRef.current) return;
    const box = rowRef.current.getBoundingClientRect();
    if (box.width === 0) return;
    const next = ((event.clientX - box.left) / box.width) * 100;
    setPercent(Math.min(MAX_PERCENT, Math.max(MIN_PERCENT, next)));
  }, []);

  const stopDragging = useCallback(() => {
    draggingRef.current = false;
    document.body.style.removeProperty("user-select");
  }, []);

  useEffect(() => {
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", stopDragging);
    window.addEventListener("pointercancel", stopDragging);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stopDragging);
      window.removeEventListener("pointercancel", stopDragging);
      document.body.style.removeProperty("user-select");
    };
  }, [onPointerMove, stopDragging]);

  const questionColumn = (
    <div className="flex flex-col gap-5">
      {questions.map((q) => (
        <article
          key={q.id}
          id={`paper-question-${q.position}`}
          aria-label={`Question ${q.position}`}
          className="scroll-mt-4 rounded-[2px] border border-divider bg-canvas p-4 sm:p-5"
        >
          {/* The number in a filled chip, the way the printed paper prints it
              at the head of each question - not "QUESTION 4 OF 10", which is
              pagination language for a screen that no longer paginates. */}
          <div className="flex items-center gap-2">
            <span className="flex h-7 min-w-7 items-center justify-center rounded-[2px] bg-divider px-2 font-heading text-xs text-text">
              {q.position}
            </span>
            {q.checked && (
              <span className={`text-xs font-medium ${q.isCorrect ? "text-green" : "text-red"}`}>
                {q.isCorrect ? "Correct" : "Incorrect"}
              </span>
            )}
          </div>

          <div className="mt-3">{renderStem(q.id)}</div>

          {q.choices ? (
            <div className="mt-4">
              <AnswerChoiceList
                choices={q.choices}
                selectedChoice={q.selectedChoice}
                eliminated={q.eliminated}
                locked={q.checked}
                revealAnswer={q.checked ? q.correctAnswer : null}
                wrongChoices={
                  q.checked && q.selectedChoice && q.selectedChoice !== q.correctAnswer
                    ? new Set([q.selectedChoice])
                    : undefined
                }
                eliminateVisible={eliminateVisible}
                onPick={(label) => onPick(q.id, label)}
                onToggleEliminate={(label) => onToggleEliminate(q.id, label)}
                onCheck={() => onCheck(q.id)}
              />
            </div>
          ) : (
            // Student-produced response. The paper test's grid-in.
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                inputMode="text"
                value={sprValueFor(q.id)}
                disabled={q.checked}
                onChange={(event) => onSprChange(q.id, event.target.value)}
                aria-label={`Your answer to question ${q.position}`}
                className="min-h-11 w-40 rounded-[2px] border border-input-border bg-surface px-3 text-text disabled:opacity-60"
              />
              {!q.checked && (
                <button
                  type="button"
                  onClick={() => onCheck(q.id)}
                  className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent"
                >
                  Check
                </button>
              )}
            </div>
          )}

          {q.saveFailed && (
            // CLAUDE.md rule 5: the answer goes to the server the moment it
            // is given. When it does not, say so - the alternative, which is
            // what shipped, is a highlighted choice the server never received
            // and a summary that counts it wrong later.
            <p role="alert" className="mt-5 rounded-[2px] border border-red/40 bg-red/10 px-4 py-3 text-sm text-red">
              That answer did not save - check your connection and choose again.
            </p>
          )}

          {q.checked && (
            <div className="mt-5 border-t border-divider pt-4">
              <p className="font-heading text-sm text-text">
                Correct answer: {q.correctAnswer}
              </p>
              <div
                className="prose-question mt-2 text-sm text-text-2"
                dangerouslySetInnerHTML={{ __html: q.rationaleHtml }}
              />
            </div>
          )}
        </article>
      ))}
    </div>
  );

  // NO PASSAGE (every math section): one column, nothing to put beside it.
  // The printed math section is exactly this - a numbered list you scroll.
  if (!hasPassage) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {headerBar}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="mx-auto w-full max-w-2xl">
            {notesPanel}
            {questionColumn}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {headerBar}
      {/* Below md the two panes become one continuous scroll, passage first.
          A 375px phone cannot show two columns of prose, and splitting the
          viewport in half vertically would leave the student reading a
          passage through a letterbox. One scroll is also how the paper reads
          in the hand. */}
      <div
        ref={rowRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      >
        {/* The width is handed over as a CSS VARIABLE read by .paper-pane-left
            behind a min-width:48rem media query, not as an inline flexBasis.
            An inline style cannot carry a media query, so `flexBasis: 55%`
            applied at every width - and below md this row is flex-col, where
            flex-basis sets HEIGHT. The passage pane was pinned to 55% of the
            row's height, could not shrink, and had no scroller of its own
            below md, so a 7,600-character passage painted straight down over
            the question column. The comment right above this claimed one
            continuous scroll; that is now actually true.
            QuestionBody solved the identical problem the identical way - see
            .split-pane-left in globals.css. */}
        <div
          className="paper-pane-left min-h-0 border-b border-divider p-4 sm:p-5 md:overflow-y-auto md:border-r md:border-b-0"
          style={{ "--paper-split": `${percent}%` } as CSSProperties}
        >
          <div className="mx-auto w-full max-w-2xl">{renderPassage(passageHtml!)}</div>
        </div>

        {/* role="separator", not a button: it is a resize handle, and giving it
            a button role would make every keyboard-nav audit ask what it
            submits. Hidden below md, where there is nothing to resize.
            Arrow keys move it too, so it is not mouse-only.

            THE SAME CONTROL AS THE PRACTICE SCREEN'S, deliberately - this was
            a 12px-wide tab stop while QuestionBody's identical handle was
            already a 44px grab zone. 12px fails CLAUDE.md's 44x44 minimum
            outright, and it made the two screens behave differently under the
            same finger for no reason a student could learn from. So the
            markup below is QuestionBody's, down to the tokens: a 44px-wide
            zone whose visible line is the 1px child, which is also how the
            real Bluebook divider behaves. Full height rather than a hairline
            plus a negative margin, because a negative margin would put the
            grab zone on top of the passage text and eat its selections. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the passage and question panes"
          aria-valuenow={Math.round(percent)}
          aria-valuemin={MIN_PERCENT}
          aria-valuemax={MAX_PERCENT}
          tabIndex={0}
          onPointerDown={(event) => {
            draggingRef.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            document.body.style.setProperty("user-select", "none");
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home") return;
            event.preventDefault();
            // The screen this is embedded in may run its own window-level
            // arrow-key listener for moving between questions, and this
            // handle is a <div role="separator"> rather than a <button>, so
            // it slips past the tag-name check those use. Stop here - see
            // QuestionBody's `nudge`, which learned this the hard way.
            event.stopPropagation();
            if (event.key === "ArrowLeft") {
              setPercent((p) => Math.max(MIN_PERCENT, p - KEYBOARD_STEP));
            } else if (event.key === "ArrowRight") {
              setPercent((p) => Math.min(MAX_PERCENT, p + KEYBOARD_STEP));
            } else {
              // Home resets to where THIS surface opens, not to a hardcoded
              // 50 - the paper surface starts at 55.
              setPercent(defaultSplitPercent);
            }
          }}
          className="group relative hidden w-11 shrink-0 cursor-col-resize touch-none select-none md:block"
        >
          <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-divider group-hover:bg-blue group-focus-visible:bg-blue" />
          <span className="pointer-events-none absolute top-1/2 left-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-divider group-hover:bg-blue group-focus-visible:bg-blue" />
        </div>

        <div className="min-h-0 flex-1 p-4 sm:p-5 md:overflow-y-auto">
          {notesPanel}
          {questionColumn}
        </div>
      </div>
    </div>
  );
}

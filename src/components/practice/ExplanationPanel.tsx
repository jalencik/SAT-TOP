"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { needsWholeRationale, parseRationale } from "@/lib/rationale-parse";
import { AiExplainPanel } from "@/components/practice/AiExplainPanel";
import { DifficultyChip } from "@/components/practice/QuestionChips";
import { useDialog } from "@/components/app/useDialog";
import { BookSolution } from "@/components/books/BookSolution";
import type { DrawnSolution } from "@/lib/book-text";
import type { QuestionData } from "@/lib/practice-session";

// The explanation surface, docked to the right of the question on desktop and
// opening as a full sheet on a phone.
//
// EVERYTHING ON THE "EXPLANATION" TAB IS THE OFFICIAL RATIONALE - except the
// book's own Uzbek solution, which stands above it under its own heading when
// the question was opened from one of SAT TOP's books, and stands alone on the
// questions that are only in a book (question.own). Not a summary
// of it, not a rewrite of it - literal slices of the same rationale_html the
// question has always carried, cut up by src/lib/rationale-parse.ts and given
// headings. No network call, no API key, no rate limit can touch it, which is
// why it keeps working perfectly on the day the AI budget is spent.
//
// The AI lives on its own tab, clearly labelled, and it is additive. CLAUDE.md:
// "Official rationales already exist for 100% of questions. Show them. AI never
// replaces them."

type Tab = "explanation" | "ask" | "info";

// IS THIS PANEL AN OVERLAY RIGHT NOW, OR THE DOCKED SIDEBAR?
//
// It is the same component either way and the className below already knows
// the answer in CSS: `expanded` gives it `fixed inset-0` up to `lg`, and
// `lg:static` from 1024px up. Only the first of those is a modal. Docked, the
// question is right beside it and still readable, still clickable, still
// something a student must be able to Tab back to.
//
// The value has to be read in JS as well, because useDialog is not CSS: it
// sets aria-modal (which HIDES the question from a screen reader), traps Tab
// inside the panel and locks body scroll. Asking for that unconditionally
// meant a desktop student could open the explanation and then not get back to
// the question they were reading about with the keyboard at all.
//
// useSyncExternalStore, not an effect + setState, for the reason
// FlashcardSession.tsx spells out for speech support: this boolean differs
// between the server (which has no viewport, so mobile-first: overlay) and
// the client, and the store form keeps the hydration render consistent with
// the HTML the server sent instead of flashing through a wrong first paint.
//
// 64rem is Tailwind's own `lg`. If that breakpoint ever moves in globals.css
// this string moves with it - they are one decision written twice, and the
// className below is the other half.
const DOCKED_QUERY = "(min-width: 64rem)";

function subscribeToDocked(onChange: () => void) {
  const query = window.matchMedia(DOCKED_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isDocked() {
  return window.matchMedia(DOCKED_QUERY).matches;
}

function useIsDocked(): boolean {
  return useSyncExternalStore(subscribeToDocked, isDocked, () => false);
}

export function ExplanationPanel({
  question,
  solution,
  selectedChoice,
  expanded,
  onClose,
  onReport,
}: {
  question: QuestionData;
  // The book's Uzbek solution, when somebody the book is open for has the
  // question in front of them. Decided on the server, never here.
  solution?: DrawnSolution;
  selectedChoice: string | null;
  // false = docked on desktop and out of the way on a phone; true = the student
  // asked for it, so it takes over the screen on a phone too. Chosen with CSS
  // rather than a matchMedia read, so there is no first render at the wrong
  // size and no effect to keep in sync.
  expanded: boolean;
  onClose: () => void;
  onReport: () => void;
}) {
  const [tab, setTab] = useState<Tab>("explanation");
  // Opens on the choice the student actually picked - the one they want
  // explained - and on the correct answer when they got it right or skipped.
  const [option, setOption] = useState<string>(selectedChoice ?? question.correctAnswer);

  const parsed = useMemo(
    () =>
      parseRationale({
        rationaleHtml: question.rationaleHtml,
        correctAnswer: question.correctAnswer,
        choiceLabels: question.choices?.map((c) => c.label) ?? [],
        stemHtml: question.stemHtml,
      }),
    [question]
  );

  const active = parsed.choices.find((c) => c.label === option);
  const activeChoiceHtml = question.choices?.find((c) => c.label === option)?.html ?? null;

  // WHAT STILL HAS TO BE PRINTED WHOLE, AND WHAT ALREADY IS ON SCREEN.
  //
  // This block used to be one ternary on `parsed.steps.length > 0`, which meant
  // 449 questions - the ones whose working is a single sentence, below the
  // parser's floor for numbering - printed the ENTIRE rationale underneath a
  // card that had just shown that same sentence. On a 375px phone that doubled
  // the sheet. needsWholeRationale answers the question the ternary was really
  // asking: is anything else on this panel carrying the official text?
  const showWholeRationale = question.rationaleHtml !== "" && needsWholeRationale(parsed);

  // The correct answer's working when there are no numbered steps. It is
  // already on the card when the student is looking at the correct option, so
  // this only fills the gap for a student reading a DIFFERENT option's card -
  // who would otherwise be told "the steps below show why A is right" with
  // nothing below. Still a slice of the official rationale, never a rewrite.
  const shortWorkingHtml =
    parsed.parsed && parsed.steps.length === 0 && !active?.isCorrect
      ? parsed.choices.find((c) => c.isCorrect)?.reasonHtml ?? null
      : null;

  // On a phone this panel becomes a full-screen sheet, so it needs the same
  // focus trap, Escape-to-close and body-scroll lock as every other overlay
  // in the app (src/components/app/useDialog.ts).
  //
  // From 1024px up it is NOT an overlay - it is a column docked beside the
  // question, both on screen at once - so none of that applies. `expanded`
  // alone used to be handed to useDialog, and on a desktop that made the
  // docked sidebar a modal: aria-modal="true" hid the question from every
  // screen reader, and the Tab trap meant a student could not get back to the
  // question the explanation was about without reaching for the mouse.
  //
  // The hook is read on its own line, never inside the `&&`: short-circuiting
  // it would skip the hook call on the renders where `expanded` is false,
  // which is the classic conditional-hook bug.
  const docked = useIsDocked();
  const isOverlay = expanded && !docked;
  const { ref: dialogRef, dialogProps } = useDialog({
    open: isOverlay,
    onClose,
    labelledBy: "explanation-panel-title",
  });

  return (
    <div
      ref={dialogRef}
      // Dialog semantics only while it is genuinely covering the screen.
      // Docked beside the question it is a complementary landmark, which is
      // what it looks like and what it behaves like: reachable by Tab, and
      // leavable by Tab.
      {...(isOverlay
        ? dialogProps
        : { role: "complementary" as const, "aria-label": "Explanation" })}
      // z-[45] rather than z-40: MobileBottomBar's nav is also fixed at z-40
      // and AppShellClient renders it AFTER <main>, so at an equal z-index the
      // nav won on DOM order and painted across the bottom of this sheet -
      // including its own "Back to the question" button below. 45 clears the
      // nav while staying under every z-50 overlay in the app, so the Report
      // modal this panel opens still lands on top of it.
      // Hidden until the student ASKS for it, at every width. It used to carry
      // an unconditional lg:flex, so on a desktop the entire explanation
      // slammed open the instant Check was pressed - the answer, the reason and
      // the full worked solution, before the student had a second to look at
      // their own mistake. The Explanation button in the action bar opens it
      // now, which is also what finally makes the close control mean something
      // on a wide screen.
      className={`${
        expanded ? "fixed inset-0 z-[45] flex lg:static lg:z-auto lg:w-[26rem] lg:border-l" : "hidden"
      } min-h-0 shrink-0 flex-col border-divider bg-surface`}
    >
      {/* header - title, Report, Close */}
      <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-divider px-3">
        <p id="explanation-panel-title" className="font-heading text-sm text-text">
          Explanation
        </p>
        <div className="flex items-center gap-1">
          <button
            onClick={onReport}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text"
          >
            Report
          </button>
          {/* A boxed X, not "Unpin". "Unpin" described a docking behaviour
              this panel no longer has, and it did nothing visible on a wide
              screen back when the panel was always mounted there - the owner
              asked twice for a close control that closes. Same 44px box as
              Report beside it. */}
          <button
            onClick={onClose}
            aria-label="Close the explanation"
            title="Close"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-sm text-text-2 hover:text-text"
          >
            &#10005;
          </button>
        </div>
      </div>

      {/* the three things this panel can show */}
      <div role="tablist" aria-label="Explanation views" className="flex shrink-0 border-b border-divider">
        <PanelTab id="explanation" current={tab} onSelect={setTab} label="Explanation" />
        {/* The AI is given the official explanation to work from, and a
            question that stands only in a book has none. */}
        {!question.own && <PanelTab id="ask" current={tab} onSelect={setTab} label="Ask AI" />}
        <PanelTab id="info" current={tab} onSelect={setTab} label="Question Info" />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
        {tab === "explanation" && (
          <div role="tabpanel" aria-labelledby="tab-explanation">
            {/* First, because it is short and in the student's own language.
                The official explanation follows in full, as it always does. */}
            {solution && <BookSolution {...solution} />}
            {/* Option A / B / C / D. Absent on student-response questions,
                which have no choices to be right or wrong about. */}
            {parsed.parsed && question.choices && question.choices.length > 0 && (
              <div
                // A GROUP OF TOGGLES, NOT TABS. These declared role="tablist"
                // and role="tab" with aria-selected, but controlled no
                // tabpanel, had no aria-controls, no roving tabindex and no
                // arrow-key handler. A screen reader announced "tab, 1 of 4,
                // selected" and the student pressed Left/Right, which did
                // nothing - a promise the markup could not keep.
                //
                // aria-pressed on plain buttons is what this codebase already
                // uses for the same shape in FilterTree, and it is honest:
                // they are toggles that swap the explanation below them.
                role="group"
                aria-label="Answer choices"
                className="mb-4 flex flex-wrap gap-1 border-b border-divider pb-3"
              >
                {question.choices.map((choice) => {
                  const isOn = choice.label === option;
                  const isRight = choice.label === question.correctAnswer;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      aria-pressed={isOn}
                      onClick={() => setOption(choice.label)}
                      className={`flex min-h-11 items-center rounded-[2px] border px-3 text-xs ${
                        isOn
                          ? isRight
                            ? "border-green bg-green/10 text-green"
                            : "border-red bg-red/10 text-red"
                          : "border-divider text-text-2 hover:border-input-border hover:text-text"
                      }`}
                    >
                      Option {choice.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* the card for whichever option is open */}
            {parsed.parsed && active && (
              <div
                className={`mb-5 rounded-[2px] border p-3 ${
                  active.isCorrect ? "border-green/50 bg-green/10" : "border-red/50 bg-red/10"
                }`}
              >
                <p
                  className={`mb-2 text-xs font-medium tracking-wide uppercase ${
                    active.isCorrect ? "text-green" : "text-red"
                  }`}
                >
                  {active.isCorrect ? "Correct Answer" : "Why this answer is wrong"}
                </p>
                {activeChoiceHtml && (
                  <div className="flex items-start gap-2">
                    <span className={`font-medium ${active.isCorrect ? "text-green" : "text-red"}`}>
                      {active.label}
                    </span>
                    <div
                      // Struck through only when it is wrong. Crossing out the
                      // correct answer would be exactly the wrong signal.
                      className={`prose-question flex-1 text-sm ${
                        active.isCorrect ? "text-text" : "text-text-2 line-through decoration-red/70"
                      }`}
                      dangerouslySetInnerHTML={{ __html: activeChoiceHtml }}
                    />
                  </div>
                )}
                {active.reasonHtml ? (
                  <div
                    className="prose-question mt-3 border-t border-divider/60 pt-3 text-sm text-text-2"
                    dangerouslySetInnerHTML={{ __html: active.reasonHtml }}
                  />
                ) : (
                  !active.isCorrect && (
                    <p className="mt-3 border-t border-divider/60 pt-3 text-sm text-text-3">
                      The official explanation does not give a separate reason for this choice. The
                      steps below show why {question.correctAnswer} is right.
                    </p>
                  )
                )}
              </div>
            )}

            {/* the working, as numbered steps */}
            {parsed.steps.length > 0 && (
              // Rebuilt around one question: what does a student who just got
              // this wrong actually need to see?
              //
              // The quoted phrase is gone. It rendered the MathML's SCREEN
              // READER text as visible prose - "left parenthesis p plus 3 right
              // parenthesis plus 8 equals 10" - to a student who had just read
              // the real equation two inches above it. The yellow mark then
              // aimed their eye at exactly that noise. Deleting the block
              // removes the gibberish and the highlight the owner asked twice
              // to be rid of.
              //
              // Numbered discs, not identical dots: the whole point of steps is
              // the order, and on a phone a student tracks their place by the
              // number. Body copy moves from text-sm to text-base with relaxed
              // leading, because this is the paragraph the entire screen exists
              // to deliver and it was set smaller than the answer choices.
              <ol className="flex flex-col gap-5">
                {parsed.steps.map((step) => (
                  <li key={step.number} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-blue/40 bg-blue/10 font-heading text-sm text-blue-on-wash"
                    >
                      {step.number}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-heading text-base text-text">{step.title}</p>
                      <div
                        className="prose-question mt-2 text-base leading-relaxed text-text-2"
                        dangerouslySetInnerHTML={{ __html: step.bodyHtml }}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {/* The one-sentence working, for a student reading a distractor's
                card. Same type as a step body so the two read as one voice. */}
            {shortWorkingHtml && (
              <div>
                <p className="font-heading text-base text-text">
                  Why {question.correctAnswer} is right
                </p>
                <div
                  className="prose-question mt-2 text-base leading-relaxed text-text-2"
                  dangerouslySetInnerHTML={{ __html: shortWorkingHtml }}
                />
              </div>
            )}

            {/* The rationale had a shape this parser does not know, or it named
                a letter the answer key does not - either way the official text
                is shown whole, which is what it always was. */}
            {showWholeRationale && (
              <div>
                {parsed.letterMismatch && (
                  // TWO QUESTIONS IN THE BANK, AND THE WORST THING ON THE SCREEN
                  // WITHOUT THIS.
                  //
                  // Their rationale opens "Choice D is correct" over an answer
                  // key of A. The key is right and the reasoning is right - the
                  // letters are stale, left from an option order the bank no
                  // longer uses - but a student who has just been ticked green
                  // for A reads "Choice D is correct" under the words "Official
                  // explanation" and has no way to tell which half to believe.
                  //
                  // The official text still prints in full below, untouched:
                  // CLAUDE.md is absolute that these are shown, and this one is
                  // mislabelled rather than wrong. What changes is that the app
                  // says so first, in the student's own terms.
                  //
                  // Orange, not yellow: CLAUDE.md caps yellow at twice a screen
                  // and the English chip and the mark-for-review star already
                  // spend both. Same border/wash/ink shape as every other notice
                  // in the app (see src/app/app/mistakes/page.tsx).
                  <div className="mb-4 rounded-[2px] border border-orange/40 bg-orange/10 p-3">
                    <p className="mb-1 text-xs font-medium tracking-wide text-orange uppercase">
                      About the letters below
                    </p>
                    <p className="text-sm text-text-2">
                      This explanation names the choices in a different order from the options
                      above, so its letters do not match this question. The correct answer here is{" "}
                      {question.correctAnswer}. Follow its reasoning, not its letters.
                    </p>
                  </div>
                )}
                <p className="mb-2 text-xs font-medium tracking-wide text-text-3 uppercase">
                  Official explanation
                </p>
                <div
                  className="prose-question text-sm text-text-2"
                  dangerouslySetInnerHTML={{ __html: question.rationaleHtml }}
                />
              </div>
            )}
          </div>
        )}

        {tab === "ask" && (
          <div role="tabpanel" aria-labelledby="tab-ask">
            <AiExplainPanel key={question.id} questionId={question.id} />
          </div>
        )}

        {tab === "info" && (
          <div role="tabpanel" aria-labelledby="tab-info">
            <div className="rounded-[2px] border border-divider bg-canvas p-4">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="font-heading text-sm text-text">Question Info</h2>
                <button
                  onClick={() => setTab("explanation")}
                  className="flex min-h-11 items-center rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text"
                >
                  Back to Question
                </button>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
                {question.own ? (
                  <InfoCell label="Book">
                    <span className="text-sm text-text">{question.own.place}</span>
                  </InfoCell>
                ) : (
                  <InfoCell label="Question ID">
                    {/* Every question has one and it is shown in full - a
                        truncated id is useless in a bug report. */}
                    <span className="font-mono text-xs break-all text-text">{question.id}</span>
                  </InfoCell>
                )}
                <InfoCell label="Domain">
                  <span className="text-sm text-text">{question.domain}</span>
                </InfoCell>
                <InfoCell label="Skill">
                  <span className="text-sm text-text">{question.skill}</span>
                </InfoCell>
                <InfoCell label="Difficulty">
                  <DifficultyChip difficulty={question.difficulty} />
                </InfoCell>
              </dl>
            </div>
          </div>
        )}
      </div>

      {/* On a phone the panel covers the question, so it needs its own way
          back. On desktop it is docked beside the question and this is noise. */}
      {expanded && (
        <div className="shrink-0 border-t border-divider p-2 lg:hidden">
          <button
            onClick={onClose}
            className="flex min-h-11 w-full items-center justify-center rounded-[2px] border border-divider text-sm text-text-2"
          >
            Back to the question
          </button>
        </div>
      )}
    </div>
  );
}

function PanelTab({
  id,
  current,
  onSelect,
  label,
}: {
  id: Tab;
  current: Tab;
  onSelect: (tab: Tab) => void;
  label: string;
}) {
  const isOn = current === id;
  return (
    <button
      id={`tab-${id}`}
      role="tab"
      aria-selected={isOn}
      onClick={() => onSelect(id)}
      className={`min-h-11 flex-1 border-b-2 px-2 text-xs ${
        isOn ? "border-blue text-text" : "border-transparent text-text-2 hover:text-text"
      }`}
    >
      {label}
    </button>
  );
}

function InfoCell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 text-[10px] font-medium tracking-wider text-text-3 uppercase">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

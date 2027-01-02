"use client";

import { useState, useSyncExternalStore } from "react";
import { AiExplainPanel } from "@/components/practice/AiExplainPanel";
import { AI_HELP_FOR_STUDENTS } from "@/lib/ai-switch";
import { OfficialExplanation } from "@/components/practice/OfficialExplanation";
import { DifficultyChip } from "@/components/practice/QuestionChips";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useDialog } from "@/components/app/useDialog";
import { BookSolution } from "@/components/books/BookSolution";
import type { DrawnSolution } from "@/lib/book-text";
import type { QuestionData } from "@/lib/practice-session";
import { useT } from "@/lib/i18n/client";
import { TeacherVideo } from "@/components/pro/TeacherVideo";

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
  communityStats,
  expanded,
  onClose,
  onReport,
}: {
  question: QuestionData;
  // The book's Uzbek solution, when somebody the book is open for has the
  // question in front of them. Decided on the server, never here.
  solution?: DrawnSolution;
  selectedChoice: string | null;
  // How many of every hundred students chose each answer. Null until about 30
  // of them have.
  communityStats?: { choice: string; percent: number }[] | null;
  // false = docked on desktop and out of the way on a phone; true = the student
  // asked for it, so it takes over the screen on a phone too. Chosen with CSS
  // rather than a matchMedia read, so there is no first render at the wrong
  // size and no effect to keep in sync.
  expanded: boolean;
  onClose: () => void;
  onReport: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("explanation");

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
        : { role: "complementary" as const, "aria-label": t("Explanation") })}
      // Hidden until the student ASKS for it, at every width. It used to slam
      // open the instant Check was pressed: the answer, the reason and the full
      // working, before the student had a second to look at their own mistake.
      // The Explanation button in the bottom bar opens it.
      className={`${
        expanded
          ? "animate-panel-in fixed inset-0 z-[45] flex lg:static lg:z-auto lg:w-[26rem] lg:border-l"
          : "hidden"
      } min-h-0 shrink-0 flex-col border-divider bg-surface`}
    >
      <div className="flex min-h-14 shrink-0 items-center gap-1 pt-1 pr-2 pl-5">
        <h2 id="explanation-panel-title" className="mr-auto font-heading text-lg font-semibold text-text">
          {t("Explanation")}
        </h2>
        <button
          type="button"
          onClick={onReport}
          className="min-h-11 rounded-control px-3 text-base text-text-2 hover:bg-lift hover:text-text"
        >
          {t("Report")}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Close the explanation")}
          title={t("Close")}
          className="flex h-11 w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>

      {/* the three things this panel can show */}
      <div role="tablist" aria-label={t("Explanation views")} className="flex shrink-0 border-b border-divider px-2">
        <PanelTab id="explanation" current={tab} onSelect={setTab} label={t("Explanation")} />
        {/* The AI is given the official explanation to work from, and a
            question that stands only in a book has none. */}
        {AI_HELP_FOR_STUDENTS && !question.own && (
          <PanelTab id="ask" current={tab} onSelect={setTab} label={t("Ask AI")} />
        )}
        <PanelTab id="info" current={tab} onSelect={setTab} label={t("Question info")} />
      </div>

      {/* explanation-page carries the watermark on a phone, where this covers
          the page that has it. The box holds still; the one inside it scrolls. */}
      <div className="explanation-page flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          {tab === "explanation" && (
            <div role="tabpanel" aria-labelledby="tab-explanation" className="flex flex-col gap-7">
              {/* First, because it is short and in the student's own language.
                  The official explanation follows it, whole. */}
              {solution && <BookSolution {...solution} />}

              {/* A teacher's clip on a hard question (SAT TOP Pro). */}
              {!question.own && <TeacherVideo key={question.id} questionId={question.id} />}

              <OfficialExplanation
                question={question}
                selectedChoice={selectedChoice}
                communityStats={communityStats}
              />
            </div>
          )}

          {AI_HELP_FOR_STUDENTS && tab === "ask" && (
            <div role="tabpanel" aria-labelledby="tab-ask">
              <AiExplainPanel key={question.id} questionId={question.id} />
            </div>
          )}

          {tab === "info" && (
            <div role="tabpanel" aria-labelledby="tab-info">
              <dl className="flex flex-col gap-5">
                {question.own ? (
                  <InfoCell label={t("Book")}>{question.own.place}</InfoCell>
                ) : (
                  <InfoCell label={t("Question ID")}>
                    {/* Every question has one and it is shown in full - a
                        student quoting it in a report is what makes that report
                        actionable. */}
                    <span className="font-mono text-sm break-all">{question.id}</span>
                  </InfoCell>
                )}
                <InfoCell label={t("Domain")}>{question.domain}</InfoCell>
                <InfoCell label={t("Skill")}>{question.skill}</InfoCell>
                <InfoCell label={t("Difficulty")}>
                  <DifficultyChip difficulty={question.difficulty} />
                </InfoCell>
              </dl>
            </div>
          )}
        </div>
      </div>

      {/* On a phone the panel covers the question, so it needs its own way
          back that is reachable without aiming at the X in the corner. */}
      {expanded && (
        <div className="shrink-0 border-t border-divider p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:hidden">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-12 w-full items-center justify-center rounded-control bg-blue-button text-base font-medium text-on-accent hover:brightness-110"
          >
            {t("Back to the question")}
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
      type="button"
      id={`tab-${id}`}
      role="tab"
      aria-selected={isOn}
      onClick={() => onSelect(id)}
      className={`min-h-11 flex-1 border-b-2 px-2 text-base whitespace-nowrap ${
        isOn ? "border-blue font-medium text-text" : "border-transparent text-text-2 hover:text-text"
      }`}
    >
      {label}
    </button>
  );
}

function InfoCell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-text-3">{label}</dt>
      <dd className="mt-0.5 min-w-0 text-base text-text">{children}</dd>
    </div>
  );
}

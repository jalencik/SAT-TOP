"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { QuestionBody, type RenderableQuestion } from "@/components/practice/QuestionBody";
import { submitPastPaperAnswer } from "@/lib/past-papers-answer";
import type { PastPaperQuestion, PastPaperSectionKind } from "@/lib/past-papers";
import { BackLink } from "@/components/app/BackLink";

// The Past Papers question runner - a deliberately smaller sibling of
// QuestionScreen. No timer, no mark-for-review, no exam chrome: this is
// untimed content practice in a labelled legacy format
// (SAT-TOP-BUILD-SPEC-v2.md section D), not a mock. It reuses QuestionBody
// (CLAUDE.md non-negotiable #8: fix the renderer, never build a second one)
// for the exact same MathML/HTML rendering the digital bank gets.

type PerQuestionState = {
  selectedChoice: string | null;
  isCorrect: boolean | null;
  checked: boolean;
};

function toRenderable(
  q: PastPaperQuestion,
  section: PastPaperSectionKind
): RenderableQuestion {
  return {
    id: q.id,
    section: section === "math" ? "math" : "rw",
    questionType: q.choices ? "mcq" : "spr",
    stimulusHtml: q.stimulusHtml,
    stemHtml: q.stemHtml,
    choices: q.choices,
  };
}

export function PastPaperRunner({
  sectionKind,
  questions,
  initialAttempts,
  initialIndex,
  backHref,
  backLabel,
}: {
  sectionKind: PastPaperSectionKind;
  questions: PastPaperQuestion[];
  initialAttempts: Record<string, { selectedChoice: string | null; isCorrect: boolean | null }>;
  initialIndex: number;
  backHref: string;
  backLabel: string;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [sprDraft, setSprDraft] = useState("");
  const [states, setStates] = useState<Record<string, PerQuestionState>>(() => {
    const map: Record<string, PerQuestionState> = {};
    for (const q of questions) {
      const a = initialAttempts[q.id];
      map[q.id] = {
        selectedChoice: a?.selectedChoice ?? null,
        isCorrect: a?.isCorrect ?? null,
        // An answer already saved from a previous visit counts as checked -
        // resuming should not un-reveal a question the student already saw.
        checked: a != null && a.selectedChoice != null,
      };
    }
    return map;
  });

  const question = questions[index];
  const state = states[question.id];
  const isLast = index === questions.length - 1;
  const isFirst = index === 0;

  function updateState(id: string, patch: Partial<PerQuestionState>) {
    setStates((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  // Queues submitPastPaperAnswer calls rather than firing them in parallel -
  // mirrors the same fix in QuestionScreen.tsx's submitSequenced (see its
  // comment). Without this, a rapid re-pick - or the same re-pick landing out
  // of order on a slow connection - can leave the saved answer as whichever
  // request's write happened to land last, not the choice actually picked
  // last.
  const submitQueueRef = useRef<Promise<void>>(Promise.resolve());
  function submitSequenced(questionId: string, choice: string): Promise<{ isCorrect: boolean }> {
    const run = submitQueueRef.current.then(() => submitPastPaperAnswer(questionId, choice));
    submitQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async function handlePick(label: string) {
    if (state.checked) return;
    updateState(question.id, { selectedChoice: label });
    const { isCorrect } = await submitSequenced(question.id, label);
    updateState(question.id, { isCorrect });
  }

  async function handleCheck() {
    if (state.checked) return;
    if (question.choices) {
      if (!state.selectedChoice) return;
      updateState(question.id, { checked: true });
    } else {
      if (!sprDraft.trim()) return;
      const { isCorrect } = await submitSequenced(question.id, sprDraft);
      updateState(question.id, { selectedChoice: sprDraft, isCorrect, checked: true });
    }
  }

  function goTo(newIndex: number) {
    if (newIndex < 0 || newIndex >= questions.length) return;
    setIndex(newIndex);
    setSprDraft("");
  }

  const answeredCount = questions.filter((q) => states[q.id]?.checked).length;
  const allAnswered = answeredCount === questions.length;
  // Raw count only, same reasoning as ExamResults for mocks: no scaled score,
  // and no domain/skill breakdown - PastPaperQuestion carries neither field
  // (see src/lib/past-papers.ts), because this data was hand-transcribed from
  // a 2017-2020 paper PDF and CB's own answer-key source for it, not the
  // digital bank's metadata-rich pipeline. Showing a breakdown here would mean
  // inventing categories that do not exist in the source.
  const rawScore = questions.filter((q) => states[q.id]?.isCorrect).length;

  // Same rule QuestionBody uses to decide whether to draw two panes at all
  // (its `isSplit`): a question with a stimulus gets passage-left /
  // question-right, one without stays a single column.
  const isSplit = Boolean(question.stimulusHtml);

  return (
    // max-w-2xl (672px) was strangling the split reading layout. QuestionBody
    // turns the two panes side by side at md (768px VIEWPORT, not a container
    // query) - so on a desktop the panes did go horizontal, but inside this
    // 672px shell, which left each of them about 336px wide. The passage came
    // out as a column of two or three words per line. QuestionScreen and
    // ExamScreen put no cap here at all for exactly this reason; Past Papers
    // was the outlier.
    //
    // max-w-6xl (1152px) rather than no cap: the passage pane takes the
    // majority of this width, and uncapped on an ultra-wide monitor that
    // becomes a 1400px-plus line of prose, which reads worse than the
    // too-narrow version. 1152px puts the passage at roughly 645px of text -
    // about the 80 characters a line wants.
    //
    // Still max-w-2xl with no stimulus: a single-column question has nothing
    // to fill the extra width with, and widening its card would only float a
    // 672px text column inside a 1152px box.
    <div
      className={`mx-auto flex w-full flex-1 flex-col px-4 py-5 ${
        isSplit ? "max-w-6xl" : "max-w-2xl"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <BackLink href={backHref} label={backLabel} />
        <span className="text-xs text-text-3">
          {answeredCount} / {questions.length} answered
        </span>
      </div>

      {/* Position dots - tap any to jump straight there. Scrolls horizontally
          on a phone rather than wrapping, so it never pushes the question
          below the fold on a 375px screen. */}
      <div className="mt-3 -mx-4 overflow-x-auto px-4">
        <div className="flex gap-1.5 pb-1">
          {questions.map((q, i) => {
            const s = states[q.id];
            const isCurrent = i === index;
            let dotClass = "border-divider text-text-3";
            if (s?.checked) {
              dotClass =
                s.isCorrect === true
                  ? "border-green bg-green/15 text-green"
                  : "border-red bg-red/15 text-red";
            }
            if (isCurrent) dotClass += " ring-2 ring-blue";
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Question ${q.position}${isCurrent ? " (current)" : ""}`}
                aria-current={isCurrent ? "true" : undefined}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border text-xs font-medium ${dotClass}`}
              >
                {q.position}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex-1 rounded-[2px] border border-divider bg-surface">
        <QuestionBody
          question={toRenderable(question, sectionKind)}
          splitResizable
          // The passage takes the majority, per the Past Papers spec: these
          // are the long 2017-2020 prose passages, and the student reads far
          // more than they answer. The mock exam and practice keep the even
          // Bluebook split - this is a per-surface prop, not a change to the
          // shared default. Still draggable from here, 25% to 75%.
          defaultSplitPercent={62}
          selectedChoice={state.selectedChoice}
          sprValue={question.choices ? "" : (state.selectedChoice ?? sprDraft)}
          eliminated={new Set()}
          locked={state.checked}
          revealAnswer={state.checked ? question.correctAnswer : null}
          // Past papers keeps its own behaviour: it reveals on the first check,
          // because this is a completed exam being reviewed rather than a
          // drill. AnswerChoiceList now takes the SET of wrong picks instead of
          // a boolean, so the single wrong choice is handed over as a one-item
          // set. Without this the screen would silently lose its red entirely.
          wrongChoices={
            state.checked && state.selectedChoice && state.selectedChoice !== question.correctAnswer
              ? new Set([state.selectedChoice])
              : undefined
          }
          onPick={handlePick}
          onSprChange={setSprDraft}
          onToggleEliminate={() => {}}
          eliminateVisible={false}
          onCheck={handleCheck}
          beforeStem={
            <p className="mb-2 text-xs font-medium tracking-wide text-text-3 uppercase">
              Question {question.position} of {questions.length}
            </p>
          }
          actionBar={
            <div className="flex items-center justify-between gap-3 border-t border-divider px-6 py-4">
              <button
                type="button"
                onClick={() => goTo(index - 1)}
                disabled={isFirst}
                className="flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                disabled={isLast}
                className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent disabled:opacity-40"
              >
                Next
              </button>
            </div>
          }
        >
          {state.checked && (
            <div className="mt-6 border-t border-divider pt-4">
              <p className="font-heading text-sm text-text">
                {state.isCorrect ? "Correct" : "Incorrect"} — correct answer: {question.correctAnswer}
              </p>
              <div
                className="prose-question mt-2 text-sm text-text-2"
                dangerouslySetInnerHTML={{ __html: question.rationaleHtml }}
              />
            </div>
          )}
        </QuestionBody>
      </div>

      {/* The finish screen. mock/ExamResults.tsx is the reference pattern
          (CLAUDE.md non-negotiable #8's sibling idea: reuse the renderer,
          don't build a second one from scratch) - same animate-pop headline
          score, same animate-rise detail below it, same "raw count, not a
          scaled score" honesty. What's deliberately absent: a section/domain
          breakdown, because getSectionQuestions() never carries that for past
          papers (see the rawScore comment above) - unlike the mock exam,
          which always has a real rw/math split to show. */}
      {isLast && allAnswered && (
        <div className="animate-pop mt-4 rounded-[2px] border border-divider bg-surface p-5 text-center">
          <p className="text-xs text-text-3 uppercase tracking-wide">Section complete - raw score</p>
          <p className="font-heading text-3xl text-text">
            {rawScore} <span className="text-lg font-normal text-text-3">/ {questions.length}</span>
          </p>
          <p className="mt-1 text-xs text-text-3">
            A count of correct answers, not an estimated SAT score - this paper predates the digital
            exam&apos;s scale and has no official curve to convert with.
          </p>

          <div
            className="animate-rise mt-4 grid grid-cols-6 gap-1.5 sm:grid-cols-10"
            style={{ animationDelay: "100ms" }}
          >
            {questions.map((q) => {
              const correct = states[q.id]?.isCorrect === true;
              return (
                <span
                  key={q.id}
                  title={`Question ${q.position}: ${correct ? "correct" : "incorrect"}`}
                  className={`flex h-9 items-center justify-center rounded-[2px] border text-xs font-medium ${
                    correct ? "border-green bg-green/15 text-green" : "border-red bg-red/15 text-red"
                  }`}
                >
                  {q.position}
                </span>
              );
            })}
          </div>

          <Link
            href={backHref}
            className="animate-rise mt-5 inline-flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
            style={{ animationDelay: "180ms" }}
          >
            Back to {backLabel}
          </Link>
        </div>
      )}
    </div>
  );
}

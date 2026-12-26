"use client";

import { useState, useTransition } from "react";
import { CheckIcon } from "@/components/app/icons";
import { CloseIcon } from "@/components/practice/exam-icons";
import { gradeQuizAttempt, type CourseQuizQuestionPublic, type QuizGradeResult } from "@/lib/course-quiz";
import { useT } from "@/lib/i18n/client";

// The four looks an answer choice has on a question (AnswerChoice.tsx). The
// first ground differs: these stand on a card, and in the light theme a card is
// the same white as a choice, so it takes the color of the page instead.
const CHOICE = {
  neutral: "border-transparent bg-canvas text-text enabled:hover:border-picked-edge",
  picked: "border-picked-edge bg-picked text-on-picked",
  correct: "border-green bg-green/15 text-text",
  incorrect: "border-red bg-red/15 text-text",
} as const;

// Student-facing quiz runner for a course. MVP scope (AGENT_BRIEF): state
// lives only in this component - no attempt history is saved, so refreshing
// the page loses progress. Grading is a single round trip to
// gradeQuizAttempt, which holds the answer key server-side and only reveals
// correct_choice_index in what it returns after the student has answered
// every question - the choices themselves never carry it.
export function CourseQuiz({
  quizId,
  title,
  questions,
}: {
  quizId: string;
  title: string;
  questions: CourseQuizQuestionPublic[];
}) {
  const t = useT();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<QuizGradeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const allAnswered = questions.length > 0 && questions.every((q) => answers[q.id] !== undefined);
  const resultByQuestion = new Map((result?.results ?? []).map((r) => [r.questionId, r]));

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      try {
        const graded = await gradeQuizAttempt(quizId, answers);
        setResult(graded);
      } catch {
        // NOT e.message. React strips the message off anything a server action
        // throws in a production build, so `e.message` here was never the
        // sentence gradeQuizAttempt wrote - it was "Minified React error #xxx",
        // and the honest fallback beside it was the branch that never ran.
        // Showing a student an error code tells them nothing and makes the
        // quiz look broken rather than the connection.
        setError(t("Couldn't submit the quiz. Check your connection and try again."));
      }
    });
  }

  function handleRetake() {
    setAnswers({});
    setResult(null);
    setError(null);
  }

  return (
    <div className="rounded-card bg-surface p-4 sm:p-5">
      <h2 className="font-heading text-lg font-semibold text-text">{title}</h2>

      {result && (
        // The score appears after grading with nothing to announce it, so a
        // screen-reader user pressed Submit and heard silence.
        <div role="status" aria-live="polite" className="animate-rise mt-1">
          <p className="font-heading text-2xl font-semibold text-text">
            {t("{score} / {total} correct", { score: result.score, total: result.total })}
          </p>
        </div>
      )}

      <ol className="mt-4 flex flex-col gap-6">
        {questions.map((question, qi) => {
          const questionResult = resultByQuestion.get(question.id);
          return (
            <li key={question.id}>
              <p className="text-text">
                {qi + 1}. {question.prompt}
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {question.choices.map((choice, ci) => {
                  const isSelected = answers[question.id] === ci;
                  const isCorrectChoice = !!questionResult && ci === questionResult.correctChoiceIndex;
                  const isWrongSelected = !!questionResult && !isCorrectChoice && isSelected;
                  const look = isCorrectChoice
                    ? "correct"
                    : isWrongSelected
                      ? "incorrect"
                      : isSelected && !questionResult
                        ? "picked"
                        : "neutral";
                  return (
                    <button
                      key={ci}
                      type="button"
                      // Selection was expressed only as a color, which a
                      // screen reader cannot perceive at all - so a student using one
                      // had no way to know which choice they had picked. Matches
                      // AnswerChoice.tsx, which already does this.
                      aria-pressed={isSelected}
                      disabled={!!result || pending}
                      onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: ci }))}
                      className={`flex min-h-12 items-center justify-between gap-3 rounded-choice border px-4 py-2.5 text-left transition-colors ${CHOICE[look]}`}
                    >
                      <span className="min-w-0 flex-1 break-words">{choice}</span>
                      {/* Color is never the only signal here either - see the
                          same rule in AnswerChoice.tsx (practice engine). This
                          screen had the color-only version of that exact bug:
                          right/wrong was told by border/text color alone,
                          invisible to a color-blind student. */}
                      {isCorrectChoice && (
                        <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-green">
                          <CheckIcon width={16} height={16} strokeWidth={2.5} /> {t("Correct")}
                        </span>
                      )}
                      {isWrongSelected && (
                        <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-red">
                          <CloseIcon width={16} height={16} strokeWidth={2.5} aria-hidden="true" /> {t("Incorrect")}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red">
          {error}
        </p>
      )}

      <div className="mt-5">
        {result ? (
          <button
            type="button"
            onClick={handleRetake}
            className="min-h-11 rounded-control border border-input-border px-4 text-text hover:bg-lift"
          >
            {t("Retake quiz")}
          </button>
        ) : (
          <button
            type="button"
            disabled={!allAnswered || pending}
            onClick={handleSubmit}
            className="min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-40"
          >
            {pending ? t("Submitting…") : t("Submit quiz")}
          </button>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { gradeQuizAttempt, type CourseQuizQuestionPublic, type QuizGradeResult } from "@/lib/course-quiz";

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
        setError("Couldn't submit the quiz. Check your connection and try again.");
      }
    });
  }

  function handleRetake() {
    setAnswers({});
    setResult(null);
    setError(null);
  }

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4">
      <h2 className="text-sm font-medium text-text-2">{title}</h2>

      {result && (
        // The score appears after grading with nothing to announce it, so a
        // screen-reader user pressed Submit and heard silence.
        <div
          role="status"
          aria-live="polite"
          className="animate-rise mt-3 rounded-[2px] border border-blue bg-blue/10 px-3 py-2"
        >
          <p className="font-heading text-lg text-text">
            {result.score} / {result.total} correct
          </p>
        </div>
      )}

      <ol className="mt-4 flex flex-col gap-5">
        {questions.map((question, qi) => {
          const questionResult = resultByQuestion.get(question.id);
          return (
            <li key={question.id}>
              <p className="text-sm text-text">
                {qi + 1}. {question.prompt}
              </p>
              <div className="mt-2 flex flex-col gap-2">
                {question.choices.map((choice, ci) => {
                  const isSelected = answers[question.id] === ci;
                  const isCorrectChoice = !!questionResult && ci === questionResult.correctChoiceIndex;
                  const isWrongSelected = !!questionResult && !isCorrectChoice && isSelected;
                  let style = "border-divider text-text-2";
                  if (questionResult) {
                    if (isCorrectChoice) {
                      style = "border-green text-green";
                    } else if (isWrongSelected) {
                      style = "border-red text-red";
                    }
                  } else if (isSelected) {
                    style = "border-blue text-text";
                  }
                  return (
                    <button
                      key={ci}
                      type="button"
                    // Selection was expressed only as a border colour, which a
                    // screen reader cannot perceive at all - so a student using one
                    // had no way to know which choice they had picked. Matches
                    // AnswerChoice.tsx, which already does this.
                    aria-pressed={isSelected}
                      disabled={!!result || pending}
                      onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: ci }))}
                      className={`flex min-h-11 items-center justify-between gap-2 rounded-[2px] border px-3 text-left text-sm ${style}`}
                    >
                      <span className="min-w-0 flex-1 break-words">{choice}</span>
                      {/* Colour is never the only signal here either - see the
                          same rule and its glyphs in AnswerChoice.tsx (practice
                          engine). This screen had the color-only version of
                          that exact bug: right/wrong was told by border/text
                          colour alone, invisible to a colourblind student. */}
                      {isCorrectChoice && (
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-green">
                          <TickGlyph /> Correct
                        </span>
                      )}
                      {isWrongSelected && (
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-red">
                          <CrossGlyph /> Incorrect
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

      <div className="mt-4">
        {result ? (
          <button
            type="button"
            onClick={handleRetake}
            className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
          >
            Retake quiz
          </button>
        ) : (
          <button
            type="button"
            disabled={!allAnswered || pending}
            onClick={handleSubmit}
            className="min-h-11 rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent disabled:opacity-40"
          >
            {pending ? "Submitting…" : "Submit quiz"}
          </button>
        )}
      </div>
    </div>
  );
}

// Duplicated from AnswerChoice.tsx rather than imported - that module isn't a
// shared icon file, it's the practice engine's own component and its glyphs
// aren't exported. Same two paths, same aria-hidden (the adjacent word is
// what a screen reader announces).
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

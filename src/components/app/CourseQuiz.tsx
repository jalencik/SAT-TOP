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
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Couldn't submit the quiz. Check your connection and try again."
        );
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
        <div className="animate-rise mt-3 rounded-[2px] border border-blue bg-blue/10 px-3 py-2">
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
                  let style = "border-divider text-text-2";
                  if (questionResult) {
                    if (ci === questionResult.correctChoiceIndex) {
                      style = "border-green text-green";
                    } else if (isSelected) {
                      style = "border-red text-red";
                    }
                  } else if (isSelected) {
                    style = "border-blue text-text";
                  }
                  return (
                    <button
                      key={ci}
                      type="button"
                      disabled={!!result || pending}
                      onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: ci }))}
                      className={`min-h-11 rounded-[2px] border px-3 text-left text-sm ${style}`}
                    >
                      {choice}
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

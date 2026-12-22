import type { ReactNode } from "react";

// ONE ANSWER OF A DRAWN QUESTION, for the two drawings on the landing page. It
// looks like AnswerChoice does on the real question screens, and it is a
// drawing: no button, nothing to press, nothing for a keyboard to stop on.
//
// The questions in the drawings are our own. No question from the bank may
// stand on a page that is open to everybody (docs/licensing/content-policy.md).

type Look = "neutral" | "picked" | "correct" | "incorrect";

const BOX: Record<Look, string> = {
  neutral: "border-transparent bg-choice text-text",
  picked: "border-picked-edge bg-picked text-on-picked",
  correct: "border-green bg-green/15 text-text",
  incorrect: "border-red bg-red/15 text-text",
};

const LETTER: Record<Look, string> = {
  neutral: "bg-canvas text-blue",
  picked: "bg-on-picked text-picked",
  correct: "bg-green text-canvas",
  incorrect: "bg-red text-canvas",
};

const SAID: Record<Look, string | null> = {
  neutral: null,
  picked: null,
  correct: "Correct",
  incorrect: "Your answer",
};

export function SampleChoice({
  letter,
  look = "neutral",
  className = "",
  children,
}: {
  letter: string;
  look?: Look;
  className?: string;
  children: ReactNode;
}) {
  return (
    <li className={`flex items-center gap-3 rounded-choice border px-3 py-2.5 ${BOX[look]} ${className}`}>
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-semibold ${LETTER[look]}`}
      >
        {letter}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      {SAID[look] && <span className="shrink-0 text-sm font-medium">{SAID[look]}</span>}
    </li>
  );
}

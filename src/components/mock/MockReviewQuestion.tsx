"use client";

import type { ReactNode } from "react";
import { QuestionBody, type RenderableQuestion } from "@/components/practice/QuestionBody";
import { QuestionChips, SectionChip, type Difficulty } from "@/components/practice/QuestionChips";

// ONE FINISHED MOCK QUESTION, DRAWN THE WAY IT WAS SAT.
//
// The same QuestionBody the exam, practice and past papers use - so a passage,
// a MathML equation, an inline SVG chart and a figure look exactly as they did
// on the exam screen, and the Enlarge control on a chart works here too. It is
// LOCKED: nothing can be picked or crossed out, because this is a record of an
// answer already given, not a second attempt at it.
//
// A client component only because QuestionBody is one and takes callbacks.
// Every value arriving here was decided on the server by src/lib/mock-review.ts
// - including whether this student may be told the answer at all. When the
// question is withheld (it is also on an exam they are sitting right now),
// correctLabel is null, no row is lit green and there is no explanation to
// pass, so nothing here can reveal what the server kept back.

const noop = () => {};
const NONE = new Set<string>();

export function MockReviewQuestion({
  question,
  selectedLabel,
  correctLabel,
  sprValue,
  verdict,
  domain,
  skill,
  difficulty,
  children,
}: {
  question: RenderableQuestion;
  selectedLabel: string | null;
  correctLabel: string | null;
  sprValue: string;
  verdict: "correct" | "incorrect" | "omitted" | null;
  domain: string | null;
  skill: string | null;
  difficulty: Difficulty | null;
  children?: ReactNode;
}) {
  // A wrong pick is drawn red beside the green correct one - the "Incorrect"
  // band AnswerChoiceList already reserves when it reveals. An omitted
  // question has no pick to mark, only the correct row.
  const wrong =
    verdict === "incorrect" && selectedLabel && selectedLabel !== correctLabel ? new Set([selectedLabel]) : NONE;

  return (
    <QuestionBody
      question={question}
      selectedChoice={selectedLabel}
      sprValue={sprValue}
      eliminated={NONE}
      locked
      revealAnswer={correctLabel}
      wrongChoices={wrong}
      onPick={noop}
      onSprChange={noop}
      onToggleEliminate={noop}
      eliminateVisible={false}
      beforeStem={
        difficulty ? (
          <QuestionChips
            section={question.section}
            domain={domain ?? undefined}
            skill={skill ?? undefined}
            difficulty={difficulty}
          />
        ) : (
          <SectionChip section={question.section} />
        )
      }
    >
      {children}
    </QuestionBody>
  );
}

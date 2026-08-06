"use client";

import type { ReactNode } from "react";

// The one place a question is drawn on screen. Practice and the mock exam both
// render through this - they differ in the chrome around it (practice has
// Check / explanation / Try again, the exam has a countdown and a navigator),
// never in how a question itself looks.
//
// Extracted from QuestionScreen rather than copied. If a question renders
// wrong, this is the file to fix, and fixing it fixes both screens at once
// (CLAUDE.md non-negotiable #8: fix the renderer, never the question data).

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
  beforeStem,
  stemAside,
  communityStats,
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
  // Rendered under the choices: practice's feedback, explanation and metadata.
  children?: ReactNode;
}) {
  // Reading & Writing questions carry a passage, and only then does the screen
  // split into two panes on desktop. Math and standalone R&W stay single-column.
  const isSplit = question.section === "rw" && question.stimulusHtml;

  return (
    <div
      className={`flex flex-1 flex-col overflow-y-auto ${
        isSplit ? "md:flex-row md:divide-x md:divide-divider" : ""
      }`}
    >
      {isSplit && (
        <div className="flex-1 px-6 py-6 md:w-1/2">
          <div className="prose-question" dangerouslySetInnerHTML={{ __html: question.stimulusHtml! }} />
        </div>
      )}

      <div className={`flex-1 px-6 py-6 pb-24 ${isSplit ? "md:w-1/2" : "mx-auto w-full max-w-2xl"}`}>
        {beforeStem}
        <div className="flex items-start justify-between gap-3">
          <div className="prose-question flex-1" dangerouslySetInnerHTML={{ __html: question.stemHtml }} />
          {stemAside}
        </div>

        {question.questionType === "mcq" && question.choices && (
          <ul className="mt-5 flex flex-col gap-2">
            {question.choices.map((choice, i) => {
              const isSelected = selectedChoice === choice.label;
              const isElim = eliminated.has(choice.label);
              const isCorrectChoice = revealAnswer !== null && choice.label === revealAnswer;
              const isWrongPick = revealAnswer !== null && isSelected && choice.label !== revealAnswer;
              // Only meaningful once the answer is revealed - showing "62% chose
              // this" before a student has committed would just anchor guessing.
              const stat =
                revealAnswer !== null ? communityStats?.find((s) => s.choice === choice.label) : undefined;
              return (
                <li key={choice.label} className="flex items-center gap-2">
                  <button
                    disabled={locked || isElim}
                    onClick={() => onPick(choice.label)}
                    className={`flex min-h-11 flex-1 items-start gap-3 rounded-[2px] border px-3 py-2 text-left text-sm transition-colors ${
                      isCorrectChoice
                        ? "border-green bg-green/10 text-text"
                        : isWrongPick
                          ? "border-red bg-red/10 text-text"
                          : isSelected
                            ? "border-blue bg-blue/5 text-text"
                            : "border-divider text-text-2 hover:border-input-border"
                    } ${isElim ? "opacity-40" : ""}`}
                  >
                    <span className="font-medium">{choice.label}</span>
                    <span className="prose-question flex-1" dangerouslySetInnerHTML={{ __html: choice.html }} />
                    {stat !== undefined && (
                      <span className="shrink-0 self-center text-xs text-text-3" title="Percent of students who chose this">
                        {stat.percent}%
                      </span>
                    )}
                    <span className="hidden shrink-0 self-center text-[10px] text-text-3 sm:inline">
                      {CHOICE_KEYS[i]?.toUpperCase()}
                    </span>
                  </button>
                  {!locked && (
                    <button
                      onClick={() => onToggleEliminate(choice.label)}
                      aria-label={isElim ? `Restore choice ${choice.label}` : `Cross out choice ${choice.label}`}
                      className={`flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border text-xs ${
                        isElim ? "border-blue bg-blue text-on-blue" : "border-divider text-text-3"
                      }`}
                    >
                      {isElim ? "Undo" : `${choice.label}̶`}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {question.questionType === "spr" && (
          <div className="mt-5">
            <input
              type="text"
              value={sprValue}
              disabled={locked}
              onChange={(e) => onSprChange(e.target.value)}
              placeholder="Enter your answer"
              className="min-h-11 w-full max-w-xs rounded-[2px] border border-input-border bg-surface px-3 text-text placeholder:text-text-3"
            />
          </div>
        )}

        {children}
      </div>
    </div>
  );
}

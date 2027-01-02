"use client";

import { AnswerChoice, type AnswerChoiceState } from "@/components/practice/AnswerChoice";
import { useT } from "@/lib/i18n/client";

// The answers to one question. Practice, the mock exam, its review and Past
// Papers all draw them here.
export function AnswerChoiceList({
  choices,
  selectedChoice,
  eliminated,
  locked = false,
  revealAnswer = null,
  wrongChoices,
  eliminateVisible = true,
  onPick,
  onToggleEliminate,
  choicePercents = null,
}: {
  choices: { label: string; html: string }[];
  selectedChoice: string | null;
  eliminated: Set<string>;
  locked?: boolean;
  // The right answer, ONLY once practice has shown it. Null in an exam, where
  // the browser is never told.
  revealAnswer?: string | null;
  // Every answer this student has tried on this question and got wrong. They
  // stay red as more are tried, because ruling answers out is the work of a
  // multiple-choice question - and they never say which one is right, or there
  // would be nothing left to try again for.
  wrongChoices?: ReadonlySet<string>;
  eliminateVisible?: boolean;
  onPick: (label: string) => void;
  onToggleEliminate: (label: string) => void;
  // How many students picked each answer, in percent, keyed by letter. Given
  // only once the right answer has been found; a letter nobody picked is 0.
  choicePercents?: Record<string, number> | null;
}) {
  const t = useT();
  return (
    // exam-choice-region is a name other files look for: globals.css for the
    // hand cursor, and the letter keys, which still work with the focus in here.
    <ul className="exam-choice-region mt-5 flex flex-col gap-2.5">
      {choices.map((choice) => {
        let state: AnswerChoiceState = "neutral";
        if (revealAnswer !== null && choice.label === revealAnswer) state = "correct";
        else if (wrongChoices?.has(choice.label)) state = "incorrect";
        return (
          <AnswerChoice
            key={choice.label}
            label={choice.label}
            html={choice.html}
            selected={selectedChoice === choice.label}
            eliminated={eliminated.has(choice.label)}
            locked={locked}
            state={state}
            showEliminate={eliminateVisible && !locked}
            onPick={() => onPick(choice.label)}
            onToggleEliminate={() => onToggleEliminate(choice.label)}
            chosenPercent={choicePercents ? (choicePercents[choice.label] ?? 0) : undefined}
            t={t}
          />
        );
      })}
    </ul>
  );
}

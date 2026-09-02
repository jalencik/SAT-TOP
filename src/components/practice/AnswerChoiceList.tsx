"use client";

import { AnswerChoice, type AnswerChoiceState } from "@/components/practice/AnswerChoice";

// The block of answer options, plus the one control that belongs to them: the
// inline "Check" pill.
//
// Check is NOT in the bottom bar. It sits at the end of the option the student
// has actually selected, which is the single place their eye already is. It
// disappears the moment the answer is revealed, because there is nothing left
// to check.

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
  onCheck,
  communityStats,
}: {
  choices: { label: string; html: string }[];
  selectedChoice: string | null;
  eliminated: Set<string>;
  locked?: boolean;
  // The correct answer, ONLY once practice has revealed it. Null in an exam,
  // where the browser is never told which choice is right.
  revealAnswer?: string | null;
  // Marks the student's own pick as wrong WITHOUT disclosing which choice is
  // right. These were one flag until now - the correct choice went green at
  // the same instant the wrong one went red - which is exactly what the owner
  // called "a big red flag": a first miss handed the answer over and there was
  // nothing left to try again for.
  // Every option this student has already tried and got wrong on THIS
  // question. They stay struck red as more are tried, so the student can see
  // what they have ruled out - crossing them off is the actual work of a
  // multiple-choice question, and erasing the last wrong pick the moment they
  // chose another one threw that work away.
  wrongChoices?: ReadonlySet<string>;
  // The ABC toggle. False hides every cross-out circle and lets the option
  // boxes take back that horizontal space.
  eliminateVisible?: boolean;
  onPick: (label: string) => void;
  onToggleEliminate: (label: string) => void;
  // Omitted by the exam, which has no Check at all.
  onCheck?: () => void;
  // AGENT 4 WIRES IN HERE. Each entry becomes the `communityPercent` prop on
  // the matching AnswerChoice. Only read once the answer is revealed - showing
  // "62% chose this" before a student commits just anchors their guess.
  communityStats?: { choice: string; percent: number }[] | null;
}) {
  // Reserved on EVERY row, not just the selected one. The Check pill is drawn
  // inside the option the student picked, and the row used to grow to make
  // room for it at that moment - so picking an answer shoved the rest of the
  // list down ("it is bouncing up and down man"). Whether a pill can appear
  // here at all is a property of the SCREEN (practice has Check, the mock exam
  // does not), not of which row is selected, so the space is booked once for
  // the whole list and selecting only ever changes colour.
  const canCheck = Boolean(onCheck) && !locked;

  return (
    // exam-choice-region: everything inside gets the hand cursor (Bluebook
    // item 28, globals.css). Kept on this exact element on purpose - see
    // QuestionBody's comment above the call site - so the annotation layer's
    // cursor rules survive this list being rebuilt again later.
    <ul className="exam-choice-region mt-5 flex flex-col gap-2">
      {choices.map((choice) => {
        const isSelected = selectedChoice === choice.label;
        const isElim = eliminated.has(choice.label);

        let state: AnswerChoiceState = "neutral";
        if (revealAnswer !== null && choice.label === revealAnswer) state = "correct";
        else if (wrongChoices?.has(choice.label)) state = "incorrect";

        const stat =
          revealAnswer !== null
            ? communityStats?.find((s) => s.choice === choice.label)
            : undefined;

        const showCheck = Boolean(onCheck) && !locked && isSelected && !isElim;

        return (
          <AnswerChoice
            key={choice.label}
            label={choice.label}
            html={choice.html}
            selected={isSelected}
            eliminated={isElim}
            locked={locked}
            state={state}
            showEliminate={eliminateVisible && !locked}
            onPick={() => onPick(choice.label)}
            onToggleEliminate={() => onToggleEliminate(choice.label)}
            communityPercent={stat?.percent ?? null}
            reserveCheckSlot={canCheck}
            checkSlot={
              showCheck ? (
                <button
                  type="button"
                  onClick={onCheck}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent"
                >
                  Check
                </button>
              ) : undefined
            }
          />
        );
      })}
    </ul>
  );
}

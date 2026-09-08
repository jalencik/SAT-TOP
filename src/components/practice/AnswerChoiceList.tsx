"use client";

import { AnswerChoice, type AnswerChoiceState , type AnswerChoiceSurface } from "@/components/practice/AnswerChoice";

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
  surface,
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
  // Passed straight through to every option: which screen these are drawn on,
  // which is the same question as how round the box is. Omitted means square,
  // so a caller that has not been told stays exactly as it was.
  surface?: AnswerChoiceSurface;
}) {
  // Reserved on EVERY row, not just the selected one, and for the whole life
  // of the screen, not just while it is unlocked.
  //
  // The Check pill and the Correct/Incorrect flag are both drawn inside the
  // option box, and the row used to grow to make room for whichever one it
  // needed at that moment - so picking an answer shoved the rest of the list
  // down ("it is bouncing up and down man").
  //
  // This used to read `Boolean(onCheck) && !locked`, which fixed the picking
  // case and broke the checking case: `locked` flips true the instant a
  // correct answer is revealed, so the reserve vanished from all four rows at
  // once. Measured in Past Papers at 375px, pressing Check took every row from
  // 99.3px to 56px tall and widened the option box from 241.6px to 293.6px -
  // the whole list snapped upwards and reflowed under the student's finger, at
  // the exact moment they were reading the result.
  //
  // Whether this chrome can appear at all is a property of the SCREEN, not of
  // a row or a moment: practice and Past Papers always pass onCheck and always
  // reveal, the mock exam never does either. The two reveal terms are there so
  // that a future caller which reveals WITHOUT a Check pill still gets a band
  // to draw the outcome in, rather than having it land on top of the text.
  const reserveChrome =
    Boolean(onCheck) || revealAnswer !== null || (wrongChoices?.size ?? 0) > 0;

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
            surface={surface}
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
            reserveChrome={reserveChrome}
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

"use client";

import { useDialog } from "@/components/app/useDialog";

// Jump anywhere in the set, the way Bluebook's question list works.
//
// Marked-for-review came first, after the owner tested a resumed run and had
// no way to tell from this grid which questions he had already flagged - he
// had to open each one to check. That left the grid answering one of the two
// questions a student opens it for; the other, "which ones have I still not
// done?", was still a wall of identical boxes, and the only way to find an
// unanswered question was to walk the whole run with Next.
//
// It now carries the same three states the real Digital SAT navigator does -
// answered, not answered, marked for review - and the mock exam's own
// navigator (ExamScreen's `NavBox`) draws them the same way, so a student who
// learns one has learned the other.
//
// None of the three is signalled by colour alone, per the house rules:
//   - not answered is a DASHED border (Bluebook draws it the same way),
//   - answered is a solid border with a fill,
//   - marked for review is a bookmark glyph in the corner.
// Marked no longer replaces the answered look either - a question can be both,
// and the student needs to see both.
export function QuestionNavigator({
  total,
  numbers,
  currentIndex,
  markedIndexes,
  answeredIndexes,
  onPick,
  onClose,
}: {
  total: number;
  // What each tile says, when it is not 1, 2, 3: a sitting out of a book keeps
  // the book's numbers.
  numbers?: number[];
  currentIndex: number;
  // Zero-based positions marked for review. Optional so a caller with
  // nothing to report still gets the plain grid rather than a required prop
  // it has to invent an empty Set for.
  markedIndexes?: Set<number>;
  // Zero-based positions the student has already answered. Optional for the
  // same reason - and the distinction between "not in the set" and "the
  // caller does not track this at all" is load bearing: a caller that passes
  // nothing gets the old neutral boxes rather than every question labelled
  // "not answered", which would be a lie told to a screen reader.
  answeredIndexes?: Set<number>;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  const { ref: dialogRef, dialogProps } = useDialog({
    open: true,
    onClose,
    labelledBy: "question-navigator-title",
  });

  const knowsAnswered = answeredIndexes !== undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[70vh] w-full max-w-lg flex-col rounded-[2px] border border-divider bg-surface"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-divider px-5 py-4">
          <h2 id="question-navigator-title" className="font-heading text-lg text-text">
            Go to question
          </h2>
          <button onClick={onClose} className="min-h-11 min-w-11 text-text-2 hover:text-text" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {/* Column count is chosen so every box stays a 44px target on the
              narrowest phones. The dialog is w-full max-w-lg with a 1px
              border each side and p-4, so the grid gets viewport - 34px, and
              gap-2 is 8px between columns:
                320px, 6 cols: (286 - 40) / 6 = 41px   - too small, the bug
                320px, 5 cols: (286 - 32) / 5 = 50.8px
                360px, 6 cols: (326 - 40) / 6 = 47.7px
                375px, 6 cols: (341 - 40) / 6 = 50.2px
                512px (max-w-lg, binding from sm), 8 cols: (478 - 56) / 8 = 52.8px
              Six columns are safe from 338px; 360px is the round threshold
              below that with margin. Fixed counts rather than auto-fill so a
              question keeps the same row and column between a student's
              phone and a laptop - the grid is something they learn. */}
          <div className="grid grid-cols-5 gap-2 min-[360px]:grid-cols-6 sm:grid-cols-8">
            {Array.from({ length: total }, (_, i) => {
              const marked = markedIndexes?.has(i) ?? false;
              const answered = knowsAnswered ? answeredIndexes.has(i) : null;
              const current = i === currentIndex;
              // Built as a list so the state words land in the accessible name
              // in the same order they read on screen. A screen reader user got
              // a bare "Question 4" before, which is exactly the grid this
              // change exists to stop shipping.
              const number = numbers?.[i] ?? i + 1;
              const parts = [`Question ${number}`];
              if (answered !== null) parts.push(answered ? "answered" : "not answered");
              if (marked) parts.push("marked for review");
              return (
                <button
                  key={i}
                  onClick={() => onPick(i)}
                  aria-current={current ? "true" : undefined}
                  aria-label={parts.join(", ")}
                  className={`relative flex min-h-11 items-center justify-center rounded-[2px] border text-sm tabular-nums ${
                    answered === false ? "border-dashed" : ""
                  } ${
                    current
                      ? "border-blue bg-blue/15 font-medium text-text"
                      : answered === true
                        ? "border-blue/60 bg-blue/10 text-text hover:border-blue"
                        : answered === false
                          ? "border-input-border text-text-2 hover:border-blue hover:text-text"
                          : "border-divider text-text-2 hover:border-input-border hover:text-text"
                  }`}
                >
                  {number}
                  {/* The same bookmark glyph the Mark for Review button itself
                      draws, not an abstract dot. This was a 6px yellow circle,
                      which the owner read as a stray speck rather than as
                      "you flagged this one" - a dot has to be learned, whereas
                      the glyph is the control he just pressed. Same yellow as
                      that button, so it stays one semantic marker repeated
                      rather than a second decorative use of the colour. */}
                  {marked && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 h-3 w-3 text-yellow"
                    >
                      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>

          {/* Nothing here is guessable on its own - a dashed box means nothing
              until it is named once. Only shown when the caller actually tracks
              answered state, so it can never describe a distinction the grid
              above is not drawing. Same three phrases as the mock exam's review
              screen, deliberately. */}
          {knowsAnswered && (
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-3">
              <span>Filled = answered</span>
              <span>Dashed = not answered</span>
              <span>Bookmark = marked for review</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

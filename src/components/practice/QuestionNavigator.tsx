"use client";

import { useDialog } from "@/components/app/useDialog";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useLocale, useT } from "@/lib/i18n/client";

// THE LIST OF QUESTIONS. Practice, a book and the mock exam all open this one,
// and the mock's "Check your work" page draws the same tiles, so a student who
// has learned one has learned them all.
//
// Each tile says up to three things, and none of them by colour alone:
//   answered        a solid tile
//   not answered    a dashed outline, as in the real exam
//   marked          a bookmark in the corner, on top of either of the two

const BOOKMARK = "M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z";

export function QuestionTile({
  number,
  answered,
  marked = false,
  current = false,
  onPick,
}: {
  number: number;
  // Undefined when the screen does not keep track. That is not the same as
  // false: false is read out as "not answered".
  answered?: boolean;
  marked?: boolean;
  current?: boolean;
  onPick: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  // Written out here, not as a "Question {n}" line in the dictionary: that line
  // would also match every other English line that starts with "Question ".
  const name = [locale === "uz" ? `${number}-savol` : `Question ${number}`];
  if (answered !== undefined) name.push(answered ? t("answered") : t("not answered"));
  if (marked) name.push(t("marked for review"));
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={current ? "true" : undefined}
      aria-label={name.join(", ")}
      className={`relative flex min-h-11 items-center justify-center rounded-control border text-base ${
        answered
          ? "border-transparent bg-picked text-on-picked hover:brightness-110"
          : `border-input-border text-text hover:border-blue ${answered === false ? "border-dashed" : ""}`
      } ${current ? "font-semibold ring-2 ring-blue ring-offset-2 ring-offset-surface" : ""}`}
    >
      {number}
      {marked && (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={`absolute top-0.5 right-1 h-3.5 w-3.5 ${answered ? "text-sun" : "text-yellow"}`}
        >
          <path d={BOOKMARK} />
        </svg>
      )}
    </button>
  );
}

// None of the three can be guessed until it has been named once.
export function TileKey({ marks = true }: { marks?: boolean }) {
  const t = useT();
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-text-2">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-4 w-4 rounded-[4px] bg-picked" />
        {t("Answered")}
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-4 w-4 rounded-[4px] border border-dashed border-input-border" />
        {t("Not answered")}
      </li>
      {marks && (
        <li className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4 text-yellow">
            <path d={BOOKMARK} />
          </svg>
          {t("Marked for review")}
        </li>
      )}
    </ul>
  );
}

export function QuestionNavigator({
  total,
  numbers,
  currentIndex,
  markedIndexes,
  answeredIndexes,
  onPick,
  onClose,
  children,
}: {
  total: number;
  // What each tile says, when it is not 1, 2, 3: a sitting out of a book keeps
  // the book's numbers.
  numbers?: number[];
  currentIndex: number;
  // Both count from zero. Leave one out when the screen does not track it.
  markedIndexes?: ReadonlySet<number>;
  answeredIndexes?: ReadonlySet<number>;
  onPick: (index: number) => void;
  onClose: () => void;
  // Under the tiles: the mock's "Review and submit".
  children?: React.ReactNode;
}) {
  const t = useT();
  const { ref: dialogRef, dialogProps } = useDialog({
    open: true,
    onClose,
    labelledBy: "question-navigator-title",
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80%] w-full max-w-lg flex-col rounded-t-card border border-divider bg-surface sm:rounded-card"
      >
        <div className="flex shrink-0 items-center justify-between pt-3 pr-2 pl-4">
          <h2 id="question-navigator-title" className="font-heading text-lg font-semibold text-text">
            {t("Go to question")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close the question navigator")}
            className="flex h-11 w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {/* The column count keeps every tile 44px wide on the narrowest
              phones. The dialog is w-full max-w-lg with a 1px border each side
              and p-4, so the grid gets the screen less 34px, and gap-2 is 8px:
                320px, 6 columns: (286 - 40) / 6 = 41px     too small
                320px, 5 columns: (286 - 32) / 5 = 50.8px
                360px, 6 columns: (326 - 40) / 6 = 47.7px
                512px, 8 columns: (478 - 56) / 8 = 52.8px   (max-w-lg, from sm)
              Fixed counts and not auto-fill, so a question keeps its row and
              column: the list is a place a student learns. */}
          <div className="grid grid-cols-5 gap-2 min-[360px]:grid-cols-6 sm:grid-cols-8">
            {Array.from({ length: total }, (_, i) => (
              <QuestionTile
                key={i}
                number={numbers?.[i] ?? i + 1}
                answered={answeredIndexes?.has(i)}
                marked={markedIndexes?.has(i)}
                current={i === currentIndex}
                onPick={() => onPick(i)}
              />
            ))}
          </div>
        </div>

        <div className="shrink-0 border-t border-divider p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {answeredIndexes && <TileKey marks={markedIndexes !== undefined} />}
          {children}
        </div>
      </div>
    </div>
  );
}

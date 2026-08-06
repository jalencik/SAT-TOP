"use client";

import { useDialog } from "@/components/app/useDialog";

// Jump anywhere in the set, the way Bluebook's question list works. Kept to a
// plain numbered grid: with sets of a thousand-plus questions, anything richer
// (previews, per-question state) would be slower to scan, not clearer.
export function QuestionNavigator({
  total,
  currentIndex,
  onPick,
  onClose,
}: {
  total: number;
  currentIndex: number;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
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
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
            {Array.from({ length: total }, (_, i) => (
              <button
                key={i}
                onClick={() => onPick(i)}
                aria-current={i === currentIndex ? "true" : undefined}
                className={`flex min-h-11 items-center justify-center rounded-[2px] border text-sm ${
                  i === currentIndex
                    ? "border-blue bg-blue/15 font-medium text-text"
                    : "border-divider text-text-2 hover:border-input-border hover:text-text"
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

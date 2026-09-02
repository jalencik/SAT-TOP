"use client";

import { useDialog } from "@/components/app/useDialog";

// Jump anywhere in the set, the way Bluebook's question list works. Kept to a
// plain numbered grid: with sets of a thousand-plus questions, anything richer
// (previews, per-question state) would be slower to scan, not clearer.
//
// The one exception is marked-for-review, added after the owner tested a
// resumed run and had no way to tell, from this grid, which questions they
// had already flagged - they had to open each one to check. A single dot
// answers exactly that question at a glance without turning the grid into
// something busier to read.
export function QuestionNavigator({
  total,
  currentIndex,
  markedIndexes,
  onPick,
  onClose,
}: {
  total: number;
  currentIndex: number;
  // Zero-based positions marked for review. Optional so a caller with
  // nothing to report still gets the plain grid rather than a required prop
  // it has to invent an empty Set for.
  markedIndexes?: Set<number>;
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
            {Array.from({ length: total }, (_, i) => {
              const marked = markedIndexes?.has(i) ?? false;
              return (
                <button
                  key={i}
                  onClick={() => onPick(i)}
                  aria-current={i === currentIndex ? "true" : undefined}
                  aria-label={`Question ${i + 1}${marked ? ", marked for review" : ""}`}
                  className={`relative flex min-h-11 items-center justify-center rounded-[2px] border text-sm ${
                    i === currentIndex
                      ? "border-blue bg-blue/15 font-medium text-text"
                      : "border-divider text-text-2 hover:border-input-border hover:text-text"
                  }`}
                >
                  {i + 1}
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
        </div>
      </div>
    </div>
  );
}

// ONE REVIEWED QUESTION, BEFORE ITS DATA HAS ARRIVED.
//
// This is the boundary Previous and Next land on. A student stepping through
// their mistakes presses Next dozens of times in a row, and each press is a
// server read of the next question's passage, choices and official
// explanation. Without a boundary of its own, the question they had just
// finished stayed on screen, unchanged, until that read came back - so a
// press looked like it had not registered, and the natural response was to
// press again, which skipped a question. The owner's words for it: "it's not
// smooth enough when you're tapping the buttons".
//
// A SKELETON SHAPED LIKE THE PAGE, NOT THE FULL-SCREEN MOUNTAIN. Stepping
// between questions is one continuous task; a branded splash between every one
// of them would be louder than the wait it covers. Instead the top bar, the
// question and its four choices appear as outlines where they will be, and -
// the part that matters most - the Previous / Next bar stays exactly where it
// was, pinned to the bottom with the same height, so the thumb that just
// pressed Next is still resting on it when the next question arrives.
//
// No numbers ("3 of 12"), no letters, no verdict: nothing here could be read
// as a result (CLAUDE.md: never hardcode student statistics). The bar's two
// slots are plain outlines, not buttons - nothing in a loading screen should
// look pressable when it is not. Static rather than pulsing, so reduced motion
// has nothing to switch off. A server component: a loading boundary paints
// before any client JavaScript has hydrated.

const CHOICES = 4;

export default function MockReviewQuestionLoading() {
  return (
    <div className="flex min-h-full flex-col" aria-busy="true">
      <p role="status" className="sr-only">
        Loading question
      </p>

      {/* The top bar: "← All questions" on the left, the position on the right. */}
      <div className="border-b border-divider px-4 py-2" aria-hidden="true">
        <div className="mx-auto flex min-h-11 w-full max-w-5xl items-center justify-between gap-4">
          <span className="h-3 w-28 rounded-[2px] bg-surface" />
          <span className="h-3 w-12 rounded-[2px] bg-surface" />
        </div>
      </div>

      <div className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4" aria-hidden="true">
        {/* Section · Module · Question, then the verdict line. */}
        <span className="block h-3 w-56 rounded-[2px] bg-surface" />
        <span className="mt-2 block h-4 w-44 rounded-[2px] bg-surface" />

        {/* The question: a few lines of stem, then the answer choices at the
            practice screen's own 56px minimum row height. */}
        <div className="mt-6 flex flex-col gap-2">
          <span className="h-4 w-full rounded-[2px] bg-surface" />
          <span className="h-4 w-full rounded-[2px] bg-surface" />
          <span className="h-4 w-3/4 rounded-[2px] bg-surface" />
        </div>
        <div className="mt-6 flex flex-col gap-2">
          {Array.from({ length: CHOICES }, (_, i) => (
            <div key={i} className="flex min-h-14 items-center gap-3 border border-divider bg-surface px-3">
              <span className="h-7 w-7 shrink-0 rounded-full border border-divider" />
              <span className="h-3 flex-1 rounded-[2px] bg-divider" />
            </div>
          ))}
        </div>
      </div>

      {/* Previous / Next, where they were and as tall as they were. */}
      <div
        aria-hidden="true"
        className="sticky bottom-0 mt-auto border-t border-divider bg-canvas px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto grid w-full max-w-5xl grid-cols-2 gap-3">
          <span className="min-h-11 rounded-[2px] border border-divider" />
          <span className="min-h-11 rounded-[2px] border border-divider" />
        </div>
      </div>
    </div>
  );
}

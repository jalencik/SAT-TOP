import { BottomBar, QuestionBar } from "@/components/practice/QuestionBar";

// A QUESTION SCREEN, BEFORE ITS DATA HAS ARRIVED.
//
// A SKELETON SHAPED LIKE THE PAGE, NOT THE FULL-SCREEN MOUNTAIN. The two strips
// are the page's own, so they stay exactly where they were, and the thumb that
// just pressed Next is still resting on it when the question arrives. It covers
// the whole screen, as the question does: drawn in the ordinary app column it
// showed the menu for a moment and then took it away again.
//
// No numbers ("3 of 12"), no letters, no verdict: nothing here could be read
// as a result (CLAUDE.md: never hardcode student statistics). The strips'
// blocks are plain, because nothing in a loading screen should look pressable.
// Static rather than pulsing, so reduced motion has nothing to switch off. A
// server component: a loading boundary paints before any client JavaScript has
// hydrated.

const CHOICES = 4;

export function QuestionLoading({
  label,
  paper = "page",
  className = "",
}: {
  label: string;
  // A book's page has the book's colors and no ridge line.
  paper?: "page" | "book";
  // "finish-wait" when this is laid over a page that is still on screen (the
  // question bank's Start): it fades in after a short pause, so a quick start
  // never flashes it. A loading.tsx leaves it out - there the old page is
  // already gone, and a pause would be empty screen.
  className?: string;
}) {
  return (
    <div data-paper={paper} className={"fixed inset-0 z-50 flex flex-col bg-canvas " + className}>
      {/* No aria-busy around it: some screen readers hold back what a busy box
          says until it is no longer busy, and this box is taken away before
          that. A student would tap Start and hear nothing. */}
      <p role="status" className="sr-only">
        {label}
      </p>

      <QuestionBar
        start={<span className="ml-2 h-3 w-28 rounded-chip bg-surface" />}
        clock={null}
        end={<span className="mr-2 h-3 w-14 rounded-chip bg-surface" />}
      >
        {/* As high as the ridge line, which would have to know the place. */}
        {paper === "page" && (
          <div className="h-14 [@media(max-height:46rem)]:h-9 [@media(max-height:34rem)]:hidden" />
        )}
      </QuestionBar>

      <div aria-hidden="true" className="min-h-0 flex-1 overflow-hidden px-5 pt-4 sm:px-6">
        <div className="mx-auto w-full max-w-[45rem]">
          <span className="block h-8 w-8 rounded-chip bg-lift" />
          <div className="mt-6 flex flex-col gap-3">
            <span className="h-4 w-full rounded-chip bg-surface" />
            <span className="h-4 w-full rounded-chip bg-surface" />
            <span className="h-4 w-3/4 rounded-chip bg-surface" />
          </div>
          <div className="mt-7 flex flex-col gap-2.5">
            {Array.from({ length: CHOICES }, (_, i) => (
              <span key={i} className="h-[3.875rem] rounded-choice bg-surface" />
            ))}
          </div>
        </div>
      </div>

      <BottomBar>
        <span className="h-12 w-32 rounded-choice bg-surface" />
        <span className="h-12 w-28 rounded-choice bg-surface" />
      </BottomBar>
    </div>
  );
}

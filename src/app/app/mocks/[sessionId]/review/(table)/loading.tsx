// SCORE DETAILS, BEFORE ITS DATA HAS ARRIVED.
//
// WHY THIS LIVES IN A (table) ROUTE GROUP, and must stay there. It first sat
// at review/loading.tsx - one level ABOVE review/[n] - and Next wraps every
// child segment in its parent's loading boundary. So each Previous/Next tap
// between two questions whose target had not been prefetched yet (fast taps
// on slow data, and every tap under `next dev`) flashed THIS table skeleton,
// with no Previous/Next bar, before the question skeleton replaced it. An
// independent reviewer caught it from layout-router.js. Inside (table) it
// wraps the table page alone; the URL is unchanged, because a route group
// does not appear in the path. Do not move it back up a level.
//
// A Suspense boundary that mounts with this segment, so going from a mock's
// results to its Score details - or from one reviewed question back to the
// table - paints THIS the moment the tap lands, instead of leaving the old
// screen frozen for the half-second getMockReview takes on mobile data. The
// owner's complaint was exactly that frozen half-second: "it's not smooth
// enough when you're tapping the buttons".
//
// A SKELETON OF THE PAGE, NOT THE FULL-SCREEN MOUNTAIN every other loading.tsx
// shows. This screen is reached from a screen about the same attempt, and the
// student is mid-task - reviewing mistakes. The branded mountain says "the app
// is starting"; a grey outline of the page they asked for says "your page is
// coming", and when it arrives nothing jumps: every block here has the
// position and size of the thing it stands for in page.tsx beside it (the back
// link, the title, the strip of numbers, the skills, the Questions heading and
// filter row, and a module table).
//
// No numbers, no letters, no fake rows of answers - CLAUDE.md forbids
// hardcoding student statistics, and a placeholder "0 / 49" is one. Static,
// not pulsing: no animation here means nothing for prefers-reduced-motion to
// switch off, and nothing for a cheap phone to repaint every frame while it
// is also busy receiving the real page. Square table corners (CLAUDE.md sets 0
// on tables), 2px on everything shaped like a control. A server component with
// no client JavaScript, because a loading boundary has to paint before any
// has hydrated.

import { getT } from "@/lib/i18n/server";

const ROWS = 8;

export default async function MockReviewLoading() {
  const t = await getT();
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-6 sm:py-10" aria-busy="true">
      <p role="status" className="sr-only">
        {t("Loading score details")}
      </p>

      {/* "← Back to results": a 44px row, a short line of text in it. */}
      <div className="flex min-h-11 items-center" aria-hidden="true">
        <span className="h-3 w-32 rounded-chip bg-surface" />
      </div>

      <div aria-hidden="true">
        {/* "Score details", then the mock's name and its date. */}
        <span className="mt-2 block h-7 w-48 rounded-chip bg-surface sm:h-8" />
        <span className="mt-2 block h-4 w-56 rounded-chip bg-surface" />

        {/* The strip with the three numbers, and the three skills. */}
        <div className="mt-6 h-20 rounded-card bg-surface" />
        <span className="mt-8 block h-6 w-52 rounded-chip bg-surface" />
        <div className="mt-10 h-[12.75rem] rounded-card bg-surface" />

        {/* "Questions" and the All / Incorrect / Omitted row. */}
        <span className="mt-8 block h-6 w-28 rounded-chip bg-surface" />
        <div className="mt-3 flex gap-2">
          <span className="h-11 w-16 rounded-control border border-divider" />
          <span className="h-11 w-24 rounded-control border border-divider" />
          <span className="h-11 w-24 rounded-control border border-divider" />
        </div>

        {/* One module's table: its header line, then rows as tall as the real
            ones (a 44px Review button plus the cell's padding). */}
        <span className="mt-6 block h-4 w-56 rounded-chip bg-surface" />
        <div className="mt-2 border border-divider">
          <div className="h-8 border-b border-divider bg-surface" />
          {Array.from({ length: ROWS }, (_, i) => (
            <div
              key={i}
              className="flex h-[3.25rem] items-center gap-3 border-b border-divider px-2 last:border-b-0 sm:px-3"
            >
              <span className="h-3 w-6 rounded-chip bg-surface" />
              <span className="h-3 flex-1 rounded-chip bg-surface" />
              <span className="h-3 flex-1 rounded-chip bg-surface" />
              <span className="h-3 w-14 shrink-0 rounded-chip bg-surface" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

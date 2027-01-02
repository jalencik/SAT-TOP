// WHAT A PAGE LOOKS LIKE WHILE ITS DATA IS STILL ON ITS WAY.
//
// Next.js renders this in place of a route segment while its server data is
// still loading (the App Router's loading.tsx convention), so it must paint
// instantly with pure CSS, before any client JavaScript has hydrated.
//
// A SKELETON OF A PAGE, NOT A LOADING SCREEN (Jan 2 2027). It used to be the
// SAT TOP name, the rising mountain in a navy box and the word "Loading" in the
// middle of the screen. The owner: "I am tired of loading screen... every
// action after clicking buttons should be elegant, do not make me wait". A
// branded screen between every two pages reads as waiting by design; an
// outline of the page reads as the page already arriving. So this is now the
// shape most screens here share - a title, a line under it, a row of cards and
// a list - in the page's own column and spacing (max-w-5xl px-5 py-6), so the
// real content lands in the same places.
//
// The name stays LoadingMountain on purpose: 26 loading.tsx files and the tests
// import it by that name. The label is still said out loud (role="status"),
// only no longer drawn. Static, not pulsing: nothing to switch off for reduced
// motion, and nothing that looks like it is working hard. The 120ms fade is
// .animate-loader-appear in globals.css, off for reduced motion.
export function LoadingMountain({ label = "Loading" }: { label?: string }) {
  return (
    <div className="animate-loader-appear w-full flex-1 bg-canvas">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" className="mx-auto w-full max-w-5xl px-5 py-6 sm:py-8">
        <div className="h-8 w-48 max-w-[60%] rounded-chip bg-surface" />
        <div className="mt-3 h-4 w-80 max-w-[85%] rounded-chip bg-surface" />
        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className="h-36 rounded-card bg-surface" />
          <div className="h-36 rounded-card bg-surface" />
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <div className="h-16 rounded-card bg-surface" />
          <div className="h-16 rounded-card bg-surface" />
          <div className="h-16 rounded-card bg-surface" />
        </div>
      </div>
    </div>
  );
}

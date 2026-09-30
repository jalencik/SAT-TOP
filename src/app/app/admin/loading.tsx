// EVERY ADMIN SCREEN, BEFORE ITS DATA HAS ARRIVED.
//
// Twelve of the thirteen admin pages had no loading boundary, and most of them
// are heavy reads - every account, every sign-up, every bug report, the whole
// content bank. So tapping from the Admin hub to Accounts, or from one admin
// tool to the next, left the previous screen frozen on the owner's phone until
// the new one had been read in full: the "it's not smooth enough when you're
// tapping the buttons" he described.
//
// ONE FILE COVERS ALL OF THEM. A loading.tsx beside a layout wraps each of
// that layout's child segments in its own Suspense boundary, keyed by the
// child - so this one fires for /app/admin itself AND for every step between
// /app/admin/accounts, /content, /signups and the rest, because each of those
// is a different child of this layout. (admin/messages/[id] keeps its own,
// nearer boundary.) The admin layout's role check still runs first: a layout
// renders around its loading boundary, so a student is turned away with a 404
// before this is ever drawn.
//
// A SKELETON, NOT THE MOUNTAIN. Staff move between these tools all day; a
// full-screen splash on every tap would be louder than the wait. The outline
// matches the frame every admin page shares - max-w-3xl, px-4 py-8, a heading
// and a line under it - and a stack of cards in the hub's card shape, which is
// close enough to the lists the other tools draw that nothing jumps far.
//
// No numbers: an admin page's numbers are counts of real students, and a
// placeholder one is a hardcoded statistic (CLAUDE.md). Static rather than
// pulsing, so reduced motion has nothing to switch off. A server component,
// because a loading boundary paints before any client JavaScript has hydrated.

const CARDS = 4;

export default function AdminLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8" aria-busy="true">
      <p role="status" className="sr-only">
        Loading admin
      </p>
      <div aria-hidden="true">
        <span className="block h-8 w-40 rounded-[2px] bg-surface" />
        <span className="mt-2 block h-4 w-72 max-w-full rounded-[2px] bg-surface" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {Array.from({ length: CARDS }, (_, i) => (
            <div key={i} className="rounded-[2px] border border-divider bg-surface p-5">
              <span className="block h-3 w-24 rounded-[2px] bg-divider" />
              <span className="mt-3 block h-6 w-16 rounded-[2px] bg-divider" />
              <span className="mt-2 block h-3 w-32 rounded-[2px] bg-divider" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

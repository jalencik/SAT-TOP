// THE MOUNTAIN THAT FILLS UP (the owner's pick, Dec 26: "Rise").
//
// A jagged ridge with a flag on its summit. It is drawn twice: a dim copy that
// shows the shape from the first frame, and a full copy on top that colour
// rises into from the foot to the flag, holds for a moment, fades and starts
// again (.animate-mountain-fill in globals.css). Pure CSS, so it plays before
// any script has loaded - this is what loading.tsx paints on a slow phone.
// The same drawing stands big on the screen while a finished test is scored.
//
// Drawn for this site, in a 108 x 84 box. The bar it sits on is dark in both
// themes, so the colours are the same in both.

const RIDGE = "M3 66 29 30 37 41 54 12 71 39 78 31 97 66 77 43 70 52 54 25 38 54 29 42Z";
const POLE = "M53.1 13V-4h1.8V13Z";
const FLAG = "M54.9 -4C58 -6.2 61 -1.6 66 -3.6V3C61 5 58 .4 54.9 2.6Z";

function Shape({ ridge, flag }: { ridge: string; flag: string }) {
  return (
    <>
      <path d={RIDGE} className={ridge} />
      <path d={POLE} className={ridge} />
      <path d={FLAG} className={flag} />
    </>
  );
}

export function RisingMountain({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="-4 -12 108 84" aria-hidden="true" className={className}>
      <Shape ridge="fill-divider" flag="fill-divider" />
      <g className="animate-mountain-fill">
        <Shape ridge="fill-sky" flag="fill-sun" />
      </g>
    </svg>
  );
}

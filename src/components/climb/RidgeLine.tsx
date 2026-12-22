// HOW FAR THROUGH THE SET, DRAWN AS THE LINE OF A RIDGE.
//
// White is behind the student, the ring is the question they are on, the flag
// is the end. It stands under the time on every question screen and knows only
// a place and a total: which questions are answered is the navigator's news.
//
// Everything is in percent of the box, so one shape fits every width and both
// heights. The line keeps its thickness (non-scaling-stroke). The ring and the
// flag are boxes of their own, because a stretched picture stretches a circle.

// A steady climb with a little up and down on it.
const BUMPS = [0, 5, 1, 7, 2, 6, 0, 8, 3];
const BOX = { width: 375, height: 56 };

type Point = [x: number, y: number];

function ridge(steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => [
    12 + (i / steps) * 340,
    44 - (i / steps) * 27.5 - BUMPS[i % BUMPS.length],
  ]);
}

// A wide screen gets three times the steps, or the same line would look pulled
// flat across it.
const PHONE = ridge(27);
const WIDE = ridge(81);

export function RidgeLine({
  done,
  total,
  narrow = false,
}: {
  done: number;
  total: number;
  // For a box that stays narrow on a wide screen: always the phone's line.
  narrow?: boolean;
}) {
  if (total < 1) return null;
  const share = Math.min(1, Math.max(0, done / total));
  return (
    // The question needs the height more than the picture does: lower on a
    // short phone, gone when a keyboard or a phone on its side leaves a slit.
    <div
      aria-hidden="true"
      className="h-14 [@media(max-height:46rem)]:h-9 [@media(max-height:34rem)]:hidden"
    >
      <Line points={PHONE} share={share} className={narrow ? "" : "md:hidden"} />
      {!narrow && <Line points={WIDE} share={share} className="hidden md:block" />}
    </div>
  );
}

function Line({ points, share, className }: { points: Point[]; share: number; className: string }) {
  const at = share * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(at));
  const between = (axis: 0 | 1) => points[i][axis] + (points[i + 1][axis] - points[i][axis]) * (at - i);
  const left = (x: number) => `${(x / BOX.width) * 100}%`;
  const top = (y: number) => `${(y / BOX.height) * 100}%`;
  const here = left(between(0));
  const [endX, endY] = points[points.length - 1];
  const line = points.map((point) => point.join(",")).join(" ");

  return (
    <div className={`relative h-full ${className}`}>
      <Stroke line={line} className="stroke-input-border opacity-70" width={3} />
      <Stroke
        line={line}
        className="stroke-text motion-safe:transition-[clip-path] motion-safe:duration-300"
        width={3.5}
        clip={`inset(-50% calc(100% - ${here}) -50% 0)`}
      />
      <span
        className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-text bg-canvas motion-safe:transition-[left,top] motion-safe:duration-300"
        style={{ left: here, top: top(between(1)) }}
      />
      <svg
        viewBox="0 0 17 17"
        className="absolute h-[17px] w-[17px] -translate-x-px -translate-y-full"
        style={{ left: left(endX), top: top(endY) }}
      >
        <path d="M2 1 17 6 2 11Z" className="fill-sun" />
        <path d="M0 0h2v17H0Z" className="fill-text" />
      </svg>
    </div>
  );
}

function Stroke({ line, className, width, clip }: { line: string; className: string; width: number; clip?: string }) {
  return (
    <svg
      viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      preserveAspectRatio="none"
      fill="none"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`absolute inset-0 h-full w-full overflow-visible ${className}`}
      style={clip ? { clipPath: clip } : undefined}
    >
      <polyline points={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

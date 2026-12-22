// TWO AVERAGES ON ONE WAY UP: the average test taker's, and our students'.
//
// The line runs over the whole range of the SAT, 400 to 1600. Starting it at
// zero would make both look closer to the top, and the gap between them
// smaller, than they are. Solid behind our students, dotted ahead of them, like
// the path on the mountain.
const FROM = 400;
const TO = 1600;

const shareOf = (score: number) => (Math.min(TO, Math.max(FROM, score)) - FROM) / (TO - FROM);

// Percent of the box, x to the right and y down: a steady climb with a little
// up and down on it.
const BUMPS = [0, 6, 1, 8, 3, 7, 0, 9, 4];
const STEPS = 27;
const RIDGE = Array.from({ length: STEPS + 1 }, (_, i): [number, number] => [
  (i / STEPS) * 100,
  88 - (i / STEPS) * 50 - BUMPS[i % BUMPS.length],
]);
const LINE = RIDGE.map((point) => point.map((n) => n.toFixed(2)).join(",")).join(" ");

function heightAt(share: number): number {
  const at = share * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(at));
  return RIDGE[i][1] + (RIDGE[i + 1][1] - RIDGE[i][1]) * (at - i);
}

export function ScoreRidge({
  ours,
  oursLabel,
  others,
  othersLabel,
}: {
  ours: number;
  oursLabel: string;
  others: number;
  othersLabel: string;
}) {
  const we = { x: shareOf(ours) * 100, y: heightAt(shareOf(ours)) };
  const they = { x: shareOf(others) * 100, y: heightAt(shareOf(others)) };

  return (
    <div className="relative h-52 sm:h-60">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        <polyline points={LINE} vectorEffect="non-scaling-stroke" className="stroke-input-border" strokeWidth={3.5} strokeDasharray="0 9" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute inset-0 h-full w-full overflow-visible"
        style={{ clipPath: `inset(-5% ${100 - we.x}% -5% -5%)` }}
      >
        <polyline points={LINE} vectorEffect="non-scaling-stroke" className="stroke-text" strokeWidth={4} />
      </svg>

      {/* Our words end at our flag and theirs begin at their ring, on the two
          sides of the line that are always empty: no pair of scores can push
          them into each other or off the box. */}
      <svg
        aria-hidden="true"
        viewBox="0 0 34 40"
        className="absolute h-10 w-[2.125rem] -translate-x-0.5 -translate-y-full"
        style={{ left: `${we.x}%`, top: `${we.y}%` }}
      >
        <path d="M3 1 31 10 3 19Z" className="fill-sun" />
        <path d="M0 0h3.5v40H0Z" className="fill-text" />
      </svg>
      <p
        className="absolute pr-4 pb-2 text-right"
        style={{ right: `${100 - we.x}%`, bottom: `${100 - we.y}%` }}
      >
        <span className="block font-heading text-4xl leading-tight font-semibold text-text sm:text-5xl">{ours}</span>
        <span className="block text-base text-text-2">{oursLabel}</span>
      </p>

      <span
        aria-hidden="true"
        className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-text bg-canvas"
        style={{ left: `${they.x}%`, top: `${they.y}%` }}
      />
      <p className="absolute -ml-2 pt-4" style={{ left: `${they.x}%`, top: `${they.y}%` }}>
        <span className="block font-heading text-2xl leading-tight font-semibold text-text-2">{others}</span>
        <span className="block text-base text-text-2">{othersLabel}</span>
      </p>
    </div>
  );
}

import { scoreScale } from "@/components/climb/score-scale";
import type { T } from "@/lib/i18n/translate";

// ARE THE SCORES GOING UP. One point for each finished mock, the newest on the
// right with the ring that means "you are here" on every line of this site, and
// the student's own target as the flag to climb to.
//
// The points stand at equal steps, not by date: two mocks in one week and none
// for a month would otherwise put most of the line in one corner.
//
// Everything is in percent of the box, like RidgeLine, so it fits every width.

export type ScorePoint = { title: string; score: number; when: string };

export function ScoreLine({ points, target, t }: { points: ScorePoint[]; target: number | null; t: T }) {
  const lines = scoreScale(points.map((p) => p.score), target);
  const from = lines[0];
  const to = lines[lines.length - 1];
  const top = (score: number) => ((to - score) / (to - from)) * 100;
  // The first and the last point keep a little distance from the edges, so that
  // the number over them has somewhere to stand.
  const left = (i: number) => 7 + (i / (points.length - 1)) * 86;
  const last = points.length - 1;

  return (
    <div>
      <div
        role="img"
        aria-label={
          target === null
            ? t("Your estimated scores, oldest first: {scores}.", { scores: points.map((p) => p.score).join(", ") })
            : t("Your estimated scores, oldest first: {scores}. Your target is {target}.", {
                scores: points.map((p) => p.score).join(", "),
                target,
              })
        }
        className={`relative mt-6 ml-11 h-44 ${target === null ? "" : "mr-13"}`}
      >
        {lines.map((score) => (
          <div key={score} className="absolute inset-x-0 border-t border-divider" style={{ top: `${top(score)}%` }}>
            <span className="absolute -left-11 w-9 -translate-y-1/2 text-right text-note text-text-3 tabular-nums">
              {score}
            </span>
          </div>
        ))}

        {target !== null && (
          <div className="absolute inset-x-0 border-t border-dashed border-text-2" style={{ top: `${top(target)}%` }}>
            <svg viewBox="0 0 17 17" className="absolute -right-4 bottom-0 h-[17px] w-[17px]">
              <path d="M2 1 17 6 2 11Z" className="fill-sun" />
              <path d="M0 0h2v17H0Z" className="fill-text" />
            </svg>
            <span className="absolute -right-13 w-12 pt-1 text-right text-note leading-tight text-text-2">
              {t("Target {score}", { score: target })}
            </span>
          </div>
        )}

        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="absolute inset-0 h-full w-full overflow-visible stroke-text"
        >
          <polyline points={points.map((p, i) => `${left(i)},${top(p.score)}`).join(" ")} vectorEffect="non-scaling-stroke" />
        </svg>

        {points.map((point, i) => {
          // The number stands on the outside of the bend, never on the line.
          const neighbor = points[i === 0 ? 1 : i - 1].score;
          const above = point.score >= neighbor;
          return (
            <div key={i} className="group absolute" style={{ left: `${left(i)}%`, top: `${top(point.score)}%` }}>
              <span
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface ${
                  i === last ? "h-4 w-4 border-4 border-text bg-surface" : "h-2 w-2 bg-text"
                }`}
              />
              {(i === 0 || i === last) && (
                // Its own ground, so that a line behind it doesn't run through
                // the number.
                <span
                  className={`absolute -translate-x-1/2 bg-surface px-1 leading-tight font-semibold text-text ${i === last ? "text-lg" : "text-sm"} ${
                    above ? "bottom-3" : "top-3"
                  }`}
                >
                  {point.score}
                </span>
              )}
              {/* With a mouse, any point says which mock it was. On a phone the
                  cards further down say the same. */}
              <span className="absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2" />
              <span
                className={`pointer-events-none absolute z-10 hidden rounded-control border border-divider bg-lift px-3 py-2 text-sm whitespace-nowrap text-text shadow-lg group-hover:block ${
                  above ? "bottom-5" : "top-5"
                } ${left(i) > 60 ? "right-0" : left(i) < 40 ? "left-0" : "-translate-x-1/2"}`}
              >
                <span className="font-semibold">{point.score}</span> {t("in {mock}", { mock: point.title })}
                <span className="block text-text-2">{point.when}</span>
              </span>
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className={`mt-3 ml-11 flex justify-between gap-3 text-note text-text-3 ${target === null ? "" : "mr-13"}`}>
        <span>{points[0].when}</span>
        <span className="text-right">{points[last].when}</span>
      </div>
    </div>
  );
}

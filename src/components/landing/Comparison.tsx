import { VERIFIED_STATS } from "@/lib/landing-data";

const SAT_MAX_SCORE = 1600;

export function Comparison() {
  const satTopWidth = (VERIFIED_STATS.averageScore / SAT_MAX_SCORE) * 100;
  const nationalWidth = (VERIFIED_STATS.nationalAverage / SAT_MAX_SCORE) * 100;

  return (
    <section className="bg-canvas px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <p className="font-heading text-sm font-semibold uppercase tracking-wide text-text-3">
          Comparison
        </p>
        <h2 className="mt-4 max-w-2xl font-heading text-3xl font-semibold leading-tight text-text sm:text-4xl">
          {VERIFIED_STATS.percentAboveNational}% above the national average.
        </h2>

        <div className="mt-12 max-w-2xl space-y-8">
          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-base font-medium text-text">
                SAT TOP students ({VERIFIED_STATS.studentCount})
              </span>
              <span className="font-heading text-2xl font-semibold text-text">
                {VERIFIED_STATS.averageScore}
              </span>
            </div>
            <div className="mt-2 h-4 w-full bg-surface">
              <div
                className="h-4 bg-yellow"
                style={{ width: `${satTopWidth}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-base font-medium text-text">
                National average
              </span>
              <span className="font-heading text-2xl font-semibold text-text">
                {VERIFIED_STATS.nationalAverage}
              </span>
            </div>
            <div className="mt-2 h-4 w-full bg-surface">
              <div
                className="h-4 bg-text-3"
                style={{ width: `${nationalWidth}%` }}
              />
            </div>
          </div>
        </div>

        <p className="mt-6 text-sm text-text-3">
          Source: {VERIFIED_STATS.nationalAverageSource}. Bars scaled against
          the 1600-point SAT maximum.
        </p>
      </div>
    </section>
  );
}

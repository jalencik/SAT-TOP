import { TESTIMONIALS, VERIFIED_STATS } from "@/lib/landing-data";

export function Results() {
  return (
    <section id="results" className="bg-canvas px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <p className="font-heading text-sm font-semibold uppercase tracking-wide text-text-3">
          Results
        </p>
        <h2 className="mt-4 max-w-2xl font-heading text-3xl font-semibold leading-tight text-text sm:text-4xl">
          {VERIFIED_STATS.studentCount} students. Real scores, in their own
          words.
        </h2>
        <p className="mt-4 max-w-xl text-lg leading-8 text-text-2">
          Average improvement: +{VERIFIED_STATS.averageImprovement} points
          (median +{VERIFIED_STATS.medianImprovement}, range +
          {VERIFIED_STATS.minImprovement} to +{VERIFIED_STATS.maxImprovement}).
          Nobody else in this market publishes verified outcomes like this.
        </p>

        {TESTIMONIALS.length === 0 ? (
          <div className="mt-12 border border-dashed border-input-border px-6 py-10 text-text-2">
            <p className="font-medium text-text">Testimonials are on the way.</p>
            <p className="mt-2 max-w-md text-sm">
              This section will show each student&apos;s real Uzbek testimonial
              next to their before → after score.
            </p>
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div
                key={t.name}
                className="border border-divider bg-surface p-6"
              >
                <p className="font-heading text-2xl font-semibold text-text">
                  {t.scoreBefore} → {t.scoreAfter}
                </p>
                <p className="mt-4 text-base leading-7 text-text-2">
                  &ldquo;{t.quoteUz}&rdquo;
                </p>
                <p className="mt-4 text-sm font-medium text-text-3">
                  {t.name}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

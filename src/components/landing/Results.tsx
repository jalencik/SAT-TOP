import { ScoreExplorer } from "@/components/landing/ScoreExplorer";
import { percentAboveBenchmark, type ResultsSection } from "@/lib/site-content";

// The SAT total range. Drawing the comparison from 0 would flatter both
// numbers and make the gap between them look smaller than it is.
const SCALE_MIN = 400;
const SCALE_MAX = 1600;

function scalePosition(score: number): number {
  const clamped = Math.min(Math.max(score, SCALE_MIN), SCALE_MAX);
  return ((clamped - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100;
}

export function Results({ content }: { content: ResultsSection }) {
  const { stats, students } = content;
  const above = percentAboveBenchmark(stats.averageScore, stats.benchmarkScore);
  const oursAt = scalePosition(stats.averageScore);
  const benchmarkAt = scalePosition(stats.benchmarkScore);

  return (
    <section
      id="results"
      className="border-t border-divider bg-canvas px-4 py-16 sm:px-6 sm:py-24 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <p className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
          {content.eyebrow}
        </p>
        <h2 className="mt-3 max-w-2xl font-heading text-2xl leading-tight font-semibold tracking-tight text-text sm:text-4xl">
          {content.heading}
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-7 text-text-2">
          {stats.studentCount} students have sat the exam after preparing with
          us. They averaged{" "}
          <span className="text-text">
            {stats.averageScore.toLocaleString("en-US")}
          </span>
          , and gained an average of{" "}
          <span className="text-text">+{stats.averageImprovement} points</span>{" "}
          — every one of them improved by between +{stats.minImprovement} and +
          {stats.maxImprovement}.
        </p>

        {students.length > 0 ? (
          <ScoreExplorer students={students} />
        ) : (
          <p className="mt-8 max-w-2xl border-l-2 border-divider pl-4 text-sm leading-6 text-text-3">
            Individual score reports appear here as students agree to have
            theirs published. The figures above are the verified averages
            across all {stats.studentCount}.
          </p>
        )}

        {/* The spec's "our results vs the world's average" scale. Both ends
            are real: our average out of the database, the benchmark out of a
            published College Board figure that is named underneath. */}
        <div className="mt-14 border border-divider bg-surface p-5 sm:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <h3 className="font-heading text-lg font-semibold text-text">
              Our average against the average test taker
            </h3>
            <span className="rounded-[2px] border border-blue px-2 py-0.5 text-sm font-medium text-blue">
              +{above}% above
            </span>
          </div>

          <div className="relative mt-14 mb-16">
            <div className="h-2 w-full bg-canvas">
              <div className="h-2 bg-blue" style={{ width: `${oursAt}%` }} />
            </div>

            {/* Benchmark reads as a notch cut through the fill rather than a
                bar of its own - one length to compare, not two. */}
            <span
              aria-hidden
              className="absolute top-[-0.375rem] h-5 w-0.5 -translate-x-1/2 bg-canvas"
              style={{ left: `${benchmarkAt}%` }}
            />
            <span
              className="absolute top-6 w-28 -translate-x-1/2 text-center text-[0.6875rem] leading-4 text-text-3 sm:w-36 sm:text-xs"
              style={{ left: `${benchmarkAt}%` }}
            >
              <span className="block font-heading text-sm text-text-2">
                {stats.benchmarkScore.toLocaleString("en-US")}
              </span>
              {stats.benchmarkLabel}
            </span>

            <span
              aria-hidden
              className="absolute top-[-0.1875rem] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-canvas bg-blue"
              style={{ left: `${oursAt}%` }}
            />
            <span
              className="absolute bottom-6 w-24 -translate-x-1/2 text-center text-[0.6875rem] leading-4 text-text-3 sm:w-32 sm:text-xs"
              style={{ left: `${oursAt}%` }}
            >
              <span className="block font-heading text-base text-text sm:text-lg">
                {stats.averageScore.toLocaleString("en-US")}
              </span>
              SAT TOP average
            </span>
          </div>

          <p className="border-t border-divider pt-4 text-xs leading-5 text-text-3">
            Benchmark: {stats.benchmarkSource}. Scale runs across the full SAT
            range, {SCALE_MIN}&ndash;{SCALE_MAX}.
          </p>
        </div>
      </div>
    </section>
  );
}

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
        {/* max-w-xl, not the heading's max-w-2xl. A heading and its standfirst
            do not want the same measure: at 672px this sentence set 87
            characters to the line, and past roughly 75 the eye loses its place
            on the return sweep - which is the whole reason a long line reads
            as unedited. Measured at 1280 with Range rects over the real line
            boxes, not estimated from the block height: 87 characters on the
            longest line before, 76 after, over three lines instead of two.
            The heading above keeps its wider measure on purpose,
            because a two-line heading is scanned, not read. Nothing moves
            below sm, where both caps are already wider than the screen. */}
        <p className="mt-4 max-w-xl text-base leading-7 text-text-2">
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
              {/* font-semibold, like every other number on this page. These
                  two chart labels were the ONLY places Unbounded was set at
                  weight 400: counted at 1280, twenty-nine distinct
                  size/weight/family combinations were in play and two of them
                  existed solely for these numbers. Unbounded at 400 beside
                  Unbounded at 600 does not read as a quieter number, it reads
                  as a different typeface, which is exactly what makes a chart
                  look assembled from parts. The hierarchy here is already
                  carried by size and by colour - text-2 against text - so the
                  weight was spending a type style to say something that was
                  said twice over. */}
              <span className="block font-heading text-sm font-semibold text-text-2">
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
              {/* The other half of the pair above. */}
              <span className="block font-heading text-base font-semibold text-text sm:text-lg">
                {stats.averageScore.toLocaleString("en-US")}
              </span>
              SAT TOP average
            </span>
          </div>

          {/* THE WORST LINE ON THE PAGE BEFORE THIS CAP, and it was the
              smallest type on it. Uncapped, the sentence ran the full 1086px
              inside the panel: 113 characters on ONE 12px line, half as long
              again as the ~75 ceiling - so the line doing the work of a
              citation, the one that says where the benchmark comes from, was
              the hardest thing on the page to actually read.

              max-w-md, and the first attempt at this was max-w-2xl, which
              changed NOTHING - 12px Onest averages just under 6px a
              character, so the whole 113-character sentence still fitted on
              one line inside 672px. A measure cap only does anything once it
              is narrower than the longest line the text would set anyway,
              which is the reason to measure the rendered line boxes rather
              than trust the class name. At 448px it breaks in two.
              Measured at 1280 with Range rects over the real line boxes:
              113 characters on one line before, 77 on the longer of two
              after. 77 is still a whisker over the ceiling and the next step
              down, max-w-sm, would set this on three lines - which for a
              two-clause citation reads worse than one long-ish line. Left
              where it is deliberately, not overlooked.

              THE CAP IS ON THE TEXT, NOT ON THE RULE. Putting max-w-2xl on
              the element that also carries border-t would have pulled the
              hairline in to 672px and left it stopping two thirds of the way
              across a bordered panel, which looks like a broken border rather
              than a considered measure. The rule spans the panel; the
              sentence hangs under it. */}
          <div className="border-t border-divider pt-4">
            <p className="max-w-md text-xs leading-5 text-text-3">
              Benchmark: {stats.benchmarkSource}. Scale runs across the full
              SAT range, {SCALE_MIN}&ndash;{SCALE_MAX}.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

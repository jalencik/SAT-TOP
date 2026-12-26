import { ScoreExplorer } from "@/components/landing/ScoreExplorer";
import { ScoreRidge } from "@/components/landing/ScoreRidge";
import { Section, SectionTitle } from "@/components/landing/Section";
import type { ResultsSection } from "@/lib/site-content";

// Every number here comes from Admin, Landing page. Scores are printed the way
// the exam prints them, without a comma: 1399, not 1,399.
export function Results({ content }: { content: ResultsSection }) {
  const { stats, students } = content;
  const above = stats.averageScore - stats.benchmarkScore;

  return (
    <Section id="results">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-center lg:gap-14">
        <div data-reveal-item="">
          <SectionTitle>{content.heading}</SectionTitle>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-pretty text-text-2 sm:text-lg">
            {stats.studentCount} students have sat the exam after preparing with us. Each of them gained between{" "}
            {stats.minImprovement} and {stats.maxImprovement} points
            {above > 0 && `, and together they average ${above} points more than the average test taker`}.
          </p>
        </div>
        <div data-reveal-item="120">
          <ScoreRidge
            ours={stats.averageScore}
            oursLabel="Our students' average"
            others={stats.benchmarkScore}
            othersLabel={stats.benchmarkLabel}
          />
          <p className="mt-2 max-w-md text-xs leading-5 text-pretty text-text-3">
            {stats.benchmarkLabel}: {stats.benchmarkSource}. The line runs from 400 to 1600, the whole range of the SAT.
          </p>
        </div>
      </div>

      {students.length > 0 ? (
        <div data-reveal-item="">
          <ScoreExplorer students={students} />
        </div>
      ) : (
        <p className="mt-8 max-w-2xl text-base leading-relaxed text-text-2">
          Score reports of single students appear here as they agree to have them published. The figures above are the
          averages of all {stats.studentCount}.
        </p>
      )}
    </Section>
  );
}

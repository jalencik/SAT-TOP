import type { FinishedModule } from "@/lib/mock-session";
import { estimateScore, type SectionScoreEstimate } from "@/lib/score-estimate";

// Raw score stays the primary, unambiguous number - a count of what actually
// happened, nothing invented on top of it. Above it, an ESTIMATED scaled
// score: see src/lib/score-estimate.ts for exactly what that estimate is
// built on (an official College Board raw-score-range table, applied by
// percent and narrowed using this app's real Module 2 routing data) and
// where it is only an approximation. It is always labeled as an estimate and
// always shown as a range - never a bare number presented as authoritative.

const SECTION_LABEL: Record<"rw" | "math", string> = { rw: "Reading and Writing", math: "Math" };

function sumBy(modules: FinishedModule[], section: "rw" | "math") {
  const rows = modules.filter((m) => m.section === section);
  return {
    correct: rows.reduce((sum, m) => sum + m.rawScore, 0),
    total: rows.reduce((sum, m) => sum + m.questionCount, 0),
    rows,
  };
}

export function ExamResults({ finished }: { finished: FinishedModule[] }) {
  const rw = sumBy(finished, "rw");
  const math = sumBy(finished, "math");
  const totalCorrect = rw.correct + math.correct;
  const totalCount = rw.total + math.total;
  const estimate = estimateScore(finished);

  return (
    <div className="w-full max-w-md">
      {/* Same reveal language as SessionSummary (practice's equivalent
          end-of-run screen): the exam itself is over by the time this
          renders - no timer, nothing left to answer - so the "calm exam
          surface" rule that keeps ExamScreen.tsx motion-free does not apply
          here. animate-pop for the headline number (the one moment on this
          screen that is a reward), animate-rise staggered underneath for
          everything that is just detail. */}
      {estimate && (
        <div className="animate-pop rounded-[2px] border border-divider bg-surface p-5 text-center">
          <p className="text-xs text-text-3 uppercase tracking-wide">Estimated SAT score - not official</p>
          <p className="font-heading text-3xl text-text">
            ~{estimate.totalLow}
            <span className="text-lg font-normal text-text-3">-{estimate.totalHigh}</span>
          </p>
          <p className="mt-1 text-xs text-text-3">
            A rough estimate from your raw score and which Module 2 difficulty you were routed to. College
            Board does not publish its scoring formula and this is not a College Board score.
          </p>
        </div>
      )}

      <div
        className={`animate-pop rounded-[2px] border border-divider bg-surface p-5 text-center ${estimate ? "mt-4" : ""}`}
        style={estimate ? { animationDelay: "80ms" } : undefined}
      >
        <p className="text-xs text-text-3 uppercase tracking-wide">Raw score</p>
        <p className="font-heading text-3xl text-text">
          {totalCorrect} <span className="text-lg font-normal text-text-3">/ {totalCount}</span>
        </p>
        <p className="mt-1 text-xs text-text-3">
          A count of correct answers, not an estimated SAT score - those aren&apos;t the same scale.
        </p>
      </div>

      <div className="animate-rise mt-4 grid grid-cols-2 gap-3" style={{ animationDelay: "160ms" }}>
        <SectionCard label={SECTION_LABEL.rw} correct={rw.correct} total={rw.total} estimate={estimate?.rw} />
        <SectionCard label={SECTION_LABEL.math} correct={math.correct} total={math.total} estimate={estimate?.math} />
      </div>

      <div className="animate-rise mt-4 flex flex-col gap-2" style={{ animationDelay: "240ms" }}>
        {finished
          .slice()
          .sort((a, b) => a.seq - b.seq)
          .map((m) => (
            <div
              key={m.seq}
              className="flex items-center justify-between rounded-[2px] border border-divider bg-surface px-4 py-2.5 text-sm"
            >
              <span className="text-text-2">
                {SECTION_LABEL[m.section]} · Module {m.moduleNo}
                {m.moduleNo === 2 && (
                  <span className="ml-1 text-xs text-text-3">({m.variant})</span>
                )}
              </span>
              <span className="text-text">
                {m.rawScore}/{m.questionCount}
                {m.endedBy === "timeout" && (
                  <span className="ml-2 text-xs text-orange">time ran out</span>
                )}
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}

function SectionCard({
  label,
  correct,
  total,
  estimate,
}: {
  label: string;
  correct: number;
  total: number;
  estimate?: SectionScoreEstimate;
}) {
  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4 text-center">
      <p className="text-xs text-text-3">{label}</p>
      <p className="mt-1 font-heading text-xl text-text">
        {correct}/{total}
      </p>
      {estimate && (
        <p className="mt-1 text-xs text-text-2">
          est. {estimate.low}-{estimate.high}
        </p>
      )}
    </div>
  );
}

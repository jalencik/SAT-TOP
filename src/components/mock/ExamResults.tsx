import type { FinishedModule } from "@/lib/mock-session";

// Raw scores only - deliberately no scaled/estimated SAT score. The brief for
// this phase is explicit: never convert with the 2017-2020 paper-test curves,
// they don't map to the digital scale. A believable-looking wrong number is
// worse than an honest raw count, so this shows exactly what was computed and
// nothing invented on top of it. A real scaled estimate is later work, once
// there's a defensible way to produce one.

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

  return (
    <div className="w-full max-w-md">
      <div className="rounded-[2px] border border-divider bg-surface p-5 text-center">
        <p className="text-xs text-text-3 uppercase tracking-wide">Raw score</p>
        <p className="font-heading text-3xl text-text">
          {totalCorrect} <span className="text-lg font-normal text-text-3">/ {totalCount}</span>
        </p>
        <p className="mt-1 text-xs text-text-3">
          A count of correct answers, not an estimated SAT score - those aren&apos;t the same scale.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <SectionCard label={SECTION_LABEL.rw} correct={rw.correct} total={rw.total} />
        <SectionCard label={SECTION_LABEL.math} correct={math.correct} total={math.total} />
      </div>

      <div className="mt-4 flex flex-col gap-2">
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

function SectionCard({ label, correct, total }: { label: string; correct: number; total: number }) {
  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4 text-center">
      <p className="text-xs text-text-3">{label}</p>
      <p className="mt-1 font-heading text-xl text-text">
        {correct}/{total}
      </p>
    </div>
  );
}

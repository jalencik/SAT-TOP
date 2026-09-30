import type { FinishedModule } from "@/lib/mock-session";
import { scoreTier, type ScoreEstimate, type SectionScoreEstimate, type ScoreTier } from "@/lib/score-estimate";
import { PerformanceIcon } from "@/components/app/icons";

// Raw score stays the primary, unambiguous number below the estimate - a
// count of what actually happened, nothing invented on top of it.
//
// Above it, an ESTIMATED scaled score: see src/lib/score-estimate.ts for
// exactly what that estimate is built on (an ability fitted to the specific
// items the student saw, then equated onto an official College Board
// raw-to-scale table) and where it is only an approximation. The
// full methodology used to be a permanent paragraph on this screen; the
// owner's feedback from live student testing was that nobody reads it and
// it undercuts the "be certain" read they want at a glance. It still exists
// - now behind a closed-by-default <details> disclosure - but the default
// view is a single confident number with a short "Estimated score" label,
// per SectionScoreEstimate.mid / ScoreEstimate.totalMid in score-estimate.ts.
// The low-high range is kept too, just demoted to a small supporting line
// under the headline rather than the headline itself.

// Tailwind scans source for literal class strings, so this must stay a
// lookup of full strings per tier rather than a template literal built from
// `tier.tier` at runtime - see the same pattern already in
// CourseEditor.tsx's published/draft pill.
const TIER_CLASSES: Record<ScoreTier, { badge: string; bar: string }> = {
  green: { badge: "border-green/40 text-green", bar: "bg-green" },
  yellow: { badge: "border-yellow/40 text-yellow", bar: "bg-yellow" },
  orange: { badge: "border-orange/40 text-orange", bar: "bg-orange" },
  red: { badge: "border-red/40 text-red", bar: "bg-red" },
};

// Same 4-tier thresholds as percentColor in src/lib/practice.ts (0-32 red,
// 33-64 orange, 65-85 yellow, 86-100 green), reproduced locally rather than
// imported: practice.ts pulls in the server-only Supabase client at module
// scope, and ExamResults.tsx renders inside ExamScreen.tsx, a Client
// Component - importing it here broke the build ("'server-only' cannot be
// imported from a Client Component module").
function rawPercentColorClass(percent: number): string {
  if (percent <= 32) return "text-red";
  if (percent <= 64) return "text-orange";
  if (percent <= 85) return "text-yellow";
  return "text-green";
}

const SECTION_LABEL: Record<"rw" | "math", string> = { rw: "Reading and Writing", math: "Math" };

function sumBy(modules: FinishedModule[], section: "rw" | "math") {
  const rows = modules.filter((m) => m.section === section);
  return {
    correct: rows.reduce((sum, m) => sum + m.rawScore, 0),
    total: rows.reduce((sum, m) => sum + m.questionCount, 0),
    rows,
  };
}

// A 200-800 (or, for the total, 400-1600) gauge bar - the same visual shape
// as the coverage bars on the dashboard (src/app/app/page.tsx: h-1.5 rounded
// track, coloured fill, width by percent), just filled by score position
// instead of question coverage.
function ScoreGauge({ value, min, max, tier }: { value: number; min: number; max: number; tier: ScoreTier }) {
  const percent = Math.round(((value - min) / (max - min)) * 100);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
      <div
        className={`h-full transition-[width] duration-500 ease-out ${TIER_CLASSES[tier].bar}`}
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  );
}

function TierBadge({ tier, label }: { tier: ScoreTier; label: string }) {
  return (
    <span
      className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase ${TIER_CLASSES[tier].badge}`}
    >
      {label}
    </span>
  );
}

// The estimate arrives as data rather than being computed here. It now needs
// per-item difficulty calibrated from real student responses, which is a
// database read - and this component renders in the browser, where that is
// neither possible nor appropriate. getExamState computes it on the server.
export function ExamResults({
  finished,
  estimate,
}: {
  finished: FinishedModule[];
  estimate: ScoreEstimate | null;
}) {
  const rw = sumBy(finished, "rw");
  const math = sumBy(finished, "math");
  const totalCorrect = rw.correct + math.correct;
  const totalCount = rw.total + math.total;
  const totalTier = estimate ? scoreTier(estimate.totalMid, "total") : null;

  return (
    <div className="w-full max-w-md">
      {/* Same reveal language as SessionSummary (practice's equivalent
          end-of-run screen): the exam itself is over by the time this
          renders - no timer, nothing left to answer - so the "calm exam
          surface" rule that keeps ExamScreen.tsx motion-free does not apply
          here. animate-pop for the headline number (the one moment on this
          screen that is a reward), animate-rise staggered underneath for
          everything that is just detail. */}
      {estimate && totalTier && (
        <div className="animate-pop rounded-[2px] border border-divider bg-surface p-5 text-center">
          <p className="text-xs text-text-3 uppercase tracking-wide">Estimated score</p>
          <p className="font-heading text-4xl text-text">{estimate.totalMid}</p>
          <div className="mt-2 flex items-center justify-center gap-2">
            <TierBadge tier={totalTier.tier} label={totalTier.label} />
            <span className="text-xs text-text-3">
              range {estimate.totalLow}-{estimate.totalHigh}
            </span>
          </div>
          <div className="mt-3">
            <ScoreGauge value={estimate.totalMid} min={400} max={1600} tier={totalTier.tier} />
          </div>
          {/* Closed by default - the "?" affordance the owner asked to keep
              for anyone curious, without it being the default visible state.
              A native <details>/<summary> disclosure needs no client-side
              state, keeping this a plain server component. Sized to the
              44px tap-target minimum (CLAUDE.md #6) even though the visible
              text is small. */}
          <details className="mt-3 text-left">
            <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-xs text-text-3 select-none">
              <span
                aria-hidden="true"
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-text-3 text-[10px]"
              >
                ?
              </span>
              How is this estimated?
            </summary>
            <p className="mt-1 text-xs text-text-3">
              It works out the ability level your answers imply, question by question, so a harder Module 2
              counts for more than an easier one - then converts that onto an official College Board
              raw-to-scale table. College Board has never published the real digital SAT formula, so this is
              not an official score: treat it as a guide, not a guarantee.
            </p>
            {/* The self-improving part, said plainly. Every question a student
                answers anywhere on the platform sharpens the difficulty this
                model uses, so this number climbs on its own and the estimate
                gets closer to the real thing without anyone changing a line.
                Only shown once some of it is calibrated - "0 of 98" on an
                empty platform reads as a fault rather than as a beginning. */}
            {estimate.calibratedItems > 0 && (
              <p className="mt-1.5 text-xs text-text-3">
                {estimate.calibratedItems} of {estimate.totalItems} questions on this exam now have their
                difficulty measured from real student results rather than their published label. That share
                grows as more students practise, and the estimate gets sharper with it.
              </p>
            )}
          </details>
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
        <div className="mb-1 flex items-center gap-1.5 text-xs text-text-3 uppercase tracking-wide">
          <PerformanceIcon className="h-3.5 w-3.5" />
          Module breakdown
        </div>
        {finished
          .slice()
          .sort((a, b) => a.seq - b.seq)
          .map((m) => {
            const percent = m.questionCount === 0 ? 0 : Math.round((m.rawScore / m.questionCount) * 100);
            return (
              <div key={m.seq} className="flex flex-col gap-1.5 rounded-[2px] border border-divider bg-surface px-4 py-2.5">
                <div className="flex items-center justify-between text-sm">
                  {/* The module's name, and nothing else. This used to append
                      the `variant` column straight from the database, so a
                      student who had just sat 2h14m read "Reading and Writing
                      · Module 2 (easy)" - the app telling them, in a
                      parenthesis, that the exam had decided they were the easy
                      case. 'base' | 'easy' | 'hard' are routing values for
                      mock_modules (src/lib/mock-session.ts), not copy, and
                      Bluebook itself never tells a student which Module 2 it
                      gave them either.
                      What the student is owed instead is the RULE, said once
                      and neutrally, below this list - not a verdict stamped on
                      the row. The estimate's own disclosure already explains
                      that a harder Module 2 counts for more, so the number
                      above stays fully accounted for. */}
                  <span className="text-text-2">
                    {SECTION_LABEL[m.section]} · Module {m.moduleNo}
                  </span>
                  <span className={`font-medium ${rawPercentColorClass(percent)}`}>
                    {m.rawScore}/{m.questionCount}
                    {m.endedBy === "timeout" && <span className="ml-2 text-xs text-orange">time ran out</span>}
                    {/* A module ended for interruptions scores 0, and until now
                        nothing on this screen said why - it read as an
                        unexplained zero next to modules the student had
                        actually sat. The academic-integrity screen explains it
                        at the moment it happens, but that screen is gated on
                        component state, so a reload or coming back later
                        landed here with no explanation at all. */}
                    {/* "scored 0", not "ended early": since 2026-09-30 a voided
                        module no longer ends the exam, so the row says what the
                        zero IS rather than implying the attempt stopped here. */}
                    {m.endedBy === "violation" && (
                      <span className="ml-2 text-xs text-red">scored 0 — focus mode</span>
                    )}
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-canvas">
                  <div
                    className={`h-full transition-[width] duration-500 ease-out ${percent <= 32 ? "bg-red" : percent <= 64 ? "bg-orange" : percent <= 85 ? "bg-yellow" : "bg-green"}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        {/* The adaptivity, explained once and about the EXAM rather than about
            this student. Every Module 1 is identical for everyone, and the
            Module 2 a student is routed to follows from their Module 1 score
            (hardModuleThreshold in src/lib/mock-session.ts) - which is exactly
            how the real Digital SAT works and why a raw count out of 98 is not
            comparable between two students. Saying that here is the honest
            half of removing the "(easy)" tag above: the student learns the
            rule, not a label for themselves.
            Only rendered when a Module 2 was actually reached - after a single
            module, or an attempt ended early on Module 1, it would be talking
            about something that never happened. */}
        {finished.some((m) => m.moduleNo === 2) && (
          <p className="mt-1 text-xs text-text-3">
            As on the real exam, each section&apos;s Module 2 is set from how Module 1 went, so raw
            counts are not directly comparable between one attempt and another.
            {/* Only claimed when there IS an estimate on this screen. The
                estimate is what accounts for the difference; with no estimate
                rendered above, this sentence would point at nothing. */}
            {estimate && " The estimated score above takes that into account."}
          </p>
        )}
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
  // Stacked, not side-by-side with the label: at a 375px viewport a
  // two-column grid leaves each card ~165px wide, and "Reading and Writing"
  // next to a badge like "BELOW AVERAGE" on the same row would overflow.
  // Centered and vertical instead, same as the card's original layout.
  const tier = estimate ? scoreTier(estimate.mid) : null;
  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4 text-center">
      <p className="text-xs text-text-3">{label}</p>
      <p className="mt-1 font-heading text-xl text-text">
        {correct}/{total}
      </p>
      {estimate && tier && (
        <>
          <div className="mt-2 flex justify-center">
            <TierBadge tier={tier.tier} label={tier.label} />
          </div>
          <p className="mt-1.5 text-xs text-text-2">
            est. <span className="font-medium text-text">{estimate.mid}</span>{" "}
            <span className="text-text-3">
              ({estimate.low}-{estimate.high})
            </span>
          </p>
          <div className="mt-2">
            <ScoreGauge value={estimate.mid} min={200} max={800} tier={tier.tier} />
          </div>
        </>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { FinishedModule } from "@/lib/mock-session";
import type { SkillToPractice } from "@/lib/mock-review-grade";
import { getSkillsToPractice } from "@/lib/mock-skills";
import { scoreTier, type ScoreEstimate, type ScoreTier, type SectionScoreEstimate } from "@/lib/score-estimate";
import { PracticeNext } from "@/components/mock/PracticeNext";
import { ChevronDownIcon } from "@/components/practice/exam-icons";
import { ChevronRightIcon } from "@/components/app/icons";
import { ProBadge } from "@/components/pro/ProLock";
import { useT } from "@/lib/i18n/client";

// UNDER THE SCORE OF A FINISHED MOCK: the two sections, what to practice next,
// and the four modules. The score itself stands on the mountain above
// (ExamScreen draws both).
//
// The scaled scores are ESTIMATES - src/lib/score-estimate.ts says what they
// are built on. The owner's students did not read a paragraph about that and it
// undercut the number, so it is one closed line at the end. The counts beside
// them are what happened, nothing invented on top.

const SECTIONS = [
  { section: "rw", label: "Reading & Writing", tile: "bg-rw" },
  { section: "math", label: "Math", tile: "bg-math" },
] as const;

const labelOf = (section: "rw" | "math") => SECTIONS.find((s) => s.section === section)!.label;

function sumBy(modules: FinishedModule[], section: "rw" | "math") {
  const rows = modules.filter((m) => m.section === section);
  return {
    correct: rows.reduce((sum, m) => sum + m.rawScore, 0),
    total: rows.reduce((sum, m) => sum + m.questionCount, 0),
  };
}

// The owner's four bands, in a word and a color together. The chip brings its own
// night blue, so the four colors read the same on the sky and on both tiles.
const TIER_COLOR: Record<ScoreTier, string> = {
  green: "text-green",
  yellow: "text-yellow",
  orange: "text-orange",
  red: "text-red",
};

export function TierChip({ score, scale, className = "" }: { score: number; scale: "section" | "total"; className?: string }) {
  const t = useT();
  const { tier, label } = scoreTier(score, scale);
  return (
    <span
      data-theme="dark"
      className={`inline-block rounded-chip bg-canvas px-2 py-0.5 text-sm font-medium ${TIER_COLOR[tier]} ${className}`}
    >
      {t(label)}
    </span>
  );
}

export function ExamResults({
  sessionId,
  finished,
  estimate,
}: {
  sessionId: string;
  finished: FinishedModule[];
  estimate: ScoreEstimate | null;
}) {
  const t = useT();
  const [skills, setSkills] = useState<SkillToPractice[] | null>(null);
  useEffect(() => {
    let left = false;
    getSkillsToPractice(sessionId)
      .catch(() => [])
      .then((found) => {
        if (!left) setSkills(found);
      });
    return () => {
      left = true;
    };
  }, [sessionId]);

  const correct = finished.reduce((sum, m) => sum + m.rawScore, 0);
  const total = finished.reduce((sum, m) => sum + m.questionCount, 0);

  return (
    // One column on a phone, in the order of the numbers: the sections, what to
    // practice, the modules, how it is estimated. On a computer the two groups
    // are two columns, and each keeps its own height.
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-5 py-6 sm:px-8 lg:flex-row lg:items-start">
      <div className="contents lg:flex lg:flex-1 lg:flex-col lg:gap-8">
        <section aria-label={t("Your two sections")} className="animate-rise order-1 grid grid-cols-2 gap-3">
          {SECTIONS.map(({ section, label, tile }) => {
            const sum = sumBy(finished, section);
            return (
              <SectionTile
                key={section}
                label={t(label)}
                tile={tile}
                correct={sum.correct}
                total={sum.total}
                estimate={estimate?.[section]}
              />
            );
          })}
        </section>

        <section aria-labelledby="modules-title" className="animate-rise order-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="modules-title" className="font-heading text-lg font-semibold text-text">
              {t("Your modules")}
            </h2>
            <p className="text-sm text-text-2">
              {t("{correct} of {total} correct", { correct, total })}
            </p>
          </div>
          <ul className="mt-3 divide-y divide-divider rounded-card bg-surface px-4">
            {finished
              .slice()
              .sort((x, y) => x.seq - y.seq)
              .map((m) => (
                <ModuleRow key={m.seq} module={m} />
              ))}
          </ul>
          {/* The rule, about the EXAM and once. The rows never say which Module 2
              a student was given: 'easy' and 'hard' are routing values, and
              Bluebook does not tell a student either. Only when a Module 2 was
              reached, or it would talk about something that never happened. */}
          {finished.some((m) => m.moduleNo === 2) && (
            <p className="mt-3 text-sm text-text-2">
              {estimate
                ? t(
                    "As on the real exam, Module 2 follows from how Module 1 went. Two attempts can have different questions, so compare the scores, not the counts."
                  )
                : t(
                    "As on the real exam, Module 2 follows from how Module 1 went. Two attempts can have different questions, so compare the counts with care."
                  )}
            </p>
          )}
        </section>
      </div>

      <div className="contents lg:flex lg:flex-1 lg:flex-col lg:gap-8">
        <PracticeNext skills={skills} className="animate-rise order-2" />

        <div className="animate-rise order-4 flex flex-col gap-3">
          {/* The one page to keep or send home (the report, a Pro screen). */}
          <Link
            href={`/app/mocks/${sessionId}/report`}
            className="flex min-h-13 items-center justify-between gap-3 rounded-card bg-surface px-4 py-3 hover:bg-lift"
          >
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-base text-text">
                {t("Score report for parents")} <ProBadge t={t} />
              </span>
              <span className="block text-sm text-text-2">{t("One page with the score, weak skills and next week's plan.")}</span>
            </span>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-text-2" />
          </Link>
          {estimate && <HowEstimated estimate={estimate} />}
          <p className="text-sm text-text-2">
            {t(
              "This attempt is saved in Performance, with every question, your answer and College Board's explanation."
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

function SectionTile({
  label,
  tile,
  correct,
  total,
  estimate,
}: {
  label: string;
  tile: string;
  correct: number;
  total: number;
  estimate?: SectionScoreEstimate;
}) {
  const t = useT();
  return (
    <div className={`flex min-h-32 flex-col justify-between gap-3 rounded-card p-3.5 text-on-tile sm:p-5 ${tile}`}>
      <h2 className="text-base leading-snug font-semibold">{label}</h2>
      <div>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-heading text-3xl leading-tight font-semibold">
            {estimate ? estimate.mid : t("{correct} of {total}", { correct, total })}
          </span>
          {estimate && <TierChip score={estimate.mid} scale="section" />}
        </p>
        <p className="mt-1 text-sm">{estimate ? t("{correct} of {total} correct", { correct, total }) : t("correct")}</p>
      </div>
    </div>
  );
}

function ModuleRow({ module: m }: { module: FinishedModule }) {
  const t = useT();
  const share = m.questionCount === 0 ? 0 : (m.rawScore / m.questionCount) * 100;
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3 text-base text-text">
        <span>
          {t("{section}, Module {n}", { section: t(labelOf(m.section)), n: m.moduleNo })}
        </span>
        <span className="shrink-0">
          {t("{correct} of {total}", { correct: m.rawScore, total: m.questionCount })}
        </span>
      </div>
      {m.endedBy === "timeout" && <p className="text-sm text-text-2">{t("Time ran out")}</p>}
      {/* "Scores 0", not "ended early": a voided module does not end the exam,
          so the row says what the zero is. */}
      {m.endedBy === "violation" && <p className="text-sm text-red">{t("Ended by focus mode, scores 0")}</p>}
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-divider" aria-hidden="true">
        <div
          className={`h-full rounded-full ${m.section === "math" ? "bg-math" : "bg-rw"}`}
          style={{ width: `${share}%` }}
        />
      </div>
    </li>
  );
}

function HowEstimated({ estimate }: { estimate: ScoreEstimate }) {
  const t = useT();
  return (
    <details className="group rounded-card bg-surface px-4">
      <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 text-base text-text [&::-webkit-details-marker]:hidden">
        {t("How the score is estimated")}
        <ChevronDownIcon className="h-5 w-5 shrink-0 text-text-2 group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2 pb-4 text-sm text-text-2">
        <p>
          {t(
            "Your answers show, question by question, what level you are at, so a harder Module 2 counts for more than an easier one. That level is then read off an official College Board score table. College Board has never published the digital SAT's own formula, so take this as a guide and not as an official score."
          )}
        </p>
        {/* Only when there is a range to give (Dec 26 audit, F-081: "between 200
            and 200"). */}
        {(estimate.rw.low !== estimate.rw.high || estimate.math.low !== estimate.math.high) && (
          <p>
            {t(
              "Your section scores can be off by a little: Reading & Writing is between {rwLow} and {rwHigh}, and Math between {mathLow} and {mathHigh}.",
              {
                rwLow: estimate.rw.low,
                rwHigh: estimate.rw.high,
                mathLow: estimate.math.low,
                mathHigh: estimate.math.high,
              }
            )}
          </p>
        )}
        {/* Only once some of it is measured: "0 of 98" reads as a fault. */}
        {estimate.calibratedItems > 0 && (
          <p>
            {t(
              "{n} of the {total} questions here already have their difficulty measured from real students. The more students practice, the sharper this gets.",
              { n: estimate.calibratedItems, total: estimate.totalItems }
            )}
          </p>
        )}
      </div>
    </details>
  );
}

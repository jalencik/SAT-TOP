import Link from "next/link";
import type { DomainTally, ReviewModule, SkillToPractice } from "@/lib/mock-review-grade";
import { scoreTier, type ScoreEstimate } from "@/lib/score-estimate";
import type { PlanDay } from "@/lib/study-plan";
import { formatDay, type T } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";
import { TierChip } from "@/components/mock/ExamResults";
import { PlanDayRow } from "@/components/pro/PlanDayRow";

// THE SHEET OF THE SCORE REPORT, apart from the page that reads it so that
// what it draws depends only on what it is handed. See
// src/app/app/mocks/[sessionId]/report/page.tsx for where each number is from.

const SECTION_LABEL = { rw: "Reading and Writing", math: "Math" } as const;
const SECTION_BAR = { rw: "bg-rw", math: "bg-math" } as const;

export type ScoreReportProps = {
  who: string;
  mockTitle: string;
  finishedAt: string | null;
  estimate: ScoreEstimate | null;
  rawCorrect: number;
  rawTotal: number;
  modules: Pick<ReviewModule, "section" | "rawScore" | "questionCount">[];
  domains: DomainTally[];
  weak: SkillToPractice[];
  week: PlanDay[];
  today: string;
  target: number | null;
  daysLeft: number | null;
  examDateSet: boolean;
  locale: Locale;
  t: T;
};

export function ScoreReportSheet({
  who,
  mockTitle,
  finishedAt,
  estimate,
  rawCorrect,
  rawTotal,
  modules,
  domains,
  weak,
  week,
  today,
  target,
  daysLeft,
  examDateSet,
  locale,
  t,
}: ScoreReportProps) {
  return (
      <article data-paper="page" className="mt-4 rounded-card bg-canvas p-5 text-text sm:p-8 print:mt-0 print:rounded-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-divider pb-5">
          <div>
            <p className="font-heading text-sm font-semibold tracking-wide text-blue">SAT TOP</p>
            <h1 className="mt-1 font-heading text-2xl font-semibold">{t("Score report")}</h1>
            <p className="mt-1 text-text-2">{who}</p>
          </div>
          <div className="text-right text-sm text-text-2">
            <p>{mockTitle}</p>
            {finishedAt && <p>{formatDay(locale, new Date(finishedAt))}</p>}
          </div>
        </header>

        <section aria-labelledby="report-score" className="mt-6">
          <h2 id="report-score" className="text-sm text-text-2">
            {t("Predicted SAT score")}
          </h2>
          {estimate ? (
            <>
              <p className="mt-1 flex flex-wrap items-center gap-3">
                <span className="font-heading text-5xl font-semibold">{estimate.totalMid}</span>
                <TierChip score={estimate.totalMid} scale="total" />
              </p>
              {estimate.totalLow !== estimate.totalHigh && (
                <p className="mt-1 text-sm text-text-2">
                  {t("Likely between {low} and {high}", { low: estimate.totalLow, high: estimate.totalHigh })}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 text-base">
              {t("No score for this attempt: all four modules have to be sat. {correct} of {total} were correct.", {
                correct: rawCorrect,
                total: rawTotal,
              })}
            </p>
          )}
          {estimate && target !== null && (
            <p className="mt-3 rounded-control bg-surface px-4 py-3 text-base">
              {estimate.totalMid >= target
                ? t("Target {target}: reached.", { target })
                : t("Target {target}: {gap} points to go.", { target, gap: target - estimate.totalMid })}
              {daysLeft !== null && ` ${t("{n} days until the SAT.", { n: daysLeft })}`}
            </p>
          )}
        </section>

        <section aria-label={t("The two sections")} className="mt-6 grid grid-cols-2 gap-3">
          {(["rw", "math"] as const).map((section) => {
            const mods = modules.filter((m) => m.section === section);
            const correct = mods.reduce((s, m) => s + m.rawScore, 0);
            const total = mods.reduce((s, m) => s + m.questionCount, 0);
            const mid = estimate?.[section].mid;
            return (
              <div key={section} className="rounded-card bg-surface p-4">
                <h3 className="text-sm text-text-2">{t(SECTION_LABEL[section])}</h3>
                <p className="mt-1 font-heading text-3xl font-semibold">
                  {mid ?? t("{correct} of {total}", { correct, total })}
                </p>
                <p className="mt-1 text-sm text-text-2">
                  {mid !== undefined
                    ? `${t(scoreTier(mid).label)} · ${t("{correct} of {total} correct", { correct, total })}`
                    : t("correct")}
                </p>
              </div>
            );
          })}
        </section>

        {domains.length > 0 && <Domains domains={domains} t={t} />}

        {weak.length > 0 && (
          <section aria-labelledby="report-weak" className="mt-8 break-inside-avoid">
            <h2 id="report-weak" className="font-heading text-lg font-semibold">
              {t("Weakest skills")}
            </h2>
            <p className="mt-1 text-sm text-text-2">{t("The skills that cost the most questions on this mock.")}</p>
            <ol className="mt-3 divide-y divide-divider rounded-card bg-surface">
              {weak.slice(0, 3).map((s, i) => (
                <li key={`${s.section} ${s.skill}`} className="flex items-center gap-3 px-4 py-3">
                  <span className="font-heading text-lg font-semibold text-text-3">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base">{s.skill}</span>
                    <span className="block text-sm text-text-2">
                      {t(SECTION_LABEL[s.section])} · {t("{missed} of {total} missed", { missed: s.missed, total: s.total })}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section aria-labelledby="report-week" className="mt-8 break-inside-avoid">
          <h2 id="report-week" className="font-heading text-lg font-semibold">
            {t("The plan for next week")}
          </h2>
          <p className="mt-1 text-sm text-text-2">
            {examDateSet
              ? t("Built from this mock and the SAT date, and rebuilt after every mock.")
              : t("Built from this mock. Set your SAT date on Home and the plan runs up to it.")}
          </p>
          <ul className="mt-3 divide-y divide-divider rounded-card bg-surface">
            {week.map((day) => (
              <PlanDayRow key={day.date} day={day} today={today} locale={locale} t={t} />
            ))}
          </ul>
          <Link href="/app/plan" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-blue print:hidden">
            {t("The whole plan up to the SAT")}
          </Link>
        </section>

        <footer className="mt-8 border-t border-divider pt-4 text-sm text-text-2">
          <p>
            {t(
              "This score is estimated from a SAT TOP mock test. College Board has never published the digital SAT's own formula, so read it as a guide and not as an official score."
            )}
          </p>
          <p className="mt-2">satop.uz</p>
        </footer>
      </article>
  );
}

function Domains({ domains, t }: { domains: DomainTally[]; t: T }) {
  return (
    <section aria-labelledby="report-domains" className="mt-8 break-inside-avoid">
      <h2 id="report-domains" className="font-heading text-lg font-semibold">
        {t("Knowledge and skills")}
      </h2>
      <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2 print:grid-cols-2">
        {(["rw", "math"] as const).map((section) => {
          const items = domains.filter((d) => d.section === section);
          if (items.length === 0) return null;
          return (
            <div key={section}>
              <h3 className="font-semibold">{t(SECTION_LABEL[section])}</h3>
              <ul className="mt-2 flex flex-col gap-3">
                {items.map((d) => {
                  const share = d.total === 0 ? 0 : Math.round((d.correct / d.total) * 100);
                  return (
                    <li key={d.domain}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span>{d.domain}</span>
                        <span className="shrink-0 text-text-2">
                          {t("{correct} of {total}", { correct: d.correct, total: d.total })}
                        </span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-divider" aria-hidden="true">
                        <div className={`h-full rounded-full ${SECTION_BAR[section]}`} style={{ width: `${share}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

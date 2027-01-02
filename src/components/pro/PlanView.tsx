import Link from "next/link";
import type { PlanDay, StudyPlan } from "@/lib/study-plan";
import { formatDay, type T } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";
import { ChevronDownIcon } from "@/components/practice/exam-icons";
import { PlanDayRow } from "@/components/pro/PlanDayRow";

// THE PERSONAL PLAN AS DRAWN. src/app/app/plan/page.tsx says where every
// input comes from; this draws whatever it is handed.

export type PlanStart = { score: number | null; on: string | null; from: "mock" | "level" | "none"; title: string | null };

export function PlanView({
  plan,
  start,
  examDateSet,
  targetSet,
  target,
  today,
  locale,
  t,
}: {
  plan: StudyPlan;
  start: PlanStart;
  examDateSet: boolean;
  targetSet: boolean;
  target: number | null;
  today: string;
  locale: Locale;
  t: T;
}) {
  const week = plan.days.slice(0, 7);
  const later = weeksOf(plan.days.slice(7));

  return (
    <>
      <div className="mt-5 grid grid-cols-3 divide-x divide-divider rounded-card bg-surface py-4 text-center">
        <Fact
          value={plan.daysLeft !== null ? String(plan.daysLeft) : "–"}
          label={plan.daysLeft !== null ? t("days to the SAT") : t("no SAT date yet")}
        />
        <Fact value={start.score !== null ? String(start.score) : "–"} label={t("your score now")} />
        <Fact value={target !== null ? String(target) : "–"} label={t("your target")} />
      </div>

      <p className="mt-3 text-sm text-text-2">
        {start.from === "mock"
          ? t("Built from {title}, your latest mock. It changes after your next one.", { title: start.title ?? "" })
          : start.from === "level"
            ? t("Built from your level check. Your first mock will make it sharper.")
            : t("Take a mock first, so the plan knows your level.")}
        {(!examDateSet || !targetSet) && (
          <>
            {" "}
            <Link href="/app" className="font-medium text-blue">
              {!examDateSet
                ? t("Set your SAT date on Home to plan up to it.")
                : t("Set your target score on Home.")}
            </Link>
          </>
        )}
      </p>

      <section aria-labelledby="plan-week" className="mt-6">
        <h2 id="plan-week" className="font-heading text-lg font-semibold text-text">
          {t("This week")}
        </h2>
        <ul className="mt-3 divide-y divide-divider rounded-card bg-surface">
          {week.map((day) => (
            <PlanDayRow key={day.date} day={day} today={today} locale={locale} t={t} />
          ))}
        </ul>
      </section>

      {later.length > 0 && (
        <section aria-labelledby="plan-later" className="mt-8">
          <h2 id="plan-later" className="font-heading text-lg font-semibold text-text">
            {t("After that")}
          </h2>
          <div className="mt-3 flex flex-col gap-2">
            {later.map((w) => (
              <WeekBlock key={w[0].date} days={w} today={today} locale={locale} t={t} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}


function weeksOf(days: PlanDay[]): PlanDay[][] {
  const out: PlanDay[][] = [];
  for (let i = 0; i < days.length; i += 7) out.push(days.slice(i, i + 7));
  return out;
}

function WeekBlock({ days, today, locale, t }: { days: PlanDay[]; today: string; locale: Locale; t: T }) {
  const mocks = days.filter((d) => d.kind === "mock").length;
  const sets = days.filter((d) => d.kind === "practice" || d.kind === "mixed").length;
  const test = days.some((d) => d.kind === "test");
  const from = formatDay(locale, new Date(`${days[0].date}T00:00:00Z`), { year: false, short: true, timeZone: "UTC" });
  return (
    <details className="group rounded-card bg-surface">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-base text-text">{t("From {date}", { date: from })}</span>
          <span className="block text-sm text-text-2">
            {test
              ? t("The SAT is this week")
              : mocks === 0
                ? t("{sets} practice days", { sets })
                : mocks === 1
                  ? t("1 mock · {sets} practice days", { sets })
                  : t("{mocks} mocks · {sets} practice days", { mocks, sets })}
          </span>
        </span>
        <ChevronDownIcon className="h-5 w-5 shrink-0 text-text-2 group-open:rotate-180" />
      </summary>
      <ul className="divide-y divide-divider border-t border-divider">
        {days.map((day) => (
          <PlanDayRow key={day.date} day={day} today={today} locale={locale} t={t} />
        ))}
      </ul>
    </details>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse px-1">
      <span className="text-sm text-text-2">{label}</span>
      <span className="font-heading text-2xl font-semibold text-text">{value}</span>
    </div>
  );
}


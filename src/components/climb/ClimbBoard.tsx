import type { ReactNode } from "react";
import Link from "next/link";
import { CLIMB_LENGTH, type ClimbDay } from "@/lib/climb-day";
import type { NextStep } from "@/lib/next-step";
import type { T } from "@/lib/i18n/translate";
import { CLIMB_STAGES, heightOfDay, stageOfDay } from "@/components/climb/ClimbScene";
import { DayCard } from "@/components/climb/DayCard";
import { ShareDayCard } from "@/components/climb/ShareDayCard";
import { CheckIcon } from "@/components/app/icons";

// The 30 cards of the climb, in their four stages, with today's card to press.
// The page reads the student's days; this only draws them.
export function ClimbBoard({ climb, next, t, rope }: { climb: ClimbDay; next: NextStep; t: T; rope?: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-heading text-2xl font-semibold text-text sm:text-[2rem] sm:leading-tight">
            {t("30-day climb")}
          </h1>
          <p className="mt-2 text-text-2">
            {t("Practice every day and move one day up. Miss a day and the count starts again from day 1.")}
          </p>
          <p className="mt-4 font-heading text-lg font-semibold text-blue">
            {climb.summit
              ? t("All 30 days done")
              : t("Day {n} of {total}", { n: climb.day, total: CLIMB_LENGTH })}
            <span className="ml-2 font-sans text-base font-normal text-text-2">
              {climb.todayDone ? t("Today is done") : t("Today is still to do")}
            </span>
          </p>
        </div>
        <div className="flex flex-col gap-3 md:min-w-[16rem]">
          <Link
            href={next.href}
            className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-sun px-5 font-semibold text-on-sun hover:brightness-105"
          >
            {climb.todayDone ? next.title : t("Start today's practice")}
          </Link>
          {/* The card of the last finished day, as a picture to post. */}
          {climb.done > 0 && (
            <ShareDayCard
              day={climb.done}
              label={t("Day {n} of {total}", { n: climb.done, total: CLIMB_LENGTH })}
              shareLabel={t("Share day {n}", { n: climb.done })}
              busyLabel={t("Making the picture…")}
              savedLabel={t("The picture is saved")}
              shareText={t("Day {n} of my 30-day SAT climb is done. satop.uz", { n: climb.done })}
            />
          )}
        </div>
      </header>

      {rope}

      {CLIMB_STAGES.map((s) => (
        <section key={s.stage} aria-labelledby={`stage-${s.stage}`} className="mt-9">
          <h2 id={`stage-${s.stage}`} className="flex items-baseline gap-3 font-heading text-lg font-semibold text-text">
            {t(s.label)}
            <span className="font-sans text-sm font-normal text-text-2">
              {t("Days {from}–{to}", { from: s.from, to: s.to })}
            </span>
          </h2>
          <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i).map((day) => {
              const isToday = !climb.summit && day === climb.day;
              const isDone = day <= climb.done;
              const card = (
                <DayCard
                  stage={stageOfDay(day)}
                  height={heightOfDay(day)}
                  number={day}
                  title="DAILY PRACTICE"
                  label={t("Day {n} of {total}", { n: day, total: CLIMB_LENGTH })}
                  className="block h-auto w-full"
                />
              );
              return (
                <li key={day} className="relative">
                  {isToday ? (
                    <Link
                      href={next.href}
                      className="block overflow-hidden rounded-card ring-3 ring-blue-button ring-offset-2 ring-offset-canvas transition-transform hover:-translate-y-0.5"
                    >
                      {card}
                    </Link>
                  ) : (
                    <div
                      className={`overflow-hidden rounded-card ${isDone ? "" : "opacity-55 saturate-50"} ${
                        climb.todayDone && day === climb.done ? "day-card-fresh" : ""
                      }`}
                    >
                      {card}
                    </div>
                  )}
                  {(isToday || isDone) && (
                    <span
                      className={`absolute right-[5%] bottom-[17%] flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-semibold ${
                        isDone ? "bg-green text-on-tile" : "bg-sun text-on-sun"
                      }`}
                    >
                      {isDone && <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.5} />}
                      {isDone ? t("Done") : t("Today")}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

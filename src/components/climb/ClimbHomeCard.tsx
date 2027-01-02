import type { ReactNode } from "react";
import Link from "next/link";
import { ClimbBanner } from "@/components/climb/ClimbBanner";
import { heightOfDay, stageOfDay } from "@/components/climb/ClimbScene";
import { BrandSquare } from "@/components/landing/MountainMark";
import { CLIMB_LENGTH, type ClimbDay } from "@/lib/climb-day";
import type { T } from "@/lib/i18n/translate";

// THE OWNER'S "MY CLIMB" CARD (January 2027 design), at the top of Home: the
// day of the 30-day climb over the mountain of its stage, the climber where
// that day puts them, and the one thing to do next. The page reads the data.
export function ClimbHomeCard({
  t,
  climb,
  hello,
  line,
  srLine,
  initial,
  newSetHref,
  nextStep,
}: {
  t: T;
  climb: ClimbDay;
  /** "Good evening, Aziz" */
  hello: string;
  /** The exam countdown, or a line for a student with none. */
  line: string;
  /** Read aloud: how many questions are done. */
  srLine: string;
  /** The first letter on the profile button (phone). */
  initial: string;
  /** The "start a new set instead" link, when a set is open. */
  newSetHref: string | null;
  /** The orange button to the next step. */
  nextStep: ReactNode;
}) {
  return (
    <header className="relative isolate overflow-hidden text-white md:rounded-[20px]">
        <ClimbBanner stage={stageOfDay(climb.day)} height={heightOfDay(climb.day)} trim={150} alive />
        <p className="sr-only">
          {srLine}
        </p>
        {/* On a phone the words stand over the sky and the mountain is under
            them; from md they stand beside it. */}
        <div className="w-full px-5 pt-3 pb-[calc(80vw-2rem)] md:min-h-[400px] md:px-8 md:pt-9 md:pb-10">
          <div className="flex items-center justify-between md:hidden">
            <span className="flex items-center gap-2.5 font-heading text-base font-semibold [word-spacing:0.18em]">
              <BrandSquare className="h-8 w-8" />
              SAT TOP
            </span>
            <Link
              href="/app/profile"
              aria-label={t("Your profile")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-sm font-semibold text-white"
            >
              {initial}
            </Link>
          </div>
          <p className="mt-4 text-sm text-white/80 md:mt-0">
            {hello}
          </p>
          <h1 className="mt-1 font-heading text-[2rem] leading-tight font-bold text-balance md:text-[2.75rem]">
            <Link href="/app/climb" className="hover:underline hover:underline-offset-8">
              {climb.summit ? t("All 30 days done") : t("Day {n} of {total}", { n: climb.day, total: CLIMB_LENGTH })}
            </Link>
          </h1>
          <p className="mt-1.5 text-white/85 md:text-lg">
            {line}
          </p>
          <div className="mt-6 hidden max-w-[22rem] flex-col items-start gap-1 md:flex">
            <div className="w-full">
              {nextStep}
            </div>
            {newSetHref && (
              <Link href={newSetHref} className="flex min-h-11 items-center px-1 text-sm font-medium underline underline-offset-4">
                {t("Start a new set instead (ends this one)")}
              </Link>
            )}
          </div>
        </div>
      </header>
  );
}

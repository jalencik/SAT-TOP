import Link from "next/link";
import { syncCurrentProfile, listExamDates } from "@/lib/profile";
import { getDashboardStats } from "@/lib/dashboard";
import { getActiveSession } from "@/lib/practice-session";
import { COUNT_NAMES } from "@/lib/practice-filters";
import { daysUntil } from "@/lib/exam-date";
import { ExamCountdown } from "@/components/app/ExamCountdown";
import { StreakPeaks, streakTitle, streakWarning } from "@/components/app/StreakCard";
import { TargetScoreCard } from "@/components/app/TargetScoreCard";
import { ChevronRightIcon, MountainIcon } from "@/components/app/icons";
import { DashboardNotice } from "@/components/app/AuthToast";
import { Mountain } from "@/components/climb/Mountain";
import { SECTION_LABEL, SectionTile } from "@/components/climb/SectionTile";
import { heightOf } from "@/components/climb/way";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Home") };
}

const count = (n: number) => n.toLocaleString("en-US");

function greeting(hourInTashkent: number): string {
  if (hourInTashkent < 5) return "Still up";
  if (hourInTashkent < 12) return "Good morning";
  if (hourInTashkent < 18) return "Good afternoon";
  return "Good evening";
}

// The one thing to do next, and the only yellow button on the screen.
function NextStep({ href, title, note }: { href: string; title: string; note: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-[3.875rem] items-center justify-between gap-3 rounded-card bg-sun px-[1.125rem] py-2.5 text-on-sun hover:brightness-105"
    >
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm">{note}</span>
      </span>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </Link>
  );
}

// A row with an arrow on a phone, a big number over its name on a computer.
function Fact({ href, value, label }: { href: string; value: string; label: string }) {
  return (
    <Link
      href={href}
      className="group flex min-h-13 items-center gap-1.5 border-t border-divider/70 @min-[46rem]:min-h-11 @min-[46rem]:flex-col @min-[46rem]:items-start @min-[46rem]:gap-0.5 @min-[46rem]:border-0"
    >
      <span className="font-semibold text-text @min-[46rem]:font-heading @min-[46rem]:text-[1.625rem] @min-[46rem]:leading-8">
        {value}
      </span>
      <span className="font-semibold text-text group-hover:underline group-hover:underline-offset-4 @min-[46rem]:text-sm @min-[46rem]:font-normal @min-[46rem]:text-text-2">
        {label}
      </span>
      <ChevronRightIcon className="ml-auto text-text-2 @min-[46rem]:hidden" />
    </Link>
  );
}

export default async function AppHomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  // ONE WAVE, NOT TWO: every read of this page starts at once. The open run is
  // asked for in BOTH sections, because which one is wanted is only known once
  // the stats are back; one small indexed read is cheaper than a second trip.
  const [profile, stats, examDates, { auth: authParam }, rwRun, mathRun, t] = await Promise.all([
    syncCurrentProfile(),
    getDashboardStats(),
    listExamDates(),
    searchParams,
    // A failed read is "unknown", never "none": see next below.
    getActiveSession("rw").catch(() => "unknown" as const),
    getActiveSession("math").catch(() => "unknown" as const),
    getT(),
  ]);

  // The section this student last answered in is the one offered here; a run
  // left open in the other one is offered by that section's own screen. With no
  // history it is Reading & Writing, the order the exam itself is sat in.
  const resumeSection = stats.resumeSection ?? "rw";
  const activeRun = resumeSection === "math" ? mathRun : rwRun;
  // Known to be open. An unknown one offers no "ends this one" link.
  const hasOpenRun = activeRun !== null && activeRun !== "unknown";
  const freshHref = `/app/question-bank/${resumeSection}/practice?len=25`;
  // When the open set could not be read, the button goes to the section's own
  // page, which reads it again and offers it if there is one. It never draws
  // a new set, because that would end the open one.
  // An open run is RESUMED, by its own id. A fresh draw ends it: starting a set
  // retires whatever was open in that section, so that link says what it costs.
  const next = activeRun === "unknown"
    ? { href: `/app/question-bank/${resumeSection}`, title: t("Continue {section}", { section: SECTION_LABEL[resumeSection] }), note: t("Pick up where you left off") }
    : activeRun
    ? { href: activeRun.href, title: t("Resume question {n} of {total}", { n: activeRun.position, total: activeRun.total }), note: SECTION_LABEL[resumeSection] }
    : stats.resumeSection
      ? { href: freshHref, title: t("Continue {section}", { section: SECTION_LABEL[resumeSection] }), note: t("25 questions you have not answered") }
      : { href: freshHref, title: t("Start practicing"), note: t("{section} first, as on test day", { section: SECTION_LABEL[resumeSection] }) };

  const firstName = profile.name?.split(" ")[0];
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Tashkent" }).format(new Date())
  );
  const authVariant = authParam === "login" || authParam === "signup" ? authParam : null;

  const done = stats.sections.reduce((sum, s) => sum + s.solved, 0);
  const total = stats.sections.reduce((sum, s) => sum + s.total, 0);
  const daysLeft = profile.examDate ? daysUntil(profile.examDate) : null;
  const examLine =
    daysLeft === null || daysLeft < 0
      ? null
      : daysLeft === 0
        ? t("Your SAT is today")
        : t(daysLeft === 1 ? "{n} day to your SAT" : "{n} days to your SAT", { n: daysLeft });
  const warning = streakWarning(t, stats.streakDays, stats.practicedToday);

  return (
    <div className="@container w-full flex-1">
      {/* One welcome at a time: the toast after signing in, or the social
          prompt, never both. See DashboardNotice for why it decides there. */}
      <DashboardNotice authVariant={authVariant} />

      <header className="relative isolate overflow-hidden bg-sky text-sky-ink">
        <Mountain
          climb={{
            height: heightOf(done, total),
            label: t("{n} done", { n: count(done) }),
            flag: profile.targetScore ? t("Target {score}", { score: profile.targetScore }) : undefined,
          }}
        />
        <p className="sr-only">
          {t("{done} of {total} questions done.", { done: count(done), total: count(total) })}
        </p>
        {/* Below 56rem the words stand over the mountain, and 19rem of sky and
            rock are kept free under them; from there on they stand beside it. */}
        <div className="mx-auto w-full max-w-6xl px-5 pt-3 pb-[19rem] @min-[46rem]:px-8 @min-[56rem]:min-h-[400px] @min-[56rem]:pt-10 @min-[56rem]:pb-0 @min-[106.25rem]:min-h-[23.53cqw]">
          <div className="flex items-center justify-between md:hidden">
            <span className="flex items-center gap-2.5 font-heading text-base font-semibold">
              <MountainIcon className="h-7 w-7" strokeWidth={2.25} />
              SAT TOP
            </span>
            <Link
              href="/app/profile"
              aria-label={t("Your profile")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-sky-ink text-sm font-semibold text-white"
            >
              {(profile.name || profile.email || "S").charAt(0).toUpperCase()}
            </Link>
          </div>
          <h1 className="mt-2 font-heading text-[1.375rem] leading-tight font-semibold text-balance @min-[56rem]:mt-0 @min-[56rem]:text-[2rem]">
            {t(greeting(hour))}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1 text-sky-ink-2 @min-[56rem]:mt-2 @min-[56rem]:text-lg">
            {done === 0 ? t("Answer your first question and start climbing.") : t("Every question moves you up.")}
          </p>
          <div className="mt-7 hidden max-w-[22rem] flex-col items-start gap-1 @min-[56rem]:flex">
            <div className="w-full">
              <NextStep {...next} />
            </div>
            {hasOpenRun && (
              <Link href={freshHref} className="flex min-h-11 items-center px-1 text-sm font-medium underline underline-offset-4">
                {t("Start a new set instead (ends this one)")}
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-5 pt-5 pb-10 @min-[46rem]:px-8">
        <div className="@min-[56rem]:hidden">
          <NextStep {...next} />
          {hasOpenRun && (
            <Link href={freshHref} className="flex min-h-11 items-center justify-center text-sm text-text-2 underline underline-offset-4 hover:text-text">
              {t("Start a new set instead (ends this one)")}
            </Link>
          )}
        </div>

        <div className={`grid grid-cols-2 gap-3 @min-[46rem]:gap-4 ${hasOpenRun ? "mt-1 @min-[56rem]:mt-0" : "mt-3 @min-[56rem]:mt-0"}`}>
          {stats.sections.map((s) => (
            <SectionTile key={s.section} section={s.section} note={t("{done} of {total} done", { done: count(s.solved), total: count(s.total) })} />
          ))}
        </div>

        <section
          aria-label={t("Your progress")}
          className="mt-6 flex flex-col @min-[46rem]:mt-7 @min-[46rem]:flex-row @min-[46rem]:flex-wrap @min-[46rem]:justify-between @min-[46rem]:gap-x-10 @min-[46rem]:gap-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-4 @min-[46rem]:flex-col-reverse @min-[46rem]:items-start @min-[46rem]:justify-end @min-[46rem]:gap-2 @min-[46rem]:pb-0">
            <div className="min-w-0">
              <p className="font-semibold text-text @min-[46rem]:font-normal">{streakTitle(t, stats.streakDays)}</p>
              {warning && <p className="text-sm text-text-2">{warning}</p>}
              {examLine && <p className="text-sm text-text-2 @min-[46rem]:hidden">{examLine}</p>}
            </div>
            <StreakPeaks last7Days={stats.last7Days} t={t} />
          </div>
          {daysLeft !== null && daysLeft >= 0 && (
            <a href="#goal" className="hidden min-h-11 flex-col gap-0.5 @min-[46rem]:flex">
              <span className="font-heading text-[1.625rem] leading-8 font-semibold text-text">{daysLeft}</span>
              <span className="text-sm text-text-2">{t(daysLeft === 1 ? "day to your SAT" : "days to your SAT")}</span>
            </a>
          )}
          <Fact
            href="/app/mistakes"
            value={count(stats.mistakeCount)}
            label={t(stats.mistakeCount === 1 ? "mistake to review" : "mistakes to review")}
          />
          <Fact href="/app/saved" value={count(stats.savedCount)} label={t(stats.savedCount === 1 ? "saved question" : "saved questions")} />
          {/* Every answer counts here, practice from Saved and Mistakes too, and
              a corrected mistake counts as right. The filter's "Always right"
              leaves those out, and Performance, where this leads, counts finished
              sessions: three counts, so three names. */}
          {stats.accuracyPercent !== null && (
            <Fact href="/app/performance" value={`${stats.accuracyPercent}%`} label={t(COUNT_NAMES.rightNow)} />
          )}
        </section>

        <section id="goal" aria-labelledby="goal-title" className="mt-6 border-t border-divider/70 pt-6 @min-[46rem]:mt-8">
          <h2 id="goal-title" className="font-heading text-lg font-semibold text-text">
            {t("Your goal")}
          </h2>
          <div className="mt-3 grid gap-3 @min-[46rem]:grid-cols-2 @min-[46rem]:gap-4">
            <TargetScoreCard targetScore={profile.targetScore} />
            <ExamCountdown examDate={profile.examDate} options={examDates} />
          </div>
        </section>
      </div>
    </div>
  );
}

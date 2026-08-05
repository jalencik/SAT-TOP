import Link from "next/link";
import { syncCurrentProfile } from "@/lib/profile";
import { getDashboardStats } from "@/lib/dashboard";
import { percentColor } from "@/lib/practice";
import { ExamCountdown } from "@/components/app/ExamCountdown";
import { StreakCard } from "@/components/app/StreakCard";
import { SavedIcon, MistakesIcon, TargetIcon } from "@/components/app/icons";

const SECTION_LABEL = { math: "Math", rw: "Reading & Writing" } as const;

function greeting(hourInTashkent: number): string {
  if (hourInTashkent < 5) return "Still up";
  if (hourInTashkent < 12) return "Good morning";
  if (hourInTashkent < 18) return "Good afternoon";
  return "Good evening";
}

export default async function AppHomePage() {
  const [profile, stats] = await Promise.all([syncCurrentProfile(), getDashboardStats()]);
  const firstName = profile.name?.split(" ")[0];
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Tashkent" }).format(new Date())
  );

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">
        {greeting(hour)}
        {firstName ? `, ${firstName}` : ""}
      </h1>
      <p className="mt-1 text-text-2">
        {stats.totalAnswered === 0
          ? "Pick a section below and answer your first question."
          : `${stats.totalAnswered.toLocaleString("en-US")} question${stats.totalAnswered === 1 ? "" : "s"} answered so far. Keep going.`}
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <StreakCard
          streakDays={stats.streakDays}
          practicedToday={stats.practicedToday}
          last7Days={stats.last7Days}
          answeredLast7Days={stats.answeredLast7Days}
        />
        <ExamCountdown examDate={profile.examDate} />
      </div>

      {stats.mistakeCount > 0 && (
        <Link
          href="/app/mistakes"
          className="mt-4 flex items-center gap-3 rounded-[2px] border border-orange/40 bg-orange/10 px-4 py-3 hover:border-orange"
        >
          <TargetIcon className="shrink-0 text-orange" />
          <span className="flex-1 text-sm text-text">
            You have {stats.mistakeCount} question{stats.mistakeCount === 1 ? "" : "s"} to review.
          </span>
          <span className="shrink-0 text-sm text-text-2">Review →</span>
        </Link>
      )}

      <h2 className="mt-8 font-heading text-lg text-text">Practice</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {stats.sections.map((s) => {
          const percent = s.total === 0 ? 0 : Math.round((s.solved / s.total) * 100);
          return (
            <Link
              key={s.section}
              href={`/app/question-bank/${s.section}`}
              className="group flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-text">{SECTION_LABEL[s.section]}</span>
                {s.solvedPercent !== null && (
                  <span className={`text-sm font-medium ${percentColor(s.solvedPercent)}`}>{s.solvedPercent}%</span>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                <div className="h-full bg-blue transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-text-3">
                  {s.solved.toLocaleString("en-US")} of {s.total.toLocaleString("en-US")} solved
                </span>
                <span className="text-xs text-text-3 group-hover:text-blue">Start →</span>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-4">
        <div className="flex flex-col items-center rounded-[2px] border border-divider bg-surface px-2 py-4">
          <span className="font-heading text-xl text-text">
            {stats.accuracyPercent === null ? "—" : `${stats.accuracyPercent}%`}
          </span>
          <span className="mt-0.5 text-[11px] text-text-3">Accuracy</span>
        </div>
        <Link
          href="/app/saved"
          className="flex flex-col items-center rounded-[2px] border border-divider bg-surface px-2 py-4 hover:border-blue"
        >
          <SavedIcon className="text-yellow" />
          <span className="mt-1 font-heading text-lg text-text">{stats.savedCount}</span>
          <span className="text-[11px] text-text-3">Saved</span>
        </Link>
        <Link
          href="/app/mistakes"
          className="flex flex-col items-center rounded-[2px] border border-divider bg-surface px-2 py-4 hover:border-blue"
        >
          <MistakesIcon className="text-red" />
          <span className="mt-1 font-heading text-lg text-text">{stats.mistakeCount}</span>
          <span className="text-[11px] text-text-3">Mistakes</span>
        </Link>
      </div>
    </div>
  );
}

import Link from "next/link";
import { syncCurrentProfile } from "@/lib/profile";
import { getDashboardStats } from "@/lib/dashboard";
import { percentColor } from "@/lib/practice";
import { ExamCountdown } from "@/components/app/ExamCountdown";
import { SavedIcon, MistakesIcon } from "@/components/app/icons";

const SECTION_LABEL = { math: "Math", rw: "Reading & Writing" } as const;

export default async function AppHomePage() {
  const [profile, stats] = await Promise.all([syncCurrentProfile(), getDashboardStats()]);
  const firstName = profile.name?.split(" ")[0];

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Welcome{firstName ? `, ${firstName}` : ""}</h1>

      <div className="mt-6">
        <ExamCountdown examDate={profile.examDate} />
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {stats.sections.map((s) => (
          <Link
            key={s.section}
            href={`/app/question-bank/${s.section}`}
            className="flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-text">{SECTION_LABEL[s.section]}</span>
              {s.solvedPercent !== null && (
                <span className={`text-sm font-medium ${percentColor(s.solvedPercent)}`}>{s.solvedPercent}%</span>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
              <div
                className="h-full bg-blue"
                style={{ width: `${s.total === 0 ? 0 : Math.round((s.solved / s.total) * 100)}%` }}
              />
            </div>
            <span className="text-xs text-text-3">
              {s.solved} of {s.total} solved
            </span>
          </Link>
        ))}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-[2px] border border-divider bg-surface p-5">
          <p className="text-sm text-text-2">Overall accuracy</p>
          <p className="font-heading text-2xl text-text">
            {stats.accuracyPercent === null ? "—" : `${stats.accuracyPercent}%`}
          </p>
          <p className="text-xs text-text-3">
            {stats.totalAnswered} question{stats.totalAnswered === 1 ? "" : "s"} answered
          </p>
        </div>
        <div className="flex gap-4">
          <Link
            href="/app/saved"
            className="flex flex-1 flex-col items-center justify-center gap-1 rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
          >
            <SavedIcon className="text-yellow" />
            <span className="font-heading text-xl text-text">{stats.savedCount}</span>
            <span className="text-xs text-text-3">Saved</span>
          </Link>
          <Link
            href="/app/mistakes"
            className="flex flex-1 flex-col items-center justify-center gap-1 rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
          >
            <MistakesIcon className="text-red" />
            <span className="font-heading text-xl text-text">{stats.mistakeCount}</span>
            <span className="text-xs text-text-3">Mistakes</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

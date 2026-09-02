import { SignOutButton } from "@clerk/nextjs";
import Link from "next/link";
import { syncCurrentProfile, listExamDates } from "@/lib/profile";
import { ExamCountdown } from "@/components/app/ExamCountdown";
import { TargetScoreCard } from "@/components/app/TargetScoreCard";
import { ThemeToggle } from "@/components/app/ThemeToggle";
import { FigureThemeToggle } from "@/components/app/FigureThemeToggle";

export default async function SettingsPage() {
  const [profile, examDates] = await Promise.all([syncCurrentProfile(), listExamDates()]);

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Settings</h1>
      <p className="mt-1 text-text-2">Appearance, your test date, and your account.</p>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-text-2">Appearance</h2>
        <div className="flex items-center justify-between rounded-[2px] border border-divider bg-surface p-5">
          <div>
            <p className="text-sm text-text">Theme</p>
            {/* Re-worded once "Dark figures" moved in underneath. This line
                used to say light mode made exam figures easier to read, which
                now points a student at the wrong switch - figures have their
                own, and these two must never be mistaken for each other. */}
            <p className="mt-0.5 text-xs text-text-3">
              Changes the whole app. Graphs have their own setting below.
            </p>
          </div>
          <ThemeToggle withLabel className="border border-divider px-3 text-text-2 hover:text-text" />
        </div>

        {/* Deliberately inside Appearance and directly under Theme, not off in
            a section of its own: a student looking for "how do I stop the
            white boxes glaring at night" looks where the light/dark switch is.
            Its own card, with its own preview, is what keeps it from reading
            as a sub-option of the theme above. */}
        <div className="mt-3">
          <FigureThemeToggle figureTheme={profile.figureTheme} />
        </div>
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-text-2">Your test date</h2>
        <ExamCountdown examDate={profile.examDate} options={examDates} />
      </section>

      {/* Its own section here too, matching the dashboard's split - target
          score is no longer nested inside the exam-date card. */}
      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-text-2">Target score</h2>
        <TargetScoreCard targetScore={profile.targetScore} />
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-text-2">Account</h2>
        <div className="rounded-[2px] border border-divider bg-surface p-5">
          <p className="text-sm text-text">{profile.name ?? "SAT TOP student"}</p>
          <p className="mt-0.5 text-sm text-text-2">{profile.email}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/app/profile"
              className="flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
            >
              View profile
            </Link>
            <SignOutButton>
              <button className="flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text">
                Sign out
              </button>
            </SignOutButton>
          </div>
        </div>
      </section>
    </div>
  );
}

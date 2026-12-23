import { SignOutButton } from "@clerk/nextjs";
import Link from "next/link";
import { syncCurrentProfile, listExamDates } from "@/lib/profile";
import { ExamCountdown } from "@/components/app/ExamCountdown";
import { TargetScoreCard } from "@/components/app/TargetScoreCard";
import { AppearanceSettings } from "@/components/app/AppearanceSettings";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [profile, examDates] = await Promise.all([syncCurrentProfile(), listExamDates()]);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">Settings</h1>

      <section aria-labelledby="look-title" className="mt-6">
        <h2 id="look-title" className="font-heading text-lg font-semibold text-text">
          Appearance
        </h2>
        <div className="mt-3">
          <AppearanceSettings figureTheme={profile.figureTheme} />
        </div>
      </section>

      <section aria-labelledby="goal-title" className="mt-8">
        <h2 id="goal-title" className="font-heading text-lg font-semibold text-text">
          Your goal
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <TargetScoreCard targetScore={profile.targetScore} />
          <ExamCountdown examDate={profile.examDate} options={examDates} />
        </div>
      </section>

      <section aria-labelledby="account-title" className="mt-8">
        <h2 id="account-title" className="font-heading text-lg font-semibold text-text">
          Account
        </h2>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-card bg-surface p-5">
          <div className="min-w-0">
            <p className="font-medium text-text">{profile.name || "SAT TOP student"}</p>
            <p className="text-sm break-all text-text-2">{profile.email}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/profile"
              className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
            >
              View profile
            </Link>
            <SignOutButton>
              <button className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift">
                Sign out
              </button>
            </SignOutButton>
          </div>
        </div>
      </section>
    </div>
  );
}

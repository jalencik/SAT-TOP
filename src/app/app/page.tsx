import Link from "next/link";
import { syncCurrentProfile, listExamDates } from "@/lib/profile";
import { getDashboardStats } from "@/lib/dashboard";
import { getActiveSession } from "@/lib/practice-session";
import { percentColor } from "@/lib/practice";
import { ExamCountdown } from "@/components/app/ExamCountdown";
import { StreakCard } from "@/components/app/StreakCard";
import { TargetScoreCard } from "@/components/app/TargetScoreCard";
import type { ReactNode } from "react";
import { SavedIcon, MistakesIcon, TargetIcon } from "@/components/app/icons";
import { DashboardNotice } from "@/components/app/AuthToast";

function StatLink({
  href,
  label,
  value,
  valueClass,
  hint,
  icon,
}: {
  href: string;
  label: string;
  value: string;
  valueClass: string;
  hint: string;
  icon: ReactNode;
}) {
  // `block` is load-bearing. <Link> renders an <a>, which is inline by
  // default, and an inline box does not lay out as a card: the background and
  // border split into one fragment PER LINE of text, and the padding spills
  // sideways instead of surrounding the content. The result is dark bars
  // sitting on top of the hint, clipping "Bookmarked to revisit" down to
  // "kmarked to revisit". Accuracy used to be a plain <div> tile, block by
  // default, which is why that one never showed the fault while the two
  // link-based tiles beside it did.
  //
  // The value is a formatted string, not a number, because Accuracy shows
  // "78%" or an em dash where Saved and Mistakes show a count - and the
  // colour that goes with it is the caller's call for the same reason
  // (percentColor's scale for accuracy, a flat accent for the counts).
  return (
    <Link
      href={href}
      className="group block rounded-[2px] border border-divider bg-surface p-5 transition-colors hover:border-blue"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm text-text-2">{label}</p>
        {icon}
      </div>
      <p className={`mt-2 font-heading text-3xl ${valueClass}`}>{value}</p>
      <p className="mt-1 flex items-center justify-between text-xs text-text-3">
        {hint}
        <span className="opacity-0 transition-opacity group-hover:opacity-100">→</span>
      </p>
    </Link>
  );
}

const SECTION_LABEL = { math: "Math", rw: "Reading & Writing" } as const;

function greeting(hourInTashkent: number): string {
  if (hourInTashkent < 5) return "Still up";
  if (hourInTashkent < 12) return "Good morning";
  if (hourInTashkent < 18) return "Good afternoon";
  return "Good evening";
}

export default async function AppHomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  // ONE WAVE, NOT TWO. The open-run lookup used to wait for getDashboardStats
  // to say which section to ask about, so every visit to the busiest page in
  // the app paid two database round trips back to back. It now asks about
  // BOTH sections alongside the stats and keeps only the one the stats point
  // at. The price is one extra small indexed read (practice_sessions by user,
  // section and status, limit 1); the saving is a whole round trip on Uzbek
  // mobile-data latency, which is the larger number by far.
  const [profile, stats, examDates, { auth: authParam }, rwRun, mathRun] = await Promise.all([
    syncCurrentProfile(),
    getDashboardStats(),
    listExamDates(),
    searchParams,
    getActiveSession("rw"),
    getActiveSession("math"),
  ]);
  // The section this student last answered in, which is also the section the
  // big CTA below offers. Only the open run for THAT section is offered here,
  // exactly as before; a run left open in the other section is still offered
  // by that section's own screen, which asks the same question there.
  const resumeSection = stats.resumeSection ?? "rw";
  const activeRun = resumeSection === "math" ? mathRun : rwRun;
  const firstName = profile.name?.split(" ")[0];
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Tashkent" }).format(new Date())
  );
  const authVariant = authParam === "login" || authParam === "signup" ? authParam : null;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      {/* Never both at once: a student who just signed in gets exactly one
          "welcome" moment, not a toast immediately followed by a follow-us
          modal fighting for the same attention - the social prompt still
          gets its turn on a later visit, same as it would for any other two
          consecutive days (Changes.pdf item 14's "not both back to back",
          extended to this new toast too). DashboardNotice (not an inline
          ternary here) is what keeps that choice stable once AuthToast's own
          effect strips ?auth=... from the URL and this page re-renders with
          authVariant back to null - see the comment on DashboardNotice
          itself in AuthToast.tsx for why the ternary used to live here and
          why that unmounted the toast almost immediately instead of after
          its intended 4.5s. */}
      <DashboardNotice authVariant={authVariant} />
      <h1 className="font-heading text-2xl text-text">
        {greeting(hour)}
        {firstName ? `, ${firstName}` : ""}
      </h1>
      <p className="mt-1 text-text-2">
        {stats.totalAnswered === 0
          ? "Pick a section below and answer your first question."
          : `${stats.totalAnswered.toLocaleString("en-US")} question${stats.totalAnswered === 1 ? "" : "s"} answered so far. Keep going.`}
      </p>

      {/* One tap from opening the app to a question. Before this, a returning
          student walked three screens - dashboard, section, filter tree - and
          two of those were decisions they may not be equipped to make. The
          section is the one they last answered in, so the app remembers where
          they were rather than asking again.

          Falls back to Reading & Writing for a student with no history: that is
          the order the Digital SAT itself is sat in, which makes it a real
          default rather than an arbitrary pick between the two.

          The practice route now skips questions the student has already
          answered on its own, and falls back to seen ones only when the filter
          is exhausted, so this link no longer has to work that out. It carries
          the default session length explicitly to keep the URL self-describing
          when a student bookmarks or shares it.

          AND IT IS NOT ALWAYS THE RIGHT LINK. This button said "Continue Math"
          while pointing at a FRESH draw, and a fresh draw is the one thing that
          destroys the run it claimed to continue: createPracticeSession retires
          whatever was still active in that section before inserting the new row
          (practice_sessions_one_active_idx allows exactly one). A student 18
          questions into 25 who opened the dashboard for a second and pressed the
          only obvious button lost the other seven, the clock and the cross-outs
          - 17 rows on the live table were sitting in exactly that state when
          this was written. So when there IS an open run, the button resumes it
          by its own sid and says which question it lands on; drawing a new set
          is still available, one tap away, and now says out loud what it costs.
          getActiveSession is the one read that knows; see its comment for why
          Start itself deliberately still means "begin a new run". */}
      {(() => {
        const freshHref = `/app/question-bank/${resumeSection}/practice?len=25`;
        if (activeRun) {
          return (
            <div className="mt-6 flex flex-col gap-2">
              <Link
                href={activeRun.href}
                className="flex min-h-11 items-center justify-between gap-3 rounded-[2px] bg-blue-button px-5 py-3.5 text-on-accent hover:brightness-110"
              >
                <span className="flex flex-col">
                  {/* Both numbers come straight off the row - current_index + 1
                      and the length of question_ids - so this is the question
                      the run genuinely reopens on, not an estimate. */}
                  <span className="font-medium">
                    Resume question {activeRun.position} of {activeRun.total}
                  </span>
                  <span className="text-xs opacity-80">
                    {SECTION_LABEL[resumeSection]} · pick up where you stopped
                  </span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-lg">
                  →
                </span>
              </Link>
              <Link
                href={freshHref}
                className="flex min-h-11 items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface px-5 py-3 hover:border-blue"
              >
                <span className="flex flex-col">
                  <span className="text-sm text-text">Start a new set instead</span>
                  <span className="text-xs text-text-3">Ends the set above</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-text-3">
                  →
                </span>
              </Link>
            </div>
          );
        }
        return (
          <Link
            href={freshHref}
            className="mt-6 flex min-h-11 items-center justify-between gap-3 rounded-[2px] bg-blue-button px-5 py-3.5 text-on-accent hover:brightness-110"
          >
            <span className="flex flex-col">
              <span className="font-medium">
                {stats.resumeSection ? `Continue ${SECTION_LABEL[resumeSection]}` : "Start practising"}
              </span>
              <span className="text-xs opacity-80">
                {stats.resumeSection
                  ? "Next 25 questions you have not answered"
                  : `${SECTION_LABEL[resumeSection]} first, the way the exam is sat`}
              </span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-lg">
              →
            </span>
          </Link>
        );
      })()}

      {/* NO STAGGER. These cards, the two section cards and the three stat
          tiles below used to wait their turn - 60ms, 120ms, up to 260ms each -
          on top of .animate-rise's own fade, so the last tile on Home was
          still appearing well over half a second after the page had arrived.
          Every number on this screen is already here when it renders; making
          a student watch it being dealt out one card at a time is the "not
          smooth enough" the owner described. They all rise together now, and
          quickly (see .animate-rise in globals.css). */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="animate-rise">
          <StreakCard
            streakDays={stats.streakDays}
            practicedToday={stats.practicedToday}
            last7Days={stats.last7Days}
            answeredLast7Days={stats.answeredLast7Days}
          />
        </div>
        <div className="animate-rise">
          <ExamCountdown examDate={profile.examDate} options={examDates} />
        </div>
        {/* Its own section, not nested inside ExamCountdown - the owner asked
            for target score to stand apart rather than live as a row under
            the exam-date card. */}
        <div className="animate-rise">
          <TargetScoreCard targetScore={profile.targetScore} />
        </div>
      </div>

      {stats.mistakeCount > 0 && (
        <Link
          href="/app/mistakes"
          className="mt-4 flex items-center gap-3 rounded-[2px] border border-orange/40 bg-orange/10 px-4 py-3 transition-colors hover:border-orange"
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
              className="group animate-rise flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-5 transition-colors hover:border-blue"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-text">{SECTION_LABEL[s.section]}</span>
                {/* Deliberately NOT percentColor: that scale is for accuracy,
                    where red means "getting these wrong". This number is
                    coverage of a 3,000-question bank, so a student who has
                    answered 90 questions perfectly would be shown a red 3%
                    for doing everything right. */}
                {s.solvedPercent !== null && (
                  <span className="text-sm font-medium text-text-2">{s.solvedPercent}%</span>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                <div className="h-full bg-blue transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-text-3">
                  {s.solved.toLocaleString("en-US")} of {s.total.toLocaleString("en-US")} questions done
                </span>
                <span className="text-xs text-text-3 group-hover:text-blue">Start →</span>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {/* A link now, not a bare <div>. It sat in a row of three tiles styled
            identically to Saved and Mistakes, so students tapped it and got
            nothing - not even a cursor change to warn them it was dead.
            Performance is the honest destination: it breaks accuracy down by
            domain, which is the question a student actually has when they look
            at one figure.

            THE DATA QUESTION THAT COMMENT LEFT OPEN IS NOW SETTLED, and the
            answer is that the two numbers are genuinely different measurements
            and both are worth having. This tile counts EVERY answer, including
            practice from Saved and Mistakes. Performance totals the
            checkpoints written when a Question Bank session is finished, and
            Saved/Mistakes practice never writes one.

            Neither number moved. What was wrong was that both were called
            "accuracy" and one linked to the other, so a student who tapped 78%
            could land on a different figure - or, if they had only ever
            practised from Saved or Mistakes, on an empty screen. Performance
            now names its own scope ("Accuracy in sessions", "By domain, across
            your sessions") and its empty state says in words why it can be
            empty while this tile is not. */}
        <div className="animate-rise">
          <StatLink
            href="/app/performance"
            label="Accuracy"
            value={stats.accuracyPercent === null ? "—" : `${stats.accuracyPercent}%`}
            valueClass={stats.accuracyPercent === null ? "text-text-3" : percentColor(stats.accuracyPercent)}
            hint={`${stats.totalCorrect.toLocaleString("en-US")} of ${stats.totalAnswered.toLocaleString("en-US")} correct`}
            icon={<TargetIcon className="h-4 w-4 text-text-3" />}
          />
        </div>

        {/* The count is yellow; the icon is NOT. It used to be yellow too,
            so this one tile spent both of the screen's yellows - and the
            Accuracy tile above it is yellow for anyone in the 65-85% band,
            which made three (CLAUDE.md: yellow at most twice per screen).
            The icon is a label, so it takes the same quiet ink as the
            Accuracy tile's target. tests/ui-polish-phone-details.test.ts
            counts the worst case. */}
        <div className="animate-rise">
          <StatLink
            href="/app/saved"
            label="Saved"
            value={stats.savedCount.toLocaleString("en-US")}
            valueClass={stats.savedCount === 0 ? "text-text-3" : "text-yellow"}
            hint="Bookmarked to revisit"
            icon={<SavedIcon className="h-4 w-4 text-text-3" />}
          />
        </div>
        <div className="animate-rise">
          <StatLink
            href="/app/mistakes"
            label="Mistakes"
            value={stats.mistakeCount.toLocaleString("en-US")}
            valueClass={stats.mistakeCount === 0 ? "text-text-3" : "text-red"}
            hint={stats.mistakeCount === 0 ? "Nothing outstanding" : "Waiting to be cleared"}
            icon={<MistakesIcon className="h-4 w-4 text-red" />}
          />
        </div>
      </div>
    </div>
  );
}

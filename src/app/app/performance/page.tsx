import Link from "next/link";
import { getUserCheckpoints, type CheckpointRow, type DomainBreakdown } from "@/lib/performance";
import { percentColor, percentBar } from "@/lib/practice";
import type { Section } from "@/lib/practice";
import { BackLink } from "@/components/app/BackLink";
import { PerformanceIcon } from "@/components/app/icons";

// Reads back every practice_checkpoints row this student owns - written by
// QuestionScreen's handleAdvance whenever a question-bank practice session
// (10/25/50 fixed-length or Endless) reaches its own last question. Every
// session length contributes a checkpoint now, sized to however many
// questions were actually answered in that batch - see that migration's own
// header comment. Nothing else writes this table, so "beautiful and
// professional analytics" here is entirely about presenting real checkpoint
// history well, not about computing anything new from question_attempts.
//
// getUserCheckpoints already filters by the signed-in Clerk user's id
// (CLAUDE.md non-negotiable #3) - there is no cross-student view of this
// data anywhere in the app.

const SECTION_LABEL: Record<Section, string> = { math: "Math", rw: "Reading & Writing" };

function accuracyOf(correct: number, total: number): number {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}

// Every student on this product is in Uzbekistan, which is UTC+5 with no DST.
// This page is server-rendered, and the server is UTC, so both formatters
// below used to print the checkpoint five hours early: a session finished at
// 01:00 Tashkent was labelled "Yesterday, 8:00 PM", and every session between
// midnight and 05:00 was filed under the wrong day.
//
// The Today/Yesterday split had the same bug from the other side. Flooring
// (now - then) / 86_400_000 measures a 24-HOUR SPAN, not a day boundary:
// something finished at 23:00 last night is 12 hours old at 11:00 today, so
// it read "Today". Both halves now agree on one definition of a day - the
// Tashkent calendar day - so the label and the clock time can never disagree
// about which day a checkpoint belongs to.
const TASHKENT = "Asia/Tashkent";
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** The Tashkent calendar day an instant falls on, as a sortable YYYY-MM-DD key. */
function tashkentDayKey(ms: number): string {
  return new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: TASHKENT,
  }).format(date);
  const then = tashkentDayKey(date.getTime());
  const today = tashkentDayKey(Date.now());
  if (then >= today) return `Today, ${time}`;
  // Whole calendar days between the two keys, so a checkpoint from 23:00 last
  // night is "Yesterday" at 00:30 as well as at 23:30.
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${then}T00:00:00Z`)) / 86_400_000);
  if (days === 1) return `Yesterday, ${time}`;
  if (days < 7) return `${days}d ago, ${time}`;
  return `${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: TASHKENT }).format(date)}, ${time}`;
}

function mergeBreakdowns(rows: CheckpointRow[], section: Section): DomainBreakdown {
  const merged: DomainBreakdown = {};
  for (const row of rows) {
    if (row.section !== section) continue;
    for (const [domain, stat] of Object.entries(row.domainBreakdown)) {
      if (!merged[domain]) merged[domain] = { correct: 0, total: 0 };
      merged[domain].correct += stat.correct;
      merged[domain].total += stat.total;
    }
  }
  return merged;
}

// Weakest first: the domain that most needs attention leads both the
// all-time summary and every individual checkpoint card, mirroring how
// Mistakes and SessionSummary already surface "where your next points are"
// before anything else.
function sortedDomainEntries(breakdown: DomainBreakdown): [string, { correct: number; total: number }][] {
  return Object.entries(breakdown).sort((a, b) => {
    const pctA = accuracyOf(a[1].correct, a[1].total);
    const pctB = accuracyOf(b[1].correct, b[1].total);
    return pctA - pctB || b[1].total - a[1].total || a[0].localeCompare(b[0]);
  });
}

function DomainBar({ domain, correct, total }: { domain: string; correct: number; total: number }) {
  const percent = accuracyOf(correct, total);
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-xs text-text-2">{domain}</span>
      <div className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-canvas sm:w-28">
        <div
          // Same bands as the headline percentage on this card. They used to
          // disagree - an inline three-tier scale here against the four-tier
          // build-spec scale there - so 70% was a green bar under a yellow
          // number, on the same row.
          className={`h-full ${percentBar(percent)}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right text-xs text-text-3">
        {correct}/{total}
      </span>
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4">
      <p className="text-xs text-text-2">{label}</p>
      <p className="mt-1 font-heading text-2xl text-text">{value}</p>
      <p className="mt-1 text-xs text-text-3">{hint}</p>
    </div>
  );
}

export default async function PerformancePage() {
  const checkpoints = await getUserCheckpoints();

  const totalAnswered = checkpoints.reduce((sum, c) => sum + c.questionsAnswered, 0);
  const totalCorrect = checkpoints.reduce((sum, c) => sum + c.correctCount, 0);
  const overallAccuracy = accuracyOf(totalCorrect, totalAnswered);

  const mathBreakdown = mergeBreakdowns(checkpoints, "math");
  const rwBreakdown = mergeBreakdowns(checkpoints, "rw");

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app" />

      <div className="mt-2">
        <h1 className="font-heading text-2xl text-text">Performance</h1>
        <p className="mt-1 text-text-2">
          {/* The four session lengths are named ONCE on this screen, in the
              empty state below, using the words the session picker itself
              offers (FilterTree's SESSION_LENGTHS). This line used to name
              them too, by their question counts - "10, 25, 50, or Endless" -
              so an empty Performance screen listed the same four choices
              twice, two different ways, inside one 375px viewport, and a
              student had to work out that "Deep" and "50" were the same
              thing. */}
          {checkpoints.length === 0
            ? "A checkpoint saves here every time you finish a Question Bank session."
            : "Every session you finish, saved permanently so you can see how you're trending."}
        </p>
      </div>

      {checkpoints.length === 0 ? (
        <div className="animate-rise mt-10 flex flex-col items-center gap-3 rounded-[2px] border border-divider bg-surface px-6 py-10 text-center">
          <PerformanceIcon className="text-blue" />
          <p className="text-text">No checkpoints yet</p>
          <p className="max-w-sm text-sm text-text-2">
            Finish any session in the Question Bank - Quick (10), Standard (25), Deep (50) or Endless. Your
            score and topic breakdown are saved here automatically every time.
          </p>
          {/* The line that stops this screen contradicting the home screen. A
              student who has only practised from Saved or Mistakes has a real,
              non-zero accuracy on the home tile, taps it, and arrives here to
              be told there is nothing. Without this sentence the two screens
              simply disagree and the student has to guess which is lying. */}
          <p className="max-w-sm text-sm text-text-3">
            Practice from Saved or Mistakes does not create a session, so it
            counts towards your accuracy on the home screen but does not appear
            here.
          </p>
          <Link
            href="/app/question-bank"
            className="mt-2 flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110"
          >
            Go to Question Bank
          </Link>
        </div>
      ) : (
        <>
          <div className="animate-rise mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard
              label="Checkpoints"
              value={checkpoints.length.toLocaleString("en-US")}
              hint="Completed sessions"
            />
            {/* "Overall accuracy" was the wrong name and it caused a real
                contradiction. This number counts only the checkpoints below -
                Question Bank sessions a student actually finished. The home
                screen's Accuracy tile counts EVERY answer, including Saved
                and Mistakes practice, which never writes a checkpoint. Two
                different populations, both called "accuracy", one linking
                straight to the other. A student who tapped 78%% and landed on
                a different figure has no way to tell which one is true, and
                "the app disagrees with itself about how I am doing" is the
                kind of thing students stop trusting permanently.

                Neither number changes here. What changes is that this one now
                says what it is measuring. */}
            <StatCard
              label="Accuracy in sessions"
              value={`${overallAccuracy}%`}
              hint={`${totalCorrect.toLocaleString("en-US")} of ${totalAnswered.toLocaleString("en-US")} in finished sessions`}
            />
            <div className="col-span-2 sm:col-span-1">
              <StatCard
                label="Questions reviewed"
                value={totalAnswered.toLocaleString("en-US")}
                hint="In finished sessions"
              />
            </div>
          </div>

          {(Object.keys(mathBreakdown).length > 0 || Object.keys(rwBreakdown).length > 0) && (
            <div className="animate-rise mt-6 rounded-[2px] border border-divider bg-surface p-4" style={{ animationDelay: "60ms" }}>
              {/* Not "All-time": this is built from the checkpoints alone,
                  so a student's Saved and Mistakes practice is not in it. */}
              <p className="text-sm font-medium text-text">By domain, across your sessions</p>
              <div className="mt-3 grid gap-6 sm:grid-cols-2">
                {Object.keys(mathBreakdown).length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs uppercase tracking-wide text-text-3">Math</p>
                    {sortedDomainEntries(mathBreakdown).map(([domain, stat]) => (
                      <DomainBar key={domain} domain={domain} correct={stat.correct} total={stat.total} />
                    ))}
                  </div>
                )}
                {Object.keys(rwBreakdown).length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs uppercase tracking-wide text-text-3">Reading &amp; Writing</p>
                    {sortedDomainEntries(rwBreakdown).map(([domain, stat]) => (
                      <DomainBar key={domain} domain={domain} correct={stat.correct} total={stat.total} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-8">
            <p className="mb-3 text-sm font-medium text-text-2">Checkpoint history</p>
            <div className="flex flex-col gap-3">
              {checkpoints.map((cp) => {
                const percent = accuracyOf(cp.correctCount, cp.questionsAnswered);
                const domainEntries = sortedDomainEntries(cp.domainBreakdown);
                return (
                  <div key={cp.id} className="animate-rise rounded-[2px] border border-divider bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-[2px] border border-divider px-2 py-0.5 text-[11px] text-text-2">
                          {SECTION_LABEL[cp.section]}
                        </span>
                        <span className="text-xs text-text-3">{formatWhen(cp.createdAt)}</span>
                      </div>
                      <span className={`font-heading text-lg ${percentColor(percent)}`}>
                        {cp.correctCount}/{cp.questionsAnswered}
                        <span className="ml-1.5 text-xs font-normal text-text-3">{percent}%</span>
                      </span>
                    </div>
                    {domainEntries.length > 0 && (
                      <div className="mt-3 flex flex-col gap-1.5 border-t border-divider pt-3">
                        {domainEntries.map(([domain, stat]) => (
                          <DomainBar key={domain} domain={domain} correct={stat.correct} total={stat.total} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

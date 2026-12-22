"use client";

import Link, { useLinkStatus } from "next/link";

export type SessionResult = {
  questionId: string;
  skill: string;
  correct: boolean;
  seconds: number;
};

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// Honest first, warm second. A student who got 4 of 10 is told what to do
// next, not congratulated on nothing - but never scolded either. The point
// is that they come back tomorrow.
function headlineFor(accuracy: number, answered: number): { title: string; note: string } {
  if (answered === 0) {
    return { title: "Session ended", note: "You didn't answer anything this time. That's fine — come back when you're ready." };
  }
  if (accuracy >= 90) return { title: "Outstanding.", note: "This is the level that moves your score. Keep this pace." };
  if (accuracy >= 75) return { title: "Strong session.", note: "You're solid here. Tighten the few misses below and this becomes automatic." };
  if (accuracy >= 50) return { title: "Good work.", note: "You're past the hardest part — showing up. The skills below are where your next points are." };
  return { title: "That was a tough set.", note: "Low scores on new material are normal. The questions you missed are now the most valuable ones you own." };
}

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

function accuracyColor(accuracy: number): string {
  if (accuracy >= 86) return "var(--color-green)";
  if (accuracy >= 65) return "var(--color-yellow)";
  if (accuracy >= 33) return "var(--color-orange)";
  return "var(--color-red)";
}

export function SessionSummary({
  results,
  totalQuestions,
  returnHref,
  onPracticeAgain,
  sessionNumber,
  continueHref = null,
  continueNote,
  reusingAnswered = false,
  remainingUnseen = 0,
  poolIsUnseen = true,
  checkpointSaved,
}: {
  results: SessionResult[];
  totalQuestions: number;
  returnHref: string;
  onPracticeAgain: () => void;
  // Absent when this screen is reached from Saved or Mistakes, where there is
  // no "next session" to continue into - those fall back to replaying the set.
  sessionNumber?: number;
  continueHref?: string | null;
  // What the next set is, when the caller knows it by name ("Questions 26 to
  // 50"). A book does; a filtered draw does not, and counts instead.
  continueNote?: string;
  reusingAnswered?: boolean;
  // Size of the unseen pool when this session was drawn, so Continue can say
  // how much is genuinely left rather than just "next set".
  remainingUnseen?: number;
  poolIsUnseen?: boolean;
  // Endless-only: whether THIS batch was just written to practice_checkpoints
  // (see QuestionScreen's handleAdvance). Absent entirely for every other
  // session length and for Saved/Mistakes, none of which persist a
  // checkpoint - undefined renders no note at all, true offers a link to the
  // Performance page, false (a real write failure) stays silent rather than
  // alarming a student over something that never blocked their practice.
  checkpointSaved?: boolean;
}) {
  const answered = results.length;
  const correct = results.filter((r) => r.correct).length;
  const accuracy = answered === 0 ? 0 : Math.round((correct / answered) * 100);
  const totalSeconds = results.reduce((sum, r) => sum + r.seconds, 0);
  const avgSeconds = answered === 0 ? 0 : Math.round(totalSeconds / answered);
  const { title, note } = headlineFor(accuracy, answered);

  const bySkill = new Map<string, { total: number; wrong: number }>();
  for (const r of results) {
    if (!bySkill.has(r.skill)) bySkill.set(r.skill, { total: 0, wrong: 0 });
    const stat = bySkill.get(r.skill)!;
    stat.total++;
    if (!r.correct) stat.wrong++;
  }
  const weakSkills = [...bySkill.entries()]
    .filter(([, s]) => s.wrong > 0)
    .sort((a, b) => b[1].wrong - a[1].wrong)
    .slice(0, 4);

  // Strongest is "no mistakes at all", not "a high percentage". With 25
  // questions spread over many skills each one has only a handful of
  // attempts, and a percentage rule would let the same skill appear as both a
  // strength and a weakness in the same list - which reads as nonsense to a
  // student. Clean sweeps cannot overlap with weakSkills by construction.
  const strongSkills = [...bySkill.entries()]
    .filter(([, s]) => s.wrong === 0)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 4);

  // remainingUnseen was measured when this session was drawn, before these
  // questions were answered, so the ones just done have to come off it.
  const unseenLeft = Math.max(0, remainingUnseen - answered);

  const offset = CIRCUMFERENCE * (1 - accuracy / 100);

  return (
    <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 py-10">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center">
          <div className="relative animate-pop">
            <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
              <circle cx="70" cy="70" r={RADIUS} fill="none" stroke="var(--color-divider)" strokeWidth="10" />
              <circle
                className="animate-ring"
                cx="70"
                cy="70"
                r={RADIUS}
                fill="none"
                stroke={accuracyColor(accuracy)}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={offset}
                transform="rotate(-90 70 70)"
                style={{ ["--ring-circumference" as string]: `${CIRCUMFERENCE}` }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-heading text-3xl text-text">{accuracy}%</span>
              <span className="text-xs text-text-3">accuracy</span>
            </div>
          </div>

          {sessionNumber !== undefined && (
            <p
              className="animate-rise mt-5 text-xs uppercase tracking-widest text-text-3"
              style={{ animationDelay: "100ms" }}
            >
              Session {sessionNumber} complete
            </p>
          )}
          <h1
            className={`animate-rise font-heading text-2xl text-text ${sessionNumber === undefined ? "mt-5" : "mt-1"}`}
            style={{ animationDelay: "120ms" }}
          >
            {title}
          </h1>
          <p
            className="animate-rise mt-2 max-w-sm text-center text-sm text-text-2"
            style={{ animationDelay: "200ms" }}
          >
            {note}
          </p>
        </div>

        <div className="animate-rise mt-8 grid grid-cols-3 gap-3" style={{ animationDelay: "280ms" }}>
          <Stat value={`${correct}/${answered}`} label="Correct" />
          <Stat value={formatDuration(totalSeconds)} label="Time" />
          <Stat value={`${avgSeconds}s`} label="Per question" />
        </div>

        {answered < totalQuestions && (
          <p className="animate-rise mt-3 text-center text-xs text-text-3" style={{ animationDelay: "320ms" }}>
            You answered {answered} of the {totalQuestions} questions in this set.
          </p>
        )}

        {strongSkills.length > 0 && (
          <div className="animate-rise mt-8" style={{ animationDelay: "340ms" }}>
            <p className="mb-2 text-sm font-medium text-text-2">What you had clean</p>
            <ul className="flex flex-col gap-2">
              {strongSkills.map(([skill, stat]) => (
                <li
                  key={skill}
                  className="flex items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface px-4 py-3"
                >
                  <span className="text-sm text-text">{skill}</span>
                  <span className="shrink-0 text-xs text-green">
                    {stat.total} of {stat.total}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {weakSkills.length > 0 && (
          <div className="animate-rise mt-8" style={{ animationDelay: "380ms" }}>
            <p className="mb-2 text-sm font-medium text-text-2">Where your next points are</p>
            <ul className="flex flex-col gap-2">
              {weakSkills.map(([skill, stat]) => (
                <li
                  key={skill}
                  className="flex items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface px-4 py-3"
                >
                  <span className="text-sm text-text">{skill}</span>
                  {/* Red, not text-3 grey: this is the count that cost the
                      student points, and in grey it read as a disabled caption
                      next to the green clean-sweep counts above. */}
                  <span className="shrink-0 text-xs text-red">
                    {stat.wrong} missed of {stat.total}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Two large choices, deliberately equal in size and neither of them a
            dead end: keep going, or stop on purpose. Stopping is a legitimate
            outcome of a finished session, not a failure to continue, so
            "Finish for today" is a real button rather than a faint link. */}
        <div className="animate-rise mt-8 flex flex-col gap-3" style={{ animationDelay: "460ms" }}>
          {continueHref ? (
            <Link
              href={continueHref}
              className="flex min-h-14 flex-col items-center justify-center rounded-[2px] bg-blue-button px-6 py-3 text-on-accent hover:brightness-110"
            >
              <ContinueLabel />
              <span className="text-xs opacity-80">
                {continueNote ??
                  (reusingAnswered
                    ? "Going again over questions you have seen"
                    : unseenLeft === 0
                      ? poolIsUnseen
                        ? "That was the last unseen question in this filter"
                        : "That was the last question in this filter"
                      : poolIsUnseen
                        ? `${unseenLeft.toLocaleString("en-US")} you have not seen left`
                        : `${unseenLeft.toLocaleString("en-US")} more match this filter`)}
              </span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onPracticeAgain}
              className="flex min-h-14 items-center justify-center rounded-[2px] bg-blue-button px-6 text-base font-medium text-on-accent hover:brightness-110"
            >
              Practice this set again
            </button>
          )}

          <Link
            href={returnHref}
            className="flex min-h-14 items-center justify-center rounded-[2px] border border-divider px-6 text-base text-text hover:border-input-border"
          >
            Finish for today
          </Link>

          {correct < answered && (
            <Link
              href="/app/mistakes"
              className="flex min-h-11 items-center justify-center rounded-[2px] px-6 text-sm text-text-3 hover:text-text"
            >
              Review all your mistakes
            </Link>
          )}

          {checkpointSaved && (
            <Link
              href="/app/performance"
              className="flex min-h-11 items-center justify-center rounded-[2px] px-6 text-sm text-text-3 hover:text-text"
            >
              Saved — view your performance history
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

// THE BUTTON ANSWERS THE TAP ITSELF, because nothing else on the way can. The
// next set is this same page with a different query, so Next leaves this screen
// up until the set is ready and practice/loading.tsx never paints. The button
// looked dead all that time, and a student who sees nothing taps again.
//
// useLinkStatus only works in a component rendered inside the Link, which is
// why this is one - see ResumeLink.tsx. The word is the only thing that
// changes: one line either way, so nothing on the screen moves.
function ContinueLabel() {
  const { pending } = useLinkStatus();
  return <span className="text-base font-medium">{pending ? "Starting…" : "Continue practice"}</span>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-[2px] border border-divider bg-surface px-2 py-4">
      <span className="font-heading text-lg text-text">{value}</span>
      <span className="mt-0.5 text-[11px] text-text-3">{label}</span>
    </div>
  );
}

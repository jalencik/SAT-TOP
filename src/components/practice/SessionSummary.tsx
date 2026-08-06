"use client";

import Link from "next/link";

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
}: {
  results: SessionResult[];
  totalQuestions: number;
  returnHref: string;
  onPracticeAgain: () => void;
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

          <h1 className="animate-rise mt-5 font-heading text-2xl text-text" style={{ animationDelay: "120ms" }}>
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

        {weakSkills.length > 0 && (
          <div className="animate-rise mt-8" style={{ animationDelay: "360ms" }}>
            <p className="mb-2 text-sm font-medium text-text-2">Where your next points are</p>
            <ul className="flex flex-col gap-2">
              {weakSkills.map(([skill, stat]) => (
                <li
                  key={skill}
                  className="flex items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface px-4 py-3"
                >
                  <span className="text-sm text-text">{skill}</span>
                  <span className="shrink-0 text-xs text-text-3">
                    {stat.wrong} missed of {stat.total}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="animate-rise mt-8 flex flex-col gap-2" style={{ animationDelay: "440ms" }}>
          <button
            type="button"
            onClick={onPracticeAgain}
            className="flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
          >
            Practice this set again
          </button>
          {correct < answered && (
            <Link
              href="/app/mistakes"
              className="flex min-h-11 items-center justify-center rounded-[2px] border border-divider px-6 text-sm text-text-2 hover:text-text"
            >
              Review all your mistakes
            </Link>
          )}
          <Link
            href={returnHref}
            className="flex min-h-11 items-center justify-center rounded-[2px] px-6 text-sm text-text-3 hover:text-text"
          >
            Done for now
          </Link>
        </div>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-[2px] border border-divider bg-surface px-2 py-4">
      <span className="font-heading text-lg text-text">{value}</span>
      <span className="mt-0.5 text-[11px] text-text-3">{label}</span>
    </div>
  );
}

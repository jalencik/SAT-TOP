import type { T } from "@/lib/i18n/translate";

// The last seven days as seven small peaks, oldest first and today last. A day
// with practice is a white peak, a day without is only its outline.
export function StreakPeaks({
  last7Days,
  t,
  className = "",
}: {
  last7Days: { day: string; practiced: boolean }[];
  t: T;
  className?: string;
}) {
  const practiced = last7Days.filter((d) => d.practiced).length;
  return (
    <svg
      viewBox={`0 0 ${last7Days.length * 26 - 2} 22`}
      role="img"
      aria-label={t("You practiced on {n} of the last {days} days", { n: practiced, days: last7Days.length })}
      className={`h-[22px] w-auto shrink-0 ${className}`}
      strokeLinejoin="round"
      strokeWidth="2"
    >
      {last7Days.map((d, i) => (
        <path
          key={d.day}
          d={`M${i * 26 + 12} 2.5 L${i * 26 + 22.5} 20 H${i * 26 + 1.5}Z`}
          className={d.practiced ? "fill-text stroke-text" : "fill-none stroke-input-border"}
        />
      ))}
    </svg>
  );
}

export function streakTitle(t: T, streakDays: number): string {
  if (streakDays === 0) return t("Start a streak today");
  return t(streakDays === 1 ? "{n} day in a row" : "{n} days in a row", { n: streakDays });
}

// Only when there is something to do about it: a streak that ends tonight.
export function streakWarning(t: T, streakDays: number, practicedToday: boolean): string | null {
  if (practicedToday) return null;
  return streakDays === 0 ? t("One question is enough") : t("Answer one question today to keep it");
}

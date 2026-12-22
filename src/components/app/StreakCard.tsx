// The last seven days as seven small peaks, oldest first and today last. A day
// with practice is a white peak, a day without is only its outline.
export function StreakPeaks({ last7Days, className = "" }: { last7Days: { day: string; practiced: boolean }[]; className?: string }) {
  const practiced = last7Days.filter((d) => d.practiced).length;
  return (
    <svg
      viewBox={`0 0 ${last7Days.length * 26 - 2} 22`}
      role="img"
      aria-label={`You practiced on ${practiced} of the last ${last7Days.length} days`}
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

export function streakTitle(streakDays: number): string {
  if (streakDays === 0) return "Start a streak today";
  return `${streakDays} day${streakDays === 1 ? "" : "s"} in a row`;
}

// Only when there is something to do about it: a streak that ends tonight.
export function streakWarning(streakDays: number, practicedToday: boolean): string | null {
  if (practicedToday) return null;
  return streakDays === 0 ? "One question is enough" : "Answer one question today to keep it";
}

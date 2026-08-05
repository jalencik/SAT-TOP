import { FlameIcon } from "@/components/app/icons";

const WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

function weekdayInitial(dayKey: string): string {
  return WEEKDAY_INITIALS[new Date(`${dayKey}T00:00:00Z`).getUTCDay()];
}

function message(streakDays: number, practicedToday: boolean): string {
  if (streakDays === 0) return "Answer one question today to start a streak.";
  if (!practicedToday) {
    return streakDays === 1
      ? "Practice today to keep it going."
      : `Practice today or your ${streakDays}-day streak resets.`;
  }
  if (streakDays === 1) return "Day one. Come back tomorrow to build on it.";
  if (streakDays < 7) return "You're building a real habit here.";
  if (streakDays < 30) return "Over a week straight. This is how scores move.";
  return "A month of consistency. Genuinely rare.";
}

export function StreakCard({
  streakDays,
  practicedToday,
  last7Days,
  answeredLast7Days,
}: {
  streakDays: number;
  practicedToday: boolean;
  last7Days: { day: string; practiced: boolean }[];
  answeredLast7Days: number;
}) {
  const live = streakDays > 0;

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-5">
      <div className="flex items-center gap-3">
        <FlameIcon className={live ? "text-orange" : "text-text-3"} />
        <div>
          <p className="font-heading text-2xl text-text">
            {streakDays} <span className="text-base font-normal text-text-2">day{streakDays === 1 ? "" : "s"}</span>
          </p>
          <p className="text-xs text-text-3">current streak</p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-1.5">
        {last7Days.map((d, i) => (
          <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
            <div
              className={`h-7 w-full rounded-[2px] ${
                d.practiced ? "bg-orange" : "border border-divider bg-canvas"
              }`}
              title={d.practiced ? `Practiced on ${d.day}` : `No practice on ${d.day}`}
            />
            <span className={`text-[10px] ${i === last7Days.length - 1 ? "text-text-2" : "text-text-3"}`}>
              {weekdayInitial(d.day)}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-3 text-sm text-text-2">{message(streakDays, practicedToday)}</p>
      {answeredLast7Days > 0 && (
        <p className="mt-1 text-xs text-text-3">
          {answeredLast7Days} question{answeredLast7Days === 1 ? "" : "s"} in the last 7 days
        </p>
      )}
    </div>
  );
}

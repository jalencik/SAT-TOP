// THE ROPE TEAM'S NUMBERS, with nothing to fetch, so they can be tested alone.
//
// A student's streak (dashboard_stats) counts the days in a row they practised,
// ending today when today is done and yesterday when it is not yet (the day is
// still open, so the streak is still alive). Two streaks ending on the same day
// overlap by the shorter one; that is how many days in a row BOTH practised.

export type Climber = { streakDays: number; practicedToday: boolean };

// Days in a row both students practised. Today counts only once both are done.
export function togetherDays(a: Climber, b: Climber): number {
  const clean = (n: number) => Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  const throughYesterday = (c: Climber) => clean(c.streakDays) - (c.practicedToday && clean(c.streakDays) > 0 ? 1 : 0);
  const both = Math.min(throughYesterday(a), throughYesterday(b));
  return both + (a.practicedToday && b.practicedToday ? 1 : 0);
}

// The six letters of a team code: no 0/O, 1/I/L, so it can be read out loud
// and typed from a photo without a mix-up.
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function makeCode(random: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)];
  return out;
}

// What a student typed, as a code, or null if it cannot be one.
export function readCode(typed: string): string | null {
  const code = typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) return null;
  return [...code].every((ch) => CODE_LETTERS.includes(ch)) ? code : null;
}

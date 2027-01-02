// THE 30-DAY CLIMB: WHICH DAY A STUDENT IS ON.
//
// One day of the climb is one day with practice in it, in a row. The streak
// already counts exactly that (Tashkent days, mocks and past papers included),
// so the climb reads it rather than keeping a second count that could disagree:
//
//   practised today     today is done, and today is day {streak}
//   not yet today       today is day {streak + 1}, still to do
//
// A missed day ends a streak, and the climb starts again from day 1 with it.
// After day 30 the student stays on the summit for as long as the streak runs.

export const CLIMB_LENGTH = 30;

export type ClimbDay = {
  /** The day on screen, 1 to 30. */
  day: number;
  /** Days finished, 0 to 30: every day before today, and today once practised. */
  done: number;
  /** Today's practice is in. */
  todayDone: boolean;
  /** All thirty days are done. */
  summit: boolean;
};

export function climbDay(streakDays: number, practicedToday: boolean): ClimbDay {
  const streak = Math.max(0, Math.floor(Number.isFinite(streakDays) ? streakDays : 0));
  const today = practicedToday ? Math.max(1, streak) : streak + 1;
  const day = Math.min(CLIMB_LENGTH, today);
  const done = Math.min(CLIMB_LENGTH, practicedToday ? Math.max(1, streak) : streak);
  return { day, done, todayDone: practicedToday, summit: done >= CLIMB_LENGTH };
}

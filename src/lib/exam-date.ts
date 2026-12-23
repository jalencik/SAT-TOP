// Whole days between today and an SAT date, counted on the calendar in Tashkent:
// the evening before the exam says 1, not 0, and the number changes at midnight
// there, wherever the server stands. Negative once the date has passed.
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function daysUntil(examDate: string, now: number = Date.now()): number {
  const today = Math.floor((now + TASHKENT_OFFSET_MS) / DAY_MS);
  return Math.round(Date.parse(`${examDate}T00:00:00Z`) / DAY_MS) - today;
}

// Where the date picker starts. The picker lists only dates still ahead, so a
// stored date that has passed is not among them: starting from it made the
// select show the next date while "Set date" saved the old one again, and the
// card kept saying "Passed". Start from the stored date only if it is listed.
export function startingChoice(examDate: string | null, options: { examDate: string }[]): string {
  if (examDate && options.some((o) => o.examDate === examDate)) return examDate;
  return options[0]?.examDate ?? "";
}

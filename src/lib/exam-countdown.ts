// Pure date rules for the SAT exam calendar, shared by the public
// /sat-imtihon-sanalari page. No React, no database, no Date.now() - every
// function takes the current instant as an argument so the rules can be
// tested against fixed clocks (tests/exam-dates.test.ts).
//
// WHY THIS FILE EXISTS. The dates page used to compute "days left" inline as
//
//   Math.ceil((Date.parse(`${isoDate}T00:00:00+05:00`) - Date.now()) / DAY)
//
// which compares against MIDNIGHT Tashkent. On exam day that is 0 or negative
// from 00:00, so the page said "o'tib ketdi" (already passed) eight hours
// before the 08:00 start - on the one morning a student is most likely to open
// it to double-check. The same helper was reused for registration deadlines,
// which end at the END of their day, not the start.
//
// TIME ZONE. Uzbekistan has had no daylight saving since 1992, so the offset is
// a constant +05:00 and can be written into an ISO string rather than going
// through Intl - the same reasoning as EXAM_START_LOCAL_TIME in
// src/components/app/ExamCountdown.tsx, which this must stay in step with.
// Doing it by string also keeps the answer identical on every deploy: Node's
// ICU build cannot be relied on to know Asia/Tashkent.

const TASHKENT_OFFSET = "+05:00";
const DAY_MS = 86_400_000;

// College Board's international sittings open at 08:00 local time. The page
// prints exactly this next to every date, so the two must agree.
const EXAM_START_LOCAL = `T08:00:00${TASHKENT_OFFSET}`;

// The instant a Tashkent calendar date begins.
function tashkentMidnight(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00${TASHKENT_OFFSET}`);
}

// Tashkent calendar days from "today" (as seen from nowMs, in Tashkent) to the
// given date. A calendar-day difference, deliberately, rather than a ceiling
// over a duration: ceil((08:00 - now) / day) reads 1 at 07:59 on exam day,
// and 0 only for the sixty minutes after 07:00 - neither of which is what a
// student means by "how many days". Counting whole days means the evening
// before is 1 and the whole of exam day is 0, which the page renders as
// "bugun" (today). Never negative: past dates are the caller's job to detect
// with the *HasPassed function, and "-3 kun qoldi" is not a sentence.
function calendarDaysUntil(isoDate: string, nowMs: number): number {
  // Shift the clock by +05:00 and read the UTC date: that is the Tashkent
  // date without needing a locale. The whole-day floor is exact because the
  // shifted value is a multiple of DAY_MS at every Tashkent midnight.
  const todayStart = Math.floor((nowMs + 5 * 3_600_000) / DAY_MS) * DAY_MS - 5 * 3_600_000;
  const days = Math.round((tashkentMidnight(isoDate) - todayStart) / DAY_MS);
  return Math.max(0, days);
}

/** True once 08:00 Asia/Tashkent on the exam date has passed. */
export function examHasPassed(isoDate: string, nowMs: number): boolean {
  return nowMs >= Date.parse(`${isoDate}${EXAM_START_LOCAL}`);
}

/** Whole Tashkent days until the exam; 0 on exam day itself, never negative. */
export function daysUntilExam(isoDate: string, nowMs: number): number {
  return calendarDaysUntil(isoDate, nowMs);
}

/**
 * True once the deadline date has ENDED in Tashkent - i.e. from 00:00 of the
 * following day. A deadline is a last day, not a last morning.
 *
 * College Board itself publishes deadlines in US Eastern time, which ends
 * later than Tashkent's day; treating the Tashkent end as the cut-off is the
 * conservative side, and the page tells students not to wait for the last
 * day for exactly that reason.
 */
export function deadlineHasPassed(isoDate: string, nowMs: number): boolean {
  return nowMs >= tashkentMidnight(isoDate) + DAY_MS;
}

/** Whole Tashkent days until the deadline; 0 on the deadline day, never negative. */
export function daysUntilDeadline(isoDate: string, nowMs: number): number {
  return calendarDaysUntil(isoDate, nowMs);
}

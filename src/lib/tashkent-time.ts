// One definition of "what time is it for a student", for every screen that
// renders a date on the SERVER.
//
// THE BUG THIS EXISTS TO PREVENT. `new Date(iso).toLocaleString("en-US", {...})`
// with no timeZone uses the timezone of whatever machine runs it. In a client
// component that is the student's own phone, which for this audience is
// Tashkent, so it is right by accident. In a SERVER component it is the
// Netlify function's timezone, which is UTC - five hours behind.
//
// So four server-rendered screens printed the wrong day for anything that
// happened between 00:00 and 05:00 Tashkent: the student's Messages list, and
// the admin community, bug-report and error screens. A message a student sent
// at 1am read as yesterday. Nothing looked broken; the date was simply wrong,
// which is the worst kind of wrong for a support thread where the owner is
// trying to work out when something happened.
//
// src/app/app/performance/page.tsx already had this right and says why in its
// own comment - it pins every formatter to Asia/Tashkent so a label and a
// clock time can never disagree about which day a thing belongs to. This is
// that decision, extracted so the other screens cannot drift from it.
//
// Deliberately NOT for client components. There the device clock is already
// the student's own, and forcing Tashkent would show the wrong time to the
// one person it should be right for - a student sitting the SAT abroad.

export const TASHKENT = "Asia/Tashkent";

/** e.g. "6 Sep, 14:32" - a date and time in the student's own timezone. */
export function formatTashkentDateTime(iso: string, locale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TASHKENT,
  }).format(new Date(iso));
}

/** e.g. "6 Sep" - a calendar day in the student's own timezone. */
export function formatTashkentDate(iso: string, locale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: TASHKENT,
  }).format(new Date(iso));
}

// THE EXCEPTION TO THE NOTE ABOVE, and it is a narrow one.
//
// The rule "client components use the device clock" holds for anything that is
// the STUDENT'S OWN timeline - their countdown, their performance history. It
// breaks down for a SHARED ROOM.
//
// CommunityChat and the support thread are client components that are also
// SERVER-RENDERED (no ssr:false, no dynamic import), so the Netlify function
// produces the first HTML in UTC and the phone re-renders it in Tashkent five
// hours later. That is not just a wrong number for one paint. Day grouping is
// derived from the same dates, so a message posted between 00:00 and 05:00
// Tashkent falls on the previous UTC day and the two trees disagree about how
// many separator rows exist - a STRUCTURAL hydration mismatch, which React
// resolves by throwing the server HTML away and rebuilding the whole
// scrollback on the client. On the cheap Android phones this product is built
// for, that is the worst possible thing to do to a hundred-message room.
//
// Pinning both passes to Tashkent removes the mismatch outright, and for a
// shared room it is also the more correct answer: everyone in the room should
// see the same day separators, and the room is an Uzbek one. A student abroad
// sees Tashkent time in the community, which is the room's time, while their
// own countdown and performance stay on their device clock.

/** e.g. "2:32 PM" - the clock alone, for a shared room's message rows. */
export function formatTashkentClock(iso: string, locale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: TASHKENT,
  }).format(new Date(iso));
}

/**
 * A stable calendar-day key, e.g. "2026-09-07". Server and client compute the
 * same string for the same instant, which is what keeps day separators from
 * becoming a structural hydration mismatch.
 */
export function tashkentDayKey(iso: string): string {
  // en-CA formats as YYYY-MM-DD, which sorts and compares as a plain string.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TASHKENT }).format(new Date(iso));
}

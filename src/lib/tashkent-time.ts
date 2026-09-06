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

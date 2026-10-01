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

// EACH FORMATTER IS BUILT ONCE, NOT ONCE PER CALL.
//
// Building an Intl.DateTimeFormat is the expensive part - it resolves the
// locale and loads the timezone's rules - and formatting with one afterwards
// is cheap. These helpers used to build a fresh one on every call, and the
// Community room calls them three times per message on every render (a clock
// and two day keys). A hundred-message room was ~300 constructions, measured
// at 30-100 ms on a desktop and several times that on the phones this product
// is built for: on every letter typed into the composer, every poll that
// changed something, and once more during hydration. The support thread and
// the admin lists paid the same per row.
//
// A built formatter holds no state between calls, so one per kind and locale
// is safe to share - across requests on the server, across renders on the
// phone - and it prints byte-for-byte what a fresh one would. That last part
// is load-bearing: the server's HTML and the phone's first render must agree
// (see the note on shared rooms below). tests/community-tashkent-time.test.ts
// pins both the identical output and the build-once.
//
// Keyed by locale as well as kind, because two screens pass "en-GB". The
// locales are only ever ones this codebase writes, never anything a student
// typed, so the map stays a handful of entries.
type FormatterKind = "dateTime" | "date" | "clock" | "dayKey";

const OPTIONS: Record<FormatterKind, Intl.DateTimeFormatOptions> = {
  dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TASHKENT },
  date: { month: "short", day: "numeric", timeZone: TASHKENT },
  clock: { hour: "numeric", minute: "2-digit", timeZone: TASHKENT },
  dayKey: { timeZone: TASHKENT },
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(kind: FormatterKind, locale: string): Intl.DateTimeFormat {
  const key = `${kind} ${locale}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, OPTIONS[kind]);
    formatters.set(key, formatter);
  }
  return formatter;
}

/** e.g. "6 Sep, 14:32" - a date and time in the student's own timezone. */
export function formatTashkentDateTime(iso: string, locale = "en-US"): string {
  return formatterFor("dateTime", locale).format(new Date(iso));
}

/** e.g. "6 Sep" - a calendar day in the student's own timezone. */
export function formatTashkentDate(iso: string, locale = "en-US"): string {
  return formatterFor("date", locale).format(new Date(iso));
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
  return formatterFor("clock", locale).format(new Date(iso));
}

/**
 * A stable calendar-day key, e.g. "2026-09-07". Server and client compute the
 * same string for the same instant, which is what keeps day separators from
 * becoming a structural hydration mismatch.
 */
export function tashkentDayKey(iso: string): string {
  // en-CA formats as YYYY-MM-DD, which sorts and compares as a plain string.
  return formatterFor("dayKey", "en-CA").format(new Date(iso));
}

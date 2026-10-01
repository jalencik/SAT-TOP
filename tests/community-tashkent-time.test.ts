import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  TASHKENT,
  formatTashkentClock,
  formatTashkentDate,
  formatTashkentDateTime,
  tashkentDayKey,
} from "@/lib/tashkent-time";

// THE COMMUNITY ROOM FORMATTED ITS DATES BY BUILDING A FORMATTER PER CALL.
//
// Every keystroke in the Community composer re-rendered the whole room, and
// every row called these helpers three times: twice for the day comparison,
// once for the clock. Each call constructed a fresh Intl.DateTimeFormat, which
// is the expensive part (it resolves the locale and loads the zone's rules).
// A hundred-message room was ~300 constructions per render, measured at
// 30-100 ms on a desktop - several times that on the cheap Android phones
// this product is built for, on every letter typed.
//
// The fix caches the formatters. These tests pin the two halves of that:
//
//   1. the output is BYTE-IDENTICAL to a freshly built formatter's. The server
//      renders the room's first HTML and the phone hydrates it; if the two
//      ever produce different text, React throws the server HTML away and
//      rebuilds a hundred rows on the client (see src/lib/tashkent-time.ts).
//   2. calling a helper a hundred times builds at most one formatter per
//      locale - the regression is a quiet return to per-call construction,
//      which no other test would notice.
//
// src/lib/tashkent-time.ts is a plain module, so it is imported and run here
// rather than read as text.

// The options each helper used before the cache, copied here as the reference
// the cached versions must match character for character. Built by this file,
// never borrowed from the module, so a cache that held the wrong options could
// not also be the thing it is checked against.
const OPTIONS = {
  dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Tashkent" },
  date: { month: "short", day: "numeric", timeZone: "Asia/Tashkent" },
  clock: { hour: "numeric", minute: "2-digit", timeZone: "Asia/Tashkent" },
  dayKey: { timeZone: "Asia/Tashkent" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

// One reference formatter per kind and locale. Building a fresh one for each
// of the ~20,000 comparisons below gives the same strings and takes twenty
// seconds; this is the same check in under one.
const built = new Map<string, Intl.DateTimeFormat>();
function fresh(kind: keyof typeof OPTIONS, locale: string): Intl.DateTimeFormat {
  const key = `${kind} ${locale}`;
  let f = built.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, OPTIONS[kind]);
    built.set(key, f);
  }
  return f;
}

const reference = {
  dateTime: (iso: string, locale = "en-US") => fresh("dateTime", locale).format(new Date(iso)),
  date: (iso: string, locale = "en-US") => fresh("date", locale).format(new Date(iso)),
  clock: (iso: string, locale = "en-US") => fresh("clock", locale).format(new Date(iso)),
  dayKey: (iso: string) => fresh("dayKey", "en-CA").format(new Date(iso)),
};

// The instants that matter most, by name: Tashkent midnight is 19:00 UTC, so
// the five hours either side of it are where a UTC formatter and a Tashkent
// one disagree about the day.
const EDGES = [
  "2026-09-06T18:59:59.999Z", // 23:59 Tashkent, still the 6th
  "2026-09-06T19:00:00.000Z", // 00:00 Tashkent, already the 7th
  "2026-09-06T23:59:00.000Z", // 04:59 Tashkent - the UTC day still says the 6th
  "2026-09-07T09:32:00.000Z", // 14:32, the doc comment's own example
  "2026-12-31T19:00:00.000Z", // New Year in Tashkent, still 31 Dec in UTC
  "2028-02-28T19:00:00.000Z", // a leap day
  "2026-09-07T14:32:00+05:00", // an offset ISO string, not just Z
  "2026-09-07T00:05:00Z", // no milliseconds
];

// Plus a sweep: an odd step (7h13m) walks through every hour of the day and
// every day of the week across two calendar years.
const SWEEP: string[] = [];
for (let t = Date.UTC(2025, 11, 30); t < Date.UTC(2028, 0, 2); t += (7 * 60 + 13) * 60 * 1000) {
  SWEEP.push(new Date(t).toISOString());
}
const INSTANTS = [...EDGES, ...SWEEP];

describe("the cached Tashkent formatters print exactly what fresh ones did", () => {
  test("the zone is still Asia/Tashkent", () => {
    assert.equal(TASHKENT, "Asia/Tashkent");
  });

  test("formatTashkentDateTime, default locale and both locales the app passes", () => {
    for (const iso of INSTANTS) {
      assert.equal(formatTashkentDateTime(iso), reference.dateTime(iso), iso);
      assert.equal(formatTashkentDateTime(iso, "en-US"), reference.dateTime(iso, "en-US"), iso);
      assert.equal(formatTashkentDateTime(iso, "en-GB"), reference.dateTime(iso, "en-GB"), iso);
    }
  });

  test("formatTashkentDate", () => {
    for (const iso of INSTANTS) {
      assert.equal(formatTashkentDate(iso), reference.date(iso), iso);
      assert.equal(formatTashkentDate(iso, "en-GB"), reference.date(iso, "en-GB"), iso);
    }
  });

  test("formatTashkentClock", () => {
    for (const iso of INSTANTS) {
      assert.equal(formatTashkentClock(iso), reference.clock(iso), iso);
      assert.equal(formatTashkentClock(iso, "en-GB"), reference.clock(iso, "en-GB"), iso);
    }
  });

  test("tashkentDayKey", () => {
    for (const iso of INSTANTS) {
      assert.equal(tashkentDayKey(iso), reference.dayKey(iso), iso);
    }
    // The property day separators depend on, stated directly.
    assert.equal(tashkentDayKey("2026-09-06T18:59:59.999Z"), "2026-09-06");
    assert.equal(tashkentDayKey("2026-09-06T19:00:00.000Z"), "2026-09-07");
  });

  test("a cache shared between locales never hands one locale's formatter to another", () => {
    // en-GB and en-US print the same instant differently ("7 Sep" against
    // "Sep 7"). A cache keyed on the kind of formatter but not the locale
    // would return whichever was asked for first, to everyone after it.
    const iso = "2026-09-07T09:32:00.000Z";
    assert.notEqual(reference.date(iso, "en-GB"), reference.date(iso, "en-US"), "the probe needs two different outputs");
    for (const order of [
      ["en-GB", "en-US", "en-GB"],
      ["en-US", "en-GB", "en-US"],
    ]) {
      for (const locale of order) {
        assert.equal(formatTashkentDate(iso, locale), reference.date(iso, locale), locale);
        assert.equal(formatTashkentDateTime(iso, locale), reference.dateTime(iso, locale), locale);
        assert.equal(formatTashkentClock(iso, locale), reference.clock(iso, locale), locale);
      }
    }
  });

  test("an invalid date still throws, as it did before", () => {
    // Intl's format(Invalid Date) throws a RangeError. Callers were written
    // against that; a cache must not turn it into a silent wrong string.
    assert.throws(() => formatTashkentClock("not a date"), RangeError);
    assert.throws(() => tashkentDayKey("not a date"), RangeError);
  });
});

// Counts the formatters built while `run` executes, by swapping a counting
// proxy in for the global constructor and restoring it afterwards.
function formattersBuiltDuring(run: () => void): number {
  const real = Intl.DateTimeFormat;
  let built = 0;
  const counting = new Proxy(real, {
    construct(target, args) {
      built += 1;
      return Reflect.construct(target, args);
    },
    apply(target, thisArg, args) {
      built += 1;
      return Reflect.apply(target, thisArg, args);
    },
  });
  Object.defineProperty(Intl, "DateTimeFormat", { value: counting, writable: true, configurable: true });
  try {
    run();
  } finally {
    Object.defineProperty(Intl, "DateTimeFormat", { value: real, writable: true, configurable: true });
  }
  return built;
}

describe("a hundred rows do not build a hundred formatters", () => {
  // One iso per row of a full Community page (MESSAGE_PAGE_SIZE is 100).
  const rows = SWEEP.slice(0, 100);

  test("the probe itself can see a construction", () => {
    // A spy that silently counts nothing would pass every test below for ever.
    assert.equal(formattersBuiltDuring(() => void new Intl.DateTimeFormat("en-US", OPTIONS.clock)), 1);
  });

  test("the room's own calls: a clock and two day keys per row", () => {
    const built = formattersBuiltDuring(() => {
      for (let i = 0; i < rows.length; i++) {
        formatTashkentClock(rows[i]);
        if (i > 0) void (tashkentDayKey(rows[i - 1]) === tashkentDayKey(rows[i]));
      }
    });
    // At most one per kind: zero if an earlier test already built them.
    assert.ok(built <= 2, `${built} formatters built for ${rows.length} rows - they are being built per call again`);
  });

  test("the support thread and admin screens: date-time and date, in both locales", () => {
    const built = formattersBuiltDuring(() => {
      for (const iso of rows) {
        formatTashkentDateTime(iso);
        formatTashkentDateTime(iso, "en-GB");
        formatTashkentDate(iso);
        formatTashkentDate(iso, "en-GB");
      }
    });
    assert.ok(built <= 4, `${built} formatters built for ${rows.length} rows - they are being built per call again`);
  });
});

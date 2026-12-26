// KEYED BY THE ENGLISH LINE. t("Next") looks "Next" up in the Uzbek table and
// falls back to the English line itself, so a line nobody has translated yet
// still reads, in English, instead of showing a key like "nav.next".
//
// Lines with a moving part use {name} slots:
//   t("{n} questions left", { n: 5 })      ->  "5 ta savol qoldi"
// A slot key also matches a line that was already filled in, so a string built
// elsewhere (a helper in src/lib that returns `${n} questions left`) can be
// passed in as it is: t(text) finds the "{n} questions left" entry, takes the
// 5 out of the English and puts it into the Uzbek.
//
// scripts/check-uz.ts (and tests/uz-translations.test.ts) list every t("...")
// in the app and fail when one has no Uzbek line.
import type { Locale } from "./locale";
import { UZ } from "./uz";

export type TVars = Record<string, string | number>;
export type T = (english: string, vars?: TVars) => string;

const SLOT = /\{(\w+)\}/g;

// Slots that only ever hold a number. When a filled-in English line is matched
// back to its entry, these must match digits, so a wide entry like
// "{n} questions" cannot quietly swallow an unrelated line such as
// "Report these questions".
const NUMBER_SLOTS = new Set([
  "n", "total", "correct", "position", "count", "answered", "from", "to",
  "percent", "score", "index", "done", "wrong", "missed", "minutes", "days",
  "low", "high", "rwLow", "rwHigh", "mathLow", "mathHigh", "mb", "left",
  "target", "shown", "remaining", "a", "b", "x",
]);

function fill(template: string, vars: TVars | undefined): string {
  if (!vars) return template;
  return template.replace(SLOT, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Pattern = { regex: RegExp; names: string[]; uz: string; literalLength: number };

let patterns: Pattern[] | null = null;

function slotPatterns(): Pattern[] {
  if (patterns) return patterns;
  const built: Pattern[] = [];
  for (const [english, uz] of Object.entries(UZ)) {
    if (!english.includes("{")) continue;
    const names: string[] = [];
    let source = "";
    let last = 0;
    for (const match of english.matchAll(SLOT)) {
      source += escapeRegExp(english.slice(last, match.index));
      source += NUMBER_SLOTS.has(match[1]) ? "(\\d[\\d.,]*%?)" : "([\\s\\S]+?)";
      names.push(match[1]);
      last = (match.index ?? 0) + match[0].length;
    }
    if (names.length === 0) continue;
    source += escapeRegExp(english.slice(last));
    built.push({
      regex: new RegExp(`^${source}$`),
      names,
      uz,
      literalLength: english.replace(SLOT, "").length,
    });
  }
  // The most specific line wins: "{n} questions left" before "{text}".
  built.sort((a, b) => b.literalLength - a.literalLength);
  patterns = built;
  return built;
}

export function translate(locale: Locale, english: string, vars?: TVars): string {
  if (locale !== "uz" || !english) return fill(english, vars);
  const direct = UZ[english];
  if (direct !== undefined) return fill(direct, vars);
  const trimmed = english.trim();
  if (trimmed !== english && UZ[trimmed] !== undefined) {
    return english.replace(trimmed, fill(UZ[trimmed], vars));
  }
  for (const pattern of slotPatterns()) {
    const match = pattern.regex.exec(english);
    if (!match) continue;
    const found: TVars = {};
    pattern.names.forEach((name, i) => {
      found[name] = match[i + 1];
    });
    return fill(pattern.uz, { ...found, ...vars });
  }
  return fill(english, vars);
}

/** True when the line has an Uzbek entry of its own, not found by slots. */
export function hasExactUzbek(english: string): boolean {
  return UZ[english] !== undefined || UZ[english.trim()] !== undefined;
}

/** True when the line has an Uzbek entry, exact or by slots. */
export function hasUzbek(english: string): boolean {
  if (UZ[english] !== undefined || UZ[english.trim()] !== undefined) return true;
  return slotPatterns().some((p) => p.regex.test(english));
}

export function makeT(locale: Locale): T {
  return (english, vars) => translate(locale, english, vars);
}

const UZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];
const EN_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const EN_MONTHS_SHORT = EN_MONTHS.map((m) => m.slice(0, 3));

/**
 * A calendar date in the student's language: "12 March 2027" / "12-mart 2027".
 * Browsers disagree on whether they ship Uzbek month names, so they are
 * written out here instead of asking Intl.
 */
export function formatDay(
  locale: Locale,
  date: Date,
  opts: { year?: boolean; short?: boolean; timeZone?: string } = {}
): string {
  const { year = true, short = false, timeZone = "Asia/Tashkent" } = opts;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const d = get("day");
  const m = get("month") - 1;
  const y = get("year");
  if (locale === "uz") {
    return `${d}-${UZ_MONTHS[m]}${year ? ` ${y}` : ""}`;
  }
  const month = short ? EN_MONTHS_SHORT[m] : EN_MONTHS[m];
  return `${month} ${d}${year ? `, ${y}` : ""}`;
}

/** The month name alone, for code that builds its own date line. */
export function monthName(locale: Locale, monthIndex: number, short = false): string {
  if (locale === "uz") return UZ_MONTHS[monthIndex];
  return short ? EN_MONTHS_SHORT[monthIndex] : EN_MONTHS[monthIndex];
}

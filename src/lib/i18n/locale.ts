// The signed-in app speaks English or Uzbek (Latin script). The choice lives in
// one cookie so the server renders the right language on the first paint, and
// it stays on the device for a year. English is the default: a missing or odd
// value never breaks a page, it just shows English.
export type Locale = "en" | "uz";

export const LOCALE_COOKIE = "sattop_lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function parseLocale(value: string | null | undefined): Locale {
  return value === "uz" ? "uz" : "en";
}

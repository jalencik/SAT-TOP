// THE CONTRACT THE BOOK-A-LESSON PAGE CODES AGAINST, AND THE ONLY PART OF THIS
// FEATURE A BROWSER BUNDLE IS ALLOWED TO REACH.
//
// WHY THIS FILE HOLDS NO DATABASE CODE, which is the thing to understand
// before editing it. src/components/landing/LessonSignupForm.tsx is a client
// component, and Next replaces a "use server" export with an RPC stub in the
// browser bundle - but it can only do that for a "use server" export. Anything
// else taken out of a module drags that whole module, and everything behind
// it, into the browser graph. Behind the action sit the service-role Supabase
// key and the staff role check. So the split is:
//
//   this file                      plain values and pure functions, safe to
//                                  import from anywhere, imports nothing
//                                  server-only;
//   ./lesson-signups-action.ts     "use server" - the endpoint, the rate
//                                  limit, the write, and the staff reads.
//
// AND WHY IT IS A RE-EXPORT RATHER THAN ONE FILE. Two Next rules meet here and
// only one arrangement survives both. A file with a top-level "use server" may
// export ONLY async functions, so ENGLISH_LEVELS cannot live in the action
// module (the same wall that put src/lib/support-topics.ts next to
// src/lib/support.ts, and src/lib/community-constants.ts next to
// src/lib/community.ts). And an inline directive -
//
//     export async function submitLessonSignup(...) { "use server"; ... }
//
// - in a module a client component imports fails the production build outright:
// "It is not allowed to define inline 'use server' annotated Server Actions in
// Client Components." That is measured, not assumed; it was the shape this
// file was first written in, and `npm run build` refused it under Turbopack.
// A plain module that re-exports an action from a "use server" module builds
// under both Turbopack and webpack, with `server-only` behind it and no part
// of it reaching the browser. tests/lesson-signups.test.ts pins all three
// facts so this cannot be quietly rearranged back.
//
// THE VALIDATORS ARE HERE, not in the action, for one reason: here they can be
// run by a test. A public endpoint's validation is the only thing standing
// between a stranger and a table of children's names, and source-text
// assertions about it would prove nothing.

export { submitLessonSignup } from "@/lib/lesson-signups-action";

// A PAGE OF SIGN-UPS, NEVER THE WHOLE TABLE. This list only ever grows -
// nothing deletes from it and nothing archives it - so "show the sign-ups" has
// no ceiling of its own. Fifty rows is about four screens on the phone the
// owner reads this on.
//
// IT LIVES HERE AND NOT IN THE ACTION for the same reason ENGLISH_LEVELS does,
// and the reason is worth stating because it cost a working form: a "use
// server" module may export ONLY async functions. A single `export const` in
// one makes the bundler discard the ENTIRE module - not just that line - and
// every import from it then reads "the module has no exports at all". The page
// still type-checks, still lints and still builds; it simply never reaches the
// server. tests/lesson-signups.test.ts pins this so it cannot come back.
export const SIGNUPS_PER_PAGE = 50;

// ---------------------------------------------------------------------------
// The six levels
// ---------------------------------------------------------------------------

// Offered easiest-first. src/lib/lesson-signup-content.ts pins LEVEL_ORDER
// equal to this, because a page that renders a seventh option would be a form
// that cannot be submitted, and the column's CHECK constraint pins it a third
// time in Postgres.
export const ENGLISH_LEVELS = [
  "beginner",
  "elementary",
  "intermediate",
  "upper_intermediate",
  "advanced",
  "not_sure",
] as const;

export type EnglishLevel = (typeof ENGLISH_LEVELS)[number];

// What the ADMIN screen prints. The stored value is a database value -
// "upper_intermediate" is not something to show the person reading this on his
// phone, and "not_sure" least of all, because the honest version of it is a
// sentence and not a code.
export const ENGLISH_LEVEL_LABELS: Record<EnglishLevel, string> = {
  beginner: "Beginner",
  elementary: "Elementary",
  intermediate: "Intermediate",
  upper_intermediate: "Upper intermediate",
  advanced: "Advanced",
  not_sure: "Not sure yet",
};

export type LessonSignupInput = {
  fullName: string;
  phone: string;
  telegram?: string;
  englishLevel: EnglishLevel;
  mentorSlug?: string;
  locale: "en" | "uz";
};

export type LessonSignupResult = { ok: true } | { ok: false; error: string };

/**
 * Is this one of the six?
 *
 * Written as a type guard over `unknown` on purpose. The action receives
 * whatever was posted to it, which TypeScript will happily believe is an
 * EnglishLevel because the caller said so in a type annotation - and a type
 * annotation is a claim about a form, not about an HTTP request.
 */
export function isEnglishLevel(value: unknown): value is EnglishLevel {
  return typeof value === "string" && (ENGLISH_LEVELS as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Every validator answers in this shape.
 *
 * `reason` NEVER reaches the person submitting - see the note on refusals in
 * lesson-signups-action.ts - it goes to the server log, so that the one person
 * who can fix a form nobody can submit can find out why.
 */
export type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

const MIN_NAME_CHARS = 2;
export const MAX_NAME_CHARS = 80;

/**
 * A name, or a refusal.
 *
 * Line breaks are collapsed rather than refused. The name is printed on the
 * admin screen and is the obvious field to one day put in an email subject,
 * which is where header injection starts; a student with a stray newline from
 * a pasted contact card should not lose their place over it.
 */
export function cleanFullName(raw: unknown): Checked<string> {
  if (typeof raw !== "string") return { ok: false, reason: "name was not text" };
  const value = raw.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (value.length < MIN_NAME_CHARS) return { ok: false, reason: "name too short" };
  if (value.length > MAX_NAME_CHARS) return { ok: false, reason: "name too long" };
  // Unicode-aware, because "G'ulom O'rinov" and "Шахзод" are names and
  // /[a-z]/i would have quietly refused half this audience. What it stops is
  // "12345678" and "!!!!" - a script filling a box, not a person.
  if (!/\p{L}/u.test(value)) return { ok: false, reason: "name has no letters in it" };
  return { ok: true, value };
}

// Every two-digit code a real number in Uzbekistan can begin with: the mobile
// operators first, then the regional codes, which are still a way to reach a
// family. Deliberately generous - refusing a real student's real number is a
// lost customer, while accepting an invented one costs the owner one wasted
// call - but not so generous as to accept "00" or "11", which are nobody.
const UZBEK_CODES = new Set([
  // mobile
  "20", "33", "50", "55", "77", "88", "90", "91", "93", "94", "95", "97", "98", "99",
  // regional
  "61", "62", "63", "64", "65", "66", "67", "69",
  "70", "71", "72", "73", "74", "75", "76", "78", "79",
]);

/**
 * A number in the one shape this app stores: "+998" and nine digits.
 *
 * Students paste from Telegram contact cards, so "+998 90 123 45 67",
 * "998901234567", "(90) 123-45-67" and a bare "901234567" all have to arrive
 * at the same string - the admin screen builds a tel: link straight out of it,
 * and a number stored any other way is a number the owner cannot tap.
 */
export function cleanPhone(raw: unknown): Checked<string> {
  if (typeof raw !== "string") return { ok: false, reason: "phone was not text" };
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, reason: "phone was empty" };
  if (trimmed.length > 40) return { ok: false, reason: "phone too long to be a phone" };
  // Punctuation a person writes in a phone number, and nothing else. A letter
  // in here is not a typo to be stripped: "90a1234567" is a probe, and
  // silently turning it into a number would mean storing something nobody
  // typed.
  if (!/^[\d\s+().-]+$/.test(trimmed)) return { ok: false, reason: "phone had letters in it" };

  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("00998")) digits = digits.slice(5);
  else if (digits.length === 12 && digits.startsWith("998")) digits = digits.slice(3);

  if (digits.length !== 9) return { ok: false, reason: "phone was not nine digits" };
  if (!UZBEK_CODES.has(digits.slice(0, 2))) {
    return { ok: false, reason: "phone does not start with a code anybody is reachable on" };
  }
  return { ok: true, value: `+998${digits}` };
}

/**
 * A Telegram handle without its @, or nothing at all.
 *
 * Optional, so blank is a success carrying null - a student who does not use
 * Telegram must not be refused. What IS refused is anything that could not be
 * a Telegram account, because the admin screen turns this into a link the
 * owner clicks: a handle that is really a URL is that link pointed elsewhere.
 * Telegram's own rule for a public username is 5-32 of [A-Za-z0-9_].
 */
export function cleanTelegram(raw: unknown): Checked<string | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, reason: "telegram was not text" };
  const handle = raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^(?:t|telegram)\.me\//i, "")
    .replace(/^@/, "")
    .trim();
  if (handle.length === 0) return { ok: true, value: null };
  if (!/^[A-Za-z0-9_]{5,32}$/.test(handle)) {
    return { ok: false, reason: "telegram is not a username Telegram would issue" };
  }
  return { ok: true, value: handle };
}

/** The one link a stored handle can ever become. */
export function telegramLink(handle: string): string {
  return `https://t.me/${handle}`;
}

/**
 * Which teacher's button they came in through, or null.
 *
 * NEVER REFUSES, and that is the whole point. This is attribution; the booking
 * is the name and the number. A shared link with a mangled address, a teacher
 * who has since been taken off the site, somebody editing the query string out
 * of curiosity - none of that may cost a student their place in the owner's
 * list. Anything that is not a plain published-teacher address is simply
 * dropped.
 */
export function cleanMentorSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (value.length === 0 || value.length > 60) return null;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : null;
}

/** Which language they read the page in. Also never refuses; see above. */
export function cleanLocale(raw: unknown): "en" | "uz" {
  return raw === "uz" ? "uz" : "en";
}

/**
 * A stored teacher address, written the way a person would say it.
 *
 * The admin screen looks the teacher up in the published list first and prints
 * their real name. This is the fallback for a teacher who has since been taken
 * off the site: "ulugbek-nishonov" becomes "Ulugbek Nishonov", which is a name
 * the owner recognises, rather than an address he has no use for.
 */
export function prettyMentorName(slug: string | null): string | null {
  if (!slug) return null;
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

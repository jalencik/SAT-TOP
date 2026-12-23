"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  cleanFullName,
  cleanLocale,
  cleanMentorSlug,
  cleanPhone,
  cleanTelegram,
  isEnglishLevel,
  SIGNUPS_PER_PAGE,
  type EnglishLevel,
  type LessonSignupInput,
  type LessonSignupResult,
} from "@/lib/lesson-signups";

// THE ONE PUBLIC WRITE ENDPOINT IN THIS APPLICATION.
//
// Everything else that writes to Postgres begins with getCurrentUserId(),
// which throws when nobody is signed in. This does not and cannot: the whole
// point of the book-a-lesson form is that somebody who has never had an
// account can leave their name and number. So CLAUDE.md non-negotiable #3 -
// "every DB read of user data filters by the signed-in user's id" - has
// nothing to bite on here, and the three problems it normally solves have to
// be solved separately. This file is those three answers.
//
// 1. WHAT THE RATE LIMIT COUNTS AGAINST. See THREE BUCKETS below.
// 2. WHAT IS TRUSTED: nothing. Every field is re-checked by the validators in
//    src/lib/lesson-signups.ts, which are pure and unit-tested, and then by
//    the column CHECK constraints in migration 20260919170000. The page's own
//    checks are a courtesy to a student typing; a public endpoint is spoken to
//    by scripts, not by forms.
// 3. WHAT COMES BACK: see ONE REFUSAL below.
//
// WHY THE STAFF GUARD IS IMPORTED LATE, near the bottom. requireStaffAdmin
// reaches Clerk, and Clerk cannot be loaded under `node --conditions=
// react-server`, which is how this repo's tests run. src/lib/lesson-signups.ts
// re-exports submitLessonSignup from here, so a Clerk import at the top of
// this file would make the CONTRACT module unimportable - and both
// tests/lesson-signups.test.ts and tests/lesson-signup.test.ts import it to
// pin the very contract the book-a-lesson page is built against. Deferring it
// costs nothing (it is awaited either way) and is the same idiom
// src/instrumentation.ts already uses, for the same class of reason.

// ---------------------------------------------------------------------------
// THREE BUCKETS, because there is no user id and no single key is sound alone
// ---------------------------------------------------------------------------
//
// claim_rate_limit_slot (migration 20260908140000) keys on a Clerk user id.
// There isn't one. Its `user_id` column is plain text, so the question is
// really "what is the scarce thing worth protecting, and what can a sender not
// trivially change about themselves?" Three answers, none sufficient alone:
//
//   THE SENDER'S ADDRESS - the only thing about a request the sender does not
//   choose. It comes from x-nf-client-connection-ip, which Netlify sets on the
//   connection it terminated; x-forwarded-for is only a fallback and IS
//   forgeable, so a forger can rotate their own bucket - which the global
//   bucket then catches. Set for a CLASS and not for a person: Uzbek mobile
//   carriers put thousands of subscribers behind one address, so a whole
//   school can share it, and a strict per-address ceiling would lock out a
//   classroom to stop one person.
//
//   THE NUMBER BEING CLAIMED - the normalised phone this server produced, not
//   anything the caller typed. This is what bounds the same number being
//   submitted over and over from many addresses. It is the tightest of the
//   three because a real person has no reason to book twice in an hour.
//
//   EVERYTHING AT ONCE - one shared bucket. This is what is left when an
//   attacker rotates both of the above, which a botnet does by definition. It
//   can also refuse real students on a very good day for this business, so
//   whoever meets it is told the truth, that many people are booking right
//   now, and gets in a minute later.
//
// ALL THREE FAIL CLOSED. An unreadable claim is not permission to write. The
// cost of failing closed is one honest booking asked to try again; the cost of
// failing open on a public endpoint is a table nobody can read and a phone
// bill nobody can explain.
//
// NOTHING IS STORED IN THE CLEAR. Both keys are hashed before they are used,
// so rate_limit_slots does not quietly become a second copy of every caller's
// address and every child's phone number. This does not have to resist an
// attacker who already holds the service-role key - such an attacker can read
// lesson_signups itself - it has to stop one table's data leaking into another
// table that was never declared to hold it.

// Thirty students who press in the same minute are all in the list after three.
// And one address stays at half of what the whole site takes in a minute, and
// under a third of what it takes in a day, so it can never lock out the rest.
const ADDRESS_SPACING_SECS = 60;
const MAX_PER_ADDRESS_IN_SPACING = 10;
const MAX_PER_ADDRESS_PER_DAY = 150;

const PHONE_SPACING_SECS = 60 * 60;
const MAX_PER_PHONE_IN_SPACING = 1;
const MAX_PER_PHONE_PER_DAY = 3;

const EVERYONE_SPACING_SECS = 60;
const MAX_EVERYONE_IN_SPACING = 20;
const MAX_EVERYONE_PER_DAY = 500;

const DAY_SECS = 24 * 60 * 60;

// ---------------------------------------------------------------------------
// ONE REFUSAL, whatever went wrong, and one for "too many at once"
// ---------------------------------------------------------------------------
//
// Every failure returns this exact object, and that is two decisions at once.
//
// IT IS NOT AN ORACLE. A message that varies with the reason answers questions
// the sender has no right to ask - above all "is this number already one of
// your students?", which is a child's phone number confirmed to a stranger.
// With one refusal, a bad number, a bad level and a dead database are
// indistinguishable from outside.
//
// THE EMPTY STRING IS THE CONTRACT, not laziness. The book-a-lesson page is
// bilingual, and src/lib/lesson-signup-content.ts carries failureTitle,
// failureBody and failureTelegramCta in both languages. An English sentence
// returned from here would be shown to a fifteen-year-old reading the page in
// Uzbek. Empty means "no sentence of mine to show" and the page prints its own
// written failure, in the language the student chose, with a Telegram fallback
// under it - which is a better outcome than any sentence this file could send.
//
// BUSY IS THE ONE THING SAID APART. A class that pressed together used to read
// that its connection was bad. Both ceilings behind BUSY are claimed before the
// number is looked at, so it can say nothing about any number - keep it so.
//
// The real reason goes to the server log, where the one person who can fix a
// form nobody can submit will find it. The phone number never does.
const REFUSED: LessonSignupResult = { ok: false, error: "" };
const BUSY: LessonSignupResult = { ok: false, error: "", busy: true };

/** A key, never the thing itself. */
function hashed(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/**
 * Who is asking, as a key.
 *
 * x-nf-client-connection-ip is set by Netlify on the connection it terminated
 * and cannot be forged by the client. x-forwarded-for can be, so it is only a
 * fallback, and a forger buys themselves nothing but their own bucket.
 *
 * When there is no address at all - a header read that throws outside a
 * request scope, a platform that stops sending one - every such caller shares
 * ONE bucket rather than escaping the limit. That is the direction to fail in:
 * stricter than intended, never looser.
 */
async function addressKey(): Promise<string> {
  try {
    const head = await headers();
    const address =
      head.get("x-nf-client-connection-ip")?.trim() ||
      head.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      head.get("x-real-ip")?.trim() ||
      "";
    if (address) return hashed(address);
    console.warn("[lesson-signups] no caller address on the request; sharing one ceiling");
  } catch (error) {
    console.warn("[lesson-signups] could not read the caller's address:", error);
  }
  return "no-address";
}

type ClaimOutcome = "granted" | "refused" | "broken";

/**
 * One atomic claim against one bucket.
 *
 * Both windows in a single call, exactly as migration 20260908140000 requires:
 * claiming them separately would let a request already refused by the daily
 * ceiling consume the spacing slot on its way past, so one action would
 * produce two different refusals.
 */
async function claimSlot(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  kind: string,
  key: string,
  shortWindowSecs: number,
  maxInShort: number,
  maxInDay: number,
): Promise<ClaimOutcome> {
  const { data, error } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: key,
    p_kind: kind,
    p_short_window_secs: shortWindowSecs,
    p_max_in_short: maxInShort,
    p_day_window_secs: DAY_SECS,
    p_max_in_day: maxInDay,
  });
  if (error) {
    console.error(`[lesson-signups] could not claim a ${kind} slot:`, error);
    return "broken";
  }
  return data === true ? "granted" : "refused";
}

/**
 * The book-a-lesson form's one endpoint. Public and unauthenticated.
 *
 * Returns ok only when a booking is in the table: the one it has just written,
 * or the one this number already has - see the note at that branch. It returns
 * BUSY when too many people press at once and REFUSED for everything else, and
 * REFUSED says nothing about which everything else it was.
 */
export async function submitLessonSignup(input: LessonSignupInput): Promise<LessonSignupResult> {
  // VALIDATION FIRST, BEFORE ANY SLOT IS CLAIMED. A malformed body costs
  // nothing to refuse, and refusing it after a claim would let a script burn
  // through a real student's ceiling with garbage that was never going to be
  // written anyway.
  const name = cleanFullName(input?.fullName);
  if (!name.ok) {
    console.warn(`[lesson-signups] refused: ${name.reason}`);
    return REFUSED;
  }
  const number = cleanPhone(input?.phone);
  if (!number.ok) {
    console.warn(`[lesson-signups] refused: ${number.reason}`);
    return REFUSED;
  }
  // AN OPTIONAL BOX NEVER COSTS A BOOKING. Students write their name or their
  // number into it. The column takes nothing but a username, so anything else
  // is left out, and the mentor calls: the number is the booking.
  const telegram = cleanTelegram(input?.telegram);
  if (!telegram.ok) console.warn(`[lesson-signups] left out: ${telegram.reason}`);
  // Checked against the closed set rather than against a string, because the
  // column's CHECK constraint would otherwise turn a typo into a lost booking:
  // a constraint violation rejects the whole row, so the student would be told
  // their booking failed rather than that one answer was unreadable.
  const level: unknown = input?.englishLevel;
  if (!isEnglishLevel(level)) {
    console.warn("[lesson-signups] refused: english level was not one of the six");
    return REFUSED;
  }
  // Neither of these can refuse a booking - see the notes on them. Where a
  // student came from is worth knowing and is never worth losing them over.
  const mentorSlug = cleanMentorSlug(input?.mentorSlug);
  const locale = cleanLocale(input?.locale);

  const supabase = createServerSupabaseClient();

  const address = await claimSlot(
    supabase,
    "lesson_signup_ip",
    await addressKey(),
    ADDRESS_SPACING_SECS,
    MAX_PER_ADDRESS_IN_SPACING,
    MAX_PER_ADDRESS_PER_DAY,
  );
  if (address === "broken") return REFUSED;
  if (address === "refused") {
    console.warn("[lesson-signups] refused: this address is going too fast");
    return BUSY;
  }

  const everyone = await claimSlot(
    supabase,
    "lesson_signup_all",
    "everyone",
    EVERYONE_SPACING_SECS,
    MAX_EVERYONE_IN_SPACING,
    MAX_EVERYONE_PER_DAY,
  );
  if (everyone === "broken") return REFUSED;
  if (everyone === "refused") {
    // Worth shouting about: this ceiling sits far above any real day, so
    // reaching it means either an attack or a business that has outgrown the
    // number - and the owner cannot read a stack trace to tell which.
    console.error("[lesson-signups] the whole-site ceiling refused a booking - real students may be affected");
    return BUSY;
  }

  // THE ONE REFUSAL THAT ANSWERS ok. A second booking of the same number
  // within the hour is almost always a double tap or a reload, and the first
  // one is already safely in the table - so telling that student "that did not
  // send" would be false, and would invite them to send a third.
  //
  // THE TABLE SAYS WHETHER IT IS THERE, not the claim. The claim is taken
  // before the booking is written, so it is gone as well when the writing
  // fails - and the next press was told "your spot is reserved" about a booking
  // nobody had. With no booking there, this press writes one.
  //
  // Either way the answer is ok, so it still tells a stranger nothing about a
  // number.
  const byPhone = await claimSlot(
    supabase,
    "lesson_signup_phone",
    hashed(number.value),
    PHONE_SPACING_SECS,
    MAX_PER_PHONE_IN_SPACING,
    MAX_PER_PHONE_PER_DAY,
  );
  if (byPhone === "broken") return REFUSED;
  if (byPhone === "refused") {
    const { data: earlier, error: unreadable } = await supabase
      .from("lesson_signups")
      .select("id")
      .eq("phone", number.value)
      .gte("created_at", new Date(Date.now() - DAY_SECS * 1000).toISOString())
      .limit(1);
    if (unreadable) {
      console.error("[lesson-signups] could not look for an earlier booking:", unreadable);
      return REFUSED;
    }
    if (earlier && earlier.length > 0) return { ok: true };
  }

  const { error } = await supabase.from("lesson_signups").insert({
    full_name: name.value,
    phone: number.value,
    telegram: telegram.ok ? telegram.value : null,
    english_level: level satisfies EnglishLevel,
    mentor_slug: mentorSlug,
    locale,
  });
  if (error) {
    // The detail to the log, a silence to the sender. error.message here is a
    // raw Postgres sentence and could name a constraint, a column or a value.
    console.error("[lesson-signups] could not save the booking:", error);
    return REFUSED;
  }

  // DELIBERATELY NO EMAIL. Every other notification in this app is triggered
  // by somebody signed in (src/lib/bug-reports.ts), which is what makes a paid
  // Resend send safe to hang off a write. Hanging one off an endpoint anybody
  // on the internet can call would make the owner's inbox the thing that gets
  // flooded, through the ceilings above rather than around them. He sees these
  // on the admin home page, where the count is live and costs nothing.
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Reading them back - staff only
// ---------------------------------------------------------------------------

export type LessonSignupRow = {
  id: string;
  fullName: string;
  phone: string;
  telegram: string | null;
  englishLevel: EnglishLevel;
  mentorSlug: string | null;
  locale: "en" | "uz";
  createdAt: string;
};

export async function listLessonSignups(options?: { page?: number }): Promise<LessonSignupRow[]> {
  const { requireStaffAdmin } = await import("@/lib/require-admin");
  await requireStaffAdmin();

  const requested = Number(options?.page);
  const page = Number.isFinite(requested) ? Math.min(Math.max(Math.trunc(requested), 1), 1000) : 1;
  const from = (page - 1) * SIGNUPS_PER_PAGE;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("lesson_signups")
    .select("id, full_name, phone, telegram, english_level, mentor_slug, locale, created_at")
    .order("created_at", { ascending: false })
    .range(from, from + SIGNUPS_PER_PAGE - 1);
  if (error) throw error;

  return (data ?? []).map((r) => ({
    id: r.id as string,
    fullName: r.full_name as string,
    phone: r.phone as string,
    telegram: (r.telegram as string | null) ?? null,
    englishLevel: r.english_level as EnglishLevel,
    mentorSlug: (r.mentor_slug as string | null) ?? null,
    locale: r.locale as "en" | "uz",
    createdAt: r.created_at as string,
  }));
}

/**
 * How many there are, for the admin home tile and for the "1-50 of 128" line.
 *
 * head: true means PostgREST answers with a count in a header and no rows at
 * all - the same technique the past-papers tile uses. Counting by fetching
 * would defeat the whole point of paging the list.
 */
export async function countLessonSignups(): Promise<number> {
  const { requireStaffAdmin } = await import("@/lib/require-admin");
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { count, error } = await supabase
    .from("lesson_signups")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

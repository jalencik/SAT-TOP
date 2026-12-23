import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  AI_GLOBAL_PER_DAY,
  AI_GLOBAL_PER_MINUTE,
  AI_PER_USER_PER_DAY,
  AI_PER_USER_PER_MINUTE,
  AI_WORD_CHECKS_PER_DAY,
  AI_WORD_CHECKS_PER_MINUTE,
} from "@/lib/ai-explain-limits";

// The one gate every AI call in this app goes through. If a feature wants to
// spend money, it asks here first, and it does nothing at all when the answer
// is no.
//
// "server-only" is not decoration. It makes the build FAIL if a "use client"
// file ever imports this - the same mechanism that keeps the Groq key and the
// Supabase service-role key out of the browser bundle (CLAUDE.md
// non-negotiable #4). A client can call the server actions that use this
// module; it can never call this module.
//
// SHAPE OF THE CONTRACT
//
//   const grant = await consumeAiBudget(...)
//   if (!grant.allowed) -> show the official rationale, stop. No provider call.
//   ...ONE attempt at the provider...
//   if NOTHING ever left this server -> await grant.release("not_configured")
//   if the request did go out and failed -> nothing to do. It stays counted.
//
// WHY A FAILED CALL STAYS ON THE METER, which is the only reason release()
// takes an argument at all.
//
// Every ceiling below is a COUNT of rows in ai_explain_requests, so a row that
// has been deleted is a call that never happened as far as this module is
// concerned. Handing the row back after a PROVIDER failure therefore took the
// brakes off at the exact moment they were needed. The three facts that make
// that concrete: src/lib/groq.ts's own note puts the free tier at roughly two
// concurrent students and calls a 429 "the expected failure at this scale";
// the owner is inviting up to 300 students; and when Groq starts refusing,
// every one of those students taps "Try again". With the row deleted each
// time, the platform burst guard counted zero and every tap went straight back
// upstream to a provider that was already refusing.
//
// So the question release() answers is not "did it work?" - it is "did a
// request leave this server?". A 429, a 500, a timeout and an empty completion
// all spent real capacity on the owner's account, and they are precisely what
// the burst guard has to be able to see. Only the outcomes where nothing was
// ever sent hand the allowance back.
//
// The price of this, plainly: a student whose call failed at Groq has still
// used one of their allowance for the day. That is deliberate. ai_explain_requests
// has no column that could tell a failed row from a good one, and given the
// choice between over-charging a student on a day the provider is down and
// taking the brakes off on that same day, this takes the first. Their
// per-minute allowance then also throttles the retapping, which is the
// behaviour that turns one outage into a stampede. Nothing is hidden by this:
// every provider failure is already written to ai_refusals with its reason,
// which is the one place to look when a student says the AI is not answering.
//
// There is no retry anywhere in this file or in any caller of it. One attempt,
// then fall back. A retry loop is how a rate limit turns into a bill: the calls
// that get refused are exactly the ones a loop would send again, and faster.
// When the provider says no, the student still has the official written
// rationale, which was on the screen the whole time.

export type BudgetReason = "user_minute" | "user_day" | "global_day" | "global_minute";

// How a call ended, from the only angle this module cares about: whether a
// request actually left the server. Callers pass their provider failure reason
// straight through, so the call site reads as the evidence it is.
export type AiCallOutcome =
  // Nothing was sent, so nothing was spent and the allowance goes back.
  | "not_configured" // groq.ts returned before building a request - no API key
  | "no_rationale" // there was nothing to send it
  | "not_sent" // any other stop before groqChat, e.g. a question that would not load
  // A request DID reach Groq and came back unusable. Real account capacity was
  // spent, so these stay counted - see the header.
  | "rate_limited"
  | "upstream"
  | "network"
  | "empty"
  | "unparseable";

// The outcomes where nothing was sent. An outcome that is not on this list, AND
// was actually supplied by a caller, is charged - so a provider failure reason
// added to groq.ts later counts by default, which is the direction backpressure
// needs. An OMITTED outcome is forgiven regardless: see release() for why the
// default has to be the harmless one.
const NOTHING_LEFT_THE_SERVER: ReadonlySet<AiCallOutcome> = new Set<AiCallOutcome>([
  "not_configured",
  "no_rationale",
  "not_sent",
]);

export type BudgetGrant =
  | {
      allowed: true;
      // Hands the allowance back, but ONLY for the outcomes where no request
      // ever left this server - no API key, no rationale to work from, a
      // question that would not load. A call that reached Groq and failed
      // keeps its row, because that row is the only thing the platform burst
      // guard can count during an outage. See the header for the measurements.
      //
      // Calling this with no outcome keeps the row: a caller that forgets errs
      // toward leaving the brake ON.
      release: (outcome?: AiCallOutcome) => Promise<void>;
      usedToday: number;
      remainingToday: number;
    }
  | { allowed: false; reason: BudgetReason; usedToday: number; remainingToday: number };

export type AiFeature = "explain" | "ask" | "activate";

// Uzbekistan is UTC+5 year-round (no DST since 1996). Counting a "day" in UTC
// would roll every student's allowance over at 5am local - confusing for anyone
// who noticed, and pointless when every student is in one timezone.
const TASHKENT_UTC_OFFSET_MS = 5 * 60 * 60 * 1000;

function startOfTashkentDayIso(now: number): string {
  const shifted = new Date(now + TASHKENT_UTC_OFFSET_MS);
  const startUtcMs =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) -
    TASHKENT_UTC_OFFSET_MS;
  return new Date(startUtcMs).toISOString();
}

function startOfMinuteIso(now: number): string {
  return new Date(Math.floor(now / 60_000) * 60_000).toISOString();
}

// Written whenever a call is refused, so the owner can open the admin area and
// see that the ceiling engaged rather than take it on trust.
//
// Failing to write the log must never turn a clean refusal into an error page -
// the student's fallback is already on screen - so this swallows and reports.
// It is also why the app is correct before the Wave 1 migration is applied:
// with no ai_refusals table the ceiling still holds, it just keeps no diary.
export async function logAiRefusal(args: {
  userId: string;
  feature: AiFeature;
  questionId: string | null;
  reason: string;
}): Promise<void> {
  try {
    const supabase = createServerSupabaseClient();
    const { error } = await supabase.from("ai_refusals").insert({
      user_id: args.userId,
      feature: args.feature,
      question_id: args.questionId,
      reason: args.reason,
    });
    if (error) console.error("[ai-budget] could not log the refusal:", error);
  } catch (error) {
    console.error("[ai-budget] could not log the refusal:", error);
  }
}

async function countSince(args: {
  userId: string | null;
  // Which of the student's two allowances. A row without a question is a word
  // check and nothing else is (migration 20260808140000), so the ledger tells
  // them apart without a column of its own.
  only?: "words" | "questions";
  since: string;
  through: string;
}): Promise<number> {
  const supabase = createServerSupabaseClient();
  // head:true asks Postgres for the count without shipping any rows back. When
  // userId is null this is the platform-wide number, and it is the one query in
  // this file that is not scoped to one student - but it returns a COUNT and
  // nothing else, so no student's data crosses into another student's request.
  // A shared ceiling cannot be enforced from inside one user's rows, which is
  // the entire point of having one.
  let query = supabase
    .from("ai_explain_requests")
    .select("id", { count: "exact", head: true })
    .gte("requested_at", args.since)
    // Ties are real, not theoretical: firing ten of these at once produces
    // several rows sharing one requested_at. Every row in a tie gets the SAME
    // position - the cumulative count through that instant - so a tied group is
    // allowed or refused as a whole, and the total granted is never more than
    // the limit. The only cost is the opposite error, refusing a row that could
    // have been allowed; that student lost nothing, because the row is released
    // below and tapping again works.
    .lte("requested_at", args.through);
  if (args.userId !== null) query = query.eq("user_id", args.userId);
  if (args.only === "words") query = query.is("question_id", null);
  if (args.only === "questions") query = query.not("question_id", "is", null);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

// Takes one unit of allowance against all the ceilings at once: the student's
// own for this kind of call, and the platform's, which counts every kind.
//
// The row is written FIRST and handed back on refusal, never the reverse.
// Counting first and inserting afterwards is a read-then-write: two taps in the
// same second both read "19 of 20", both decide they are allowed, and 21 calls
// go out. Writing first can only ever refuse a request that might have been
// allowed. Only one of those two mistakes can cost money.
export async function consumeAiBudget(args: {
  userId: string;
  feature: AiFeature;
  // null when the call is not about one specific question - e.g. Activate's
  // word-definition grading. ai_explain_requests.question_id allows NULL for
  // exactly this case (see the migration that dropped its NOT NULL
  // constraint); a foreign key never rejects NULL, so this needs no other
  // schema change and Explain/Ask, which always pass a real id, are unaffected.
  questionId: string | null;
}): Promise<BudgetGrant> {
  const supabase = createServerSupabaseClient();
  const now = Date.now();
  const minuteStart = startOfMinuteIso(now);
  const dayStart = startOfTashkentDayIso(now);
  const words = args.feature === "activate";
  const perDay = words ? AI_WORD_CHECKS_PER_DAY : AI_PER_USER_PER_DAY;
  const perMinute = words ? AI_WORD_CHECKS_PER_MINUTE : AI_PER_USER_PER_MINUTE;
  const only = words ? "words" : "questions";

  let slotId: string;
  let requestedAt: string;
  try {
    const { data, error } = await supabase
      .from("ai_explain_requests")
      .insert({ user_id: args.userId, question_id: args.questionId })
      .select("id, requested_at")
      .single();
    if (error) throw error;
    slotId = data.id as string;
    requestedAt = data.requested_at as string;
  } catch (error) {
    // A ledger that cannot be written is a ceiling that cannot be enforced, and
    // an unenforced ceiling is the exact thing this module exists to prevent.
    // So it FAILS CLOSED: no provider call goes out and the student keeps the
    // official rationale. Carrying on when the meter is broken is how an outage
    // becomes an invoice.
    console.error("[ai-budget] could not reserve a slot - refusing the call:", error);
    await logAiRefusal({ ...args, reason: "ledger_unavailable" });
    return { allowed: false, reason: "global_day", usedToday: 0, remainingToday: 0 };
  }

  // Removes this call's row from the ledger, so it counts against nothing.
  // Every use of it below is a path where no request reached Groq.
  const deleteSlot = async () => {
    const { error } = await supabase
      .from("ai_explain_requests")
      .delete()
      .eq("id", slotId)
      // Scoped to the owner of the row for the same reason every other write
      // here is (CLAUDE.md non-negotiable #3).
      .eq("user_id", args.userId);
    if (error) console.error("[ai-budget] could not hand the allowance back:", error);
  };

  let globalDay: number;
  let globalMinute: number;
  let userDay: number;
  let userMinute: number;
  try {
    // In parallel: four independent counts, one round trip's worth of waiting.
    [globalDay, globalMinute, userDay, userMinute] = await Promise.all([
      countSince({ userId: null, since: dayStart, through: requestedAt }),
      countSince({ userId: null, since: minuteStart, through: requestedAt }),
      countSince({ userId: args.userId, only, since: dayStart, through: requestedAt }),
      countSince({ userId: args.userId, only, since: minuteStart, through: requestedAt }),
    ]);
  } catch (error) {
    console.error("[ai-budget] could not read the counts - refusing the call:", error);
    await deleteSlot();
    await logAiRefusal({ ...args, reason: "ledger_unavailable" });
    return { allowed: false, reason: "global_day", usedToday: 0, remainingToday: 0 };
  }

  const usedToday = userDay;
  const remainingToday = Math.max(0, perDay - usedToday);

  // Checked worst-cost first. The global ceiling is the one protecting the
  // owner's wallet, so it is the one reported when several are breached at once.
  const reason: BudgetReason | null =
    globalDay > AI_GLOBAL_PER_DAY
      ? "global_day"
      : // The platform burst guard. Above the per-student limits on purpose:
        // when the whole platform is at its ceiling, telling one student they
        // personally asked too often would be a lie.
        globalMinute > AI_GLOBAL_PER_MINUTE
        ? "global_minute"
        : userDay > perDay
          ? "user_day"
          : userMinute > perMinute
            ? "user_minute"
            : null;

  if (reason) {
    console.warn(
      `[ai-budget] REFUSED (${reason}) - user ${userDay}/${perDay} ${only} today, ` +
        `${userMinute}/${perMinute} this minute, ` +
        `platform ${globalDay}/${AI_GLOBAL_PER_DAY} today, ${globalMinute}/${AI_GLOBAL_PER_MINUTE} this minute`
    );
    await deleteSlot();
    await logAiRefusal({ ...args, reason });
    return {
      allowed: false,
      reason,
      usedToday: Math.max(0, usedToday - 1),
      remainingToday: Math.max(0, perDay - (usedToday - 1)),
    };
  }

  let released = false;
  return {
    allowed: true,
    usedToday,
    remainingToday,
    release: async (outcome?: AiCallOutcome) => {
      // The request went out and failed. It spent account capacity, so the row
      // stays and the ceilings keep seeing it. Doing nothing here IS the fix:
      // during an outage this row is the only backpressure in the building.
      //
      // AN OMITTED OUTCOME HANDS THE ALLOWANCE BACK, which is the opposite of
      // what this defaulted to when it was first written, and the direction
      // matters more than it looks. Every caller that predates the argument
      // passes nothing, so charging by default silently converted eight
      // existing call sites - a question that would not load, a question with
      // no rationale, a missing API key - into charges for requests that never
      // left the building. With no key configured, every tap would have burned
      // a row and the global daily ceiling would have switched AI off across
      // the whole platform on the strength of zero upstream calls.
      //
      // So the safe mistake is the default: a call site that has not been told
      // what happened behaves exactly as it did before this argument existed,
      // and only a site that KNOWS a request reached the provider can cause a
      // charge. Backpressure is worth having; it is not worth a silent tax on
      // every failure path nobody remembered to annotate.
      if (outcome !== undefined && !NOTHING_LEFT_THE_SERVER.has(outcome)) return;

      // Guarded because a caller that releases twice down a tangled error path
      // would be handing back allowance it never spent.
      if (released) return;
      released = true;
      await deleteSlot();
    },
  };
}

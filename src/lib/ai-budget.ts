import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  AI_GLOBAL_PER_DAY,
  AI_GLOBAL_PER_MINUTE,
  AI_PER_USER_PER_DAY,
  AI_PER_USER_PER_MINUTE,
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
//   if it failed -> await grant.release()
//
// There is no retry anywhere in this file or in any caller of it. One attempt,
// then fall back. A retry loop is how a rate limit turns into a bill: the calls
// that get refused are exactly the ones a loop would send again, and faster.
// When the provider says no, the student still has the official written
// rationale, which was on the screen the whole time.

export type BudgetReason = "user_minute" | "user_day" | "global_day" | "global_minute";

export type BudgetGrant =
  | {
      allowed: true;
      // Hands the allowance back. Call this whenever the student ends up with
      // nothing to read - a failed provider call, an empty completion, a
      // question with no rationale to work from. Nobody pays for an outcome
      // they never saw.
      release: () => Promise<void>;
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
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

// Takes one unit of allowance against all three ceilings at once.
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

  const release = async () => {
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
      countSince({ userId: args.userId, since: dayStart, through: requestedAt }),
      countSince({ userId: args.userId, since: minuteStart, through: requestedAt }),
    ]);
  } catch (error) {
    console.error("[ai-budget] could not read the counts - refusing the call:", error);
    await release();
    await logAiRefusal({ ...args, reason: "ledger_unavailable" });
    return { allowed: false, reason: "global_day", usedToday: 0, remainingToday: 0 };
  }

  const usedToday = userDay;
  const remainingToday = Math.max(0, AI_PER_USER_PER_DAY - usedToday);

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
        : userDay > AI_PER_USER_PER_DAY
          ? "user_day"
          : userMinute > AI_PER_USER_PER_MINUTE
            ? "user_minute"
            : null;

  if (reason) {
    console.warn(
      `[ai-budget] REFUSED (${reason}) - user ${userDay}/${AI_PER_USER_PER_DAY} today, ` +
        `${userMinute}/${AI_PER_USER_PER_MINUTE} this minute, ` +
        `platform ${globalDay}/${AI_GLOBAL_PER_DAY} today, ${globalMinute}/${AI_GLOBAL_PER_MINUTE} this minute`
    );
    await release();
    await logAiRefusal({ ...args, reason });
    return {
      allowed: false,
      reason,
      usedToday: Math.max(0, usedToday - 1),
      remainingToday: Math.max(0, AI_PER_USER_PER_DAY - (usedToday - 1)),
    };
  }

  let released = false;
  return {
    allowed: true,
    usedToday,
    remainingToday,
    release: async () => {
      // Guarded because a caller that releases twice down a tangled error path
      // would be handing back allowance it never spent.
      if (released) return;
      released = true;
      await release();
    },
  };
}

// Captures the REAL text of a server-side failure - and owns the write budget
// that BOTH error recorders share.
//
// WHY THIS FILE EXISTS. The error boundaries report `error.message`, and in a
// PRODUCTION build React refuses to hand a server-render error's real message
// to the browser - it substitutes one fixed sentence beginning "An error
// occurred in the Server Components render" and gives the client only a
// digest. Every Supabase failure, every Clerk failure and every throw inside a
// server action lands in that category. So the Errors page could tell the
// owner that something broke on a page, over and over, and never once what.
//
// Next runs onRequestError on the server with the actual Error object and the
// same digest the client boundary will report. Writing the real message here,
// keyed by that digest, is what turns "a page failed" into "the profile read
// timed out". src/app/app/admin/errors prefers server_message when present.
//
// SAFE BY CONSTRUCTION: this only ever runs on the server, it never throws
// outward (the whole body is wrapped), and if it fails the student's error
// screen is completely unaffected - it has already rendered by then.
//
// WHY THE RATE LIMITS LIVE HERE TOO, which looks like the wrong file until you
// try to put them anywhere else. There are exactly two writers to
// client_errors: reportClientError() in src/lib/client-errors.ts and
// onRequestError() below. The 2026-09-06 audit found that every cap added to
// the first one was bypassed entirely by the second - one uncapped row per
// failing request, and anonymously triggerable by hitting any route that
// throws. The fix is one shared guard, not two copies that drift.
//
// It cannot live in client-errors.ts: that file carries the "use server"
// directive, and Next allows a "use server" module to export ONLY async
// functions, every one of which becomes a publicly callable HTTP endpoint.
// Exporting the rate-limit guard from there would have published a free
// "how many errors have been recorded this minute?" probe to the internet -
// the exact class of hole this whole change exists to close. This file is the
// other half of the pair and is a plain module, so the shared logic lives
// here and client-errors.ts imports it.

// Type-only, so nothing is imported at RUNTIME at module scope. That matters:
// Next loads instrumentation.ts in every runtime it starts, including ones
// where @/lib/supabase/server's env vars are absent, and a failed import at
// module scope would be a startup error rather than a swallowed one. A `import
// type` is erased by the compiler and cannot do that.
import type { SupabaseClient } from "@supabase/supabase-js";

/** How far back every cap and every dedupe below looks. */
export const ERROR_RATE_WINDOW_MS = 60_000;

/** One signed-in account cannot write more than this many rows per window. */
export const MAX_PER_WINDOW_PER_USER = 5;

// TWO BUDGETS, NOT ONE, AND THAT IS THE WHOLE POINT.
//
// The first version of this cap was a single global ceiling of 60 rows per
// minute counted across everybody. reportClientError is exported from a "use
// server" module, which makes it a public HTTP endpoint: an auditor pulled the
// action id out of the public bundle and POSTed to sattop.uz with no cookies
// at all. Under one shared bucket that anonymous caller could sit at the
// ceiling all day and thereby SILENCE every genuine report from every real
// student - the cap meant to protect the feature became a denial of service on
// it, which is strictly worse than the flood it was stopping (a flood is at
// least visible on the Errors page).
//
// Split into two disjoint budgets counted over disjoint sets of rows -
// user_id IS NULL against MAX_ANONYMOUS_PER_WINDOW, user_id IS NOT NULL
// against MAX_SIGNED_IN_PER_WINDOW - neither caller can consume the other's.
// An anonymous flood costs signed-in students nothing.
//
// The anonymous allowance is small on purpose. Anonymous rows come from the
// public pages (landing, legal, the auth path itself) and from onRequestError
// below; a genuine incident there produces a handful of DISTINCT failures, not
// hundreds, and the dedupe means a repeated one costs a single row per window.
export const MAX_ANONYMOUS_PER_WINDOW = 10;
export const MAX_SIGNED_IN_PER_WINDOW = 60;
// The claim row these two budgets share. Not a user id: this ceiling is global -
// a cap on how much noise the Errors page can take in a minute, whoever is
// making it - and claim_rate_limit_slot is keyed by (user_id, kind), so a fixed
// key plus a distinct kind per budget gives exactly one row each.
export const CLIENT_ERROR_BUDGET_KEY = "__client_errors__";

/** The start of the current window, as PostgREST wants it. */
export function errorWindowStart(now: number = Date.now()): string {
  return new Date(now - ERROR_RATE_WINDOW_MS).toISOString();
}

/**
 * Is there room left in this caller's budget?
 *
 * FAILS CLOSED. If the count itself errors we cannot know how many rows have
 * been written, and this is the only thing standing between a public endpoint
 * and an unbounded table, so the row is dropped rather than written on a
 * guess. The dedupe below makes the opposite choice, for the opposite reason.
 */
// The window is no longer passed in: claim_rate_limit_slot owns it, computed in
// Postgres from ERROR_RATE_WINDOW_MS. Two clocks for one window was how the
// count and the insert could disagree in the first place.
export async function withinErrorBudget(
  supabase: SupabaseClient,
  budget: "anonymous" | "signed-in"
): Promise<boolean> {
  // CLAIMED, NOT COUNTED. This used to SELECT count(*) of the recent rows and
  // let the caller insert afterwards, with nothing in between - so reports that
  // arrived together all read the same pre-insert count, all passed, and all
  // wrote. That is the same race the bug-report and support limits had, on the
  // one endpoint that does NOT need a signed-in account: anyone who can make
  // any route throw can reach it.
  //
  // claim_rate_limit_slot (migration 20260908140000) is one INSERT ... ON
  // CONFLICT DO UPDATE with the ceiling in its WHERE clause, so the conflict
  // path takes a row lock and concurrent callers serialise instead of racing.
  //
  // A FIXED KEY, not a user id, because this ceiling is GLOBAL rather than
  // per-student - it is a cap on how much noise the Errors page can take in a
  // minute, whoever is making it. The two budgets keep their own key so they
  // still partition cleanly: a row counted by neither would be free, and one
  // counted by both would let a signed-out caller spend a student's allowance.
  const kind = budget === "anonymous" ? "client_error_anon" : "client_error_user";
  const ceiling = budget === "anonymous" ? MAX_ANONYMOUS_PER_WINDOW : MAX_SIGNED_IN_PER_WINDOW;
  const { data: claimed, error } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: CLIENT_ERROR_BUDGET_KEY,
    p_kind: kind,
    p_short_window_secs: Math.max(1, Math.round(ERROR_RATE_WINDOW_MS / 1000)),
    p_max_in_short: ceiling,
    // No second ceiling here: the per-minute window IS the budget, and a real
    // outage that lasts an hour should keep reporting at that rate rather than
    // going quiet just when the owner most needs to see it.
    p_day_window_secs: 1,
    p_max_in_day: 1000000,
  });
  if (error) {
    console.error("[client-errors] budget claim failed, dropping the report:", error.message);
    return false;
  }
  return claimed === true;
}

/**
 * Has this same failure already been recorded inside the window?
 *
 * Anonymous callers are matched on (path, boundary) ONLY. Including the
 * message there - which is what the signed-in branch does - handed an
 * anonymous caller a trivial multiplier: vary one character and every report
 * is "new" again, so the dedupe stopped bounding anything and only the raw cap
 * remained. A signed-out caller genuinely has nothing to say that path and
 * boundary do not, so it is not stored as a distinguishing fact.
 *
 * Signed-in callers keep the message in the key, because two different real
 * failures on the same page are two different things the owner needs to see,
 * and a signed-in caller is already bounded to MAX_PER_WINDOW_PER_USER rows.
 *
 * FAILS OPEN, deliberately, and safely: the budget check above has already
 * passed by the time this runs, so the worst a failed dedupe can do is write
 * one row that the cap already allowed. Losing a genuine first report of a
 * real outage would be the more expensive mistake.
 */
export async function alreadyRecorded(
  supabase: SupabaseClient,
  input: { path: string; boundary: string; message: string; userId: string | null; sinceIso: string }
): Promise<boolean> {
  const base = supabase
    .from("client_errors")
    .select("id", { count: "exact", head: true })
    .eq("path", input.path)
    .eq("boundary", input.boundary)
    .gt("created_at", input.sinceIso);
  const scoped = input.userId
    ? base.eq("user_id", input.userId).eq("message", input.message)
    : base.is("user_id", null);
  const { count, error } = await scoped;
  if (error) {
    console.error("[client-errors] dedupe check failed, recording anyway:", error.message);
    return false;
  }
  return (count ?? 0) > 0;
}

/**
 * The body of onRequestError, with the Supabase client passed in rather than
 * built inside, so the rules below can be driven directly by a test.
 *
 * Two things it must get right, both of which it used to get wrong:
 *
 * 1. THE MATCH IS SCOPED TO THE WINDOW. It used to look for ANY row in all of
 *    history with this digest and a null server_message, so today's failure
 *    silently overwrote an unrelated row from three weeks ago and was never
 *    recorded as its own event. A digest is stable for a given error, so old
 *    rows will keep matching forever - which is exactly why the match has to
 *    be bounded in time and ordered rather than taking whatever PostgREST
 *    returned first.
 *
 * 2. IT SPENDS THE ANONYMOUS BUDGET. This is a public trigger: any request to
 *    any route that throws reaches it, with no session and no cookie. It used
 *    to insert unconditionally, which meant every cap on the other writer was
 *    decoration. It writes user_id = null rows, so the anonymous budget is the
 *    right one for it to draw on.
 *
 * Filling in server_message on a row that already exists is NOT charged to the
 * budget: it adds no row, and it is the entire reason this file exists.
 */
export async function recordServerError(
  supabase: SupabaseClient,
  input: { digest: string; message: string; path: string; sinceIso?: string }
): Promise<void> {
  const sinceIso = input.sinceIso ?? errorWindowStart();

  // Newest first, capped: the browser boundary's row for THIS failure is the
  // most recent one carrying this digest. A handful is enough to find a
  // fillable one behind a row this file wrote a moment ago.
  const { data: recent, error: lookupError } = await supabase
    .from("client_errors")
    .select("id, server_message")
    .eq("digest", input.digest)
    .gt("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(5);
  if (lookupError) console.error("[instrumentation] digest lookup failed:", lookupError.message);

  const rows = (recent ?? []) as { id: string; server_message: string | null }[];
  const fillable = rows.find((r) => r.server_message == null);
  if (fillable) {
    const { error } = await supabase
      .from("client_errors")
      .update({ server_message: input.message })
      .eq("id", fillable.id);
    if (error) console.error("[instrumentation] update rejected:", error.message);
    return;
  }
  // Every recent row for this digest already carries a server message, so this
  // failure is already on the Errors page. Repeating it would turn one broken
  // route into one row per request.
  if (rows.length > 0) return;

  if (!(await withinErrorBudget(supabase, "anonymous"))) return;

  // No client row - the failure may never have reached a boundary at all
  // (a bot, a prefetch, a request the student abandoned). Record it anyway:
  // a server error nobody saw is still a server error.
  const { error: insertError } = await supabase.from("client_errors").insert({
    user_id: null,
    path: input.path,
    message: "Server render failed - see server_message",
    server_message: input.message,
    digest: input.digest,
    boundary: "root",
  });
  if (insertError) console.error("[instrumentation] insert rejected:", insertError.message);
}

export async function onRequestError(
  error: unknown,
  request: { path?: string },
  context: { routePath?: string }
): Promise<void> {
  try {
    const err = error as (Error & { digest?: string }) | undefined;
    const digest = typeof err?.digest === "string" ? err.digest : null;
    // Without a digest there is nothing to match the client's row against, and
    // an orphan row would just be noise on the Errors page.
    if (!digest) return;

    const message = String(err?.message ?? "Unknown server error").slice(0, 2000);
    // The route PATTERN, not the resolved URL - context.routePath is already
    // /app/mocks/[sessionId] rather than /app/mocks/<a real session id>, so no
    // id reaches the table and rows group by page the way they should.
    const path = (context?.routePath || request?.path || "unknown").slice(0, 300);

    // Imported here rather than at module scope. instrumentation.ts is loaded
    // in every runtime Next starts, including ones where these modules and
    // their env vars are not wanted; a failed import at module scope would be
    // a startup error rather than a swallowed one.
    const { createServerSupabaseClient } = await import("@/lib/supabase/server");
    await recordServerError(createServerSupabaseClient(), { digest, message, path });
  } catch (e) {
    // Terminal on purpose. Recording a failure must never become a failure.
    console.error("[instrumentation] could not record a server error:", e);
  }
}

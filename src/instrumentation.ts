// Captures the REAL text of a server-side failure.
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
    const supabase = createServerSupabaseClient();

    // If the browser boundary already wrote a row for this failure, fill in
    // the real message rather than adding a second row for the same event.
    const { data: existing } = await supabase
      .from("client_errors")
      .select("id")
      .eq("digest", digest)
      .is("server_message", null)
      .limit(1);

    if (existing && existing.length > 0) {
      await supabase.from("client_errors").update({ server_message: message }).eq("id", existing[0].id);
      return;
    }

    // No client row - the failure may never have reached a boundary at all
    // (a bot, a prefetch, a request the student abandoned). Record it anyway:
    // a server error nobody saw is still a server error.
    const { error: insertError } = await supabase.from("client_errors").insert({
      user_id: null,
      path,
      message: "Server render failed - see server_message",
      server_message: message,
      digest,
      boundary: "root",
    });
    if (insertError) console.error("[instrumentation] insert rejected:", insertError.message);
  } catch (e) {
    // Terminal on purpose. Recording a failure must never become a failure.
    console.error("[instrumentation] could not record a server error:", e);
  }
}

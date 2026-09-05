"use server";

import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";

// Recording the failures students actually hit, so the owner does not have to
// wait for one of them to fill in a bug report.
//
// See the migration (20260906120000) for why this is not analytics and does
// not break CLAUDE.md's "no analytics, tracking or third-party scripts" rule:
// nothing leaves the owner's own infrastructure, no script is added to the
// page, and only caught errors are written - never a page view, never a
// session, never anything a student did successfully.

export type ClientErrorRow = {
  id: string;
  userId: string | null;
  path: string;
  message: string;
  digest: string | null;
  boundary: "root" | "global" | "app";
  userAgent: string | null;
  resolvedAt: string | null;
  createdAt: string;
  // The real message, captured server-side by instrumentation.ts. Present
  // whenever the failure happened during a server render, which is where
  // React hides the real text from the browser.
  serverMessage: string | null;
};

const MAX_MESSAGE = 2000;
const MAX_UA = 500;
const RATE_WINDOW_MS = 60_000;
// One signed-in account cannot write more than this many rows per window.
const MAX_PER_WINDOW = 5;
// And nobody at all can push the table past this many rows per window.
//
// THIS ONE IS LOAD-BEARING AND IT WAS MISSING. reportClientError is exported
// from a "use server" module, which makes it a public HTTP endpoint, and the
// only throttle used to live inside `if (userId)`. A pre-launch auditor
// extracted the action id from the public JavaScript bundle and POSTed to
// sattop.uz with no cookies at all; the row was written. Signed-out callers
// were completely unlimited, writing attacker-authored text through the
// service-role key.
//
// Deliberately NOT solved by recording the caller's IP. That would put a
// personal identifier in a table which currently holds none, to defend
// against something a global ceiling plus the dedupe below already bound -
// and an attacker rotating addresses defeats per-IP limits anyway. A real
// outage produces a handful of DISTINCT errors, not hundreds, so a cap on
// total rows per minute costs a genuine incident nothing.
const MAX_PER_WINDOW_GLOBAL = 60;

// React refuses to send a server-render error's real text to the browser in a
// production build - every one arrives as this exact sentence. Recording it
// verbatim would fill the Errors page with identical rows that say nothing.
// src/instrumentation.ts captures the real message server-side and writes it
// to server_message, matched on the digest both sides see.
const REACT_PRODUCTION_PLACEHOLDER = "An error occurred in the Server Components render";

// Route ids must not reach the table.
//
// The boundaries send window.location.pathname, so /app/mocks/<uuid> arrived
// as forty distinct paths for one broken page - defeating the grouping that
// is the whole reason the Errors page is readable - and put a session id in a
// row that does not need one. Collapsing them to the route shape fixes both.
// Low-cardinality real segments (/app/question-bank/math, a topic slug) are
// left alone because they genuinely distinguish different pages.
function normalisePath(raw: string): string {
  return raw
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, "/[id]")
    .replace(/\/\d+(?=\/|$)/g, "/[id]");
}

/**
 * Called by the error boundaries. Never throws and never returns anything the
 * UI depends on: an error page failing to REPORT an error must not replace the
 * error page with a worse one. Every failure path here is swallowed on purpose.
 */
export async function reportClientError(input: {
  path: string;
  message: string;
  digest?: string;
  boundary?: "root" | "global" | "app";
}): Promise<void> {
  try {
    // The path is the only field the caller controls that gets stored as-is,
    // so the query string is dropped: it can carry a practice session id, a
    // search term a student typed, or a Clerk ticket.
    const path = normalisePath(String(input.path ?? "").split("?")[0].split("#")[0]).slice(0, 300);
    const raw = String(input.message ?? "").slice(0, MAX_MESSAGE);
    if (!path || !raw) return;
    // Say plainly that the browser was not told, rather than storing React's
    // 252-character apology as though it were the failure. The real text
    // arrives separately in server_message via src/instrumentation.ts, and the
    // Errors page shows that in preference to this.
    const message = raw.startsWith(REACT_PRODUCTION_PLACEHOLDER)
      ? "Server render failed (real message captured server-side)"
      : raw;

    // Validated, not trusted. This is a public endpoint and the column has a
    // CHECK constraint - an unexpected value would lose the whole row to a
    // constraint violation rather than degrade.
    const boundary =
      input.boundary === "global" || input.boundary === "app" ? input.boundary : "root";

    // Identity is read here, from the session - never accepted from the
    // caller. Anonymous is a legitimate value: the landing page and the legal
    // pages have no signed-in student, and an error thrown BY the auth path
    // must still be recordable.
    let userId: string | null = null;
    try {
      userId = (await auth()).userId ?? null;
    } catch {
      // A failing auth() is itself worth recording. Carry on without an id.
    }

    const supabase = createServerSupabaseClient();
    const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();

    // Cheapest check first, and the only one that holds against a signed-out
    // caller: how many rows has anyone written this minute?
    const { count: recentTotal } = await supabase
      .from("client_errors")
      .select("id", { count: "exact", head: true })
      .gt("created_at", since);
    if ((recentTotal ?? 0) >= MAX_PER_WINDOW_GLOBAL) return;

    if (userId) {
      const { count } = await supabase
        .from("client_errors")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gt("created_at", since);
      if ((count ?? 0) >= MAX_PER_WINDOW) return;
    }

    // The same failure, already recorded this minute, is not new information.
    // This is what actually bounds an anonymous flood - a caller can repeat
    // one payload as fast as it likes and write one row per minute - and it
    // also stops a boundary re-rendering in a loop from filling the table.
    // Scoped to the caller when there is one, so two different students
    // hitting the same broken page are still two rows.
    let duplicate = supabase
      .from("client_errors")
      .select("id", { count: "exact", head: true })
      .eq("path", path)
      .eq("message", message)
      .eq("boundary", boundary)
      .gt("created_at", since);
    duplicate = userId ? duplicate.eq("user_id", userId) : duplicate.is("user_id", null);
    const { count: same } = await duplicate;
    if ((same ?? 0) > 0) return;

    let userAgent: string | null = null;
    try {
      userAgent = (await headers()).get("user-agent")?.slice(0, MAX_UA) ?? null;
    } catch {
      // Header access can throw outside a request scope; the row is still
      // worth writing without it.
    }

    // supabase-js RETURNS errors rather than throwing them, so the catch below
    // never saw a rejected insert. The error recorder could have been broken
    // for a week and looked exactly like a quiet week.
    const { error: insertError } = await supabase.from("client_errors").insert({
      user_id: userId,
      path,
      message,
      digest: input.digest ? String(input.digest).slice(0, 200) : null,
      boundary,
      user_agent: userAgent,
    });
    if (insertError) console.error("[client-errors] insert rejected:", insertError.message);
  } catch (error) {
    // Deliberately terminal. The student is already looking at an error
    // screen; the one thing this must never do is make that worse.
    console.error("[client-errors] could not record an error:", error);
  }
}

/** Newest first, for the admin panel. Unresolved only unless asked otherwise. */
export async function listClientErrors(options?: {
  includeResolved?: boolean;
  limit?: number;
}): Promise<ClientErrorRow[]> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  let query = supabase
    .from("client_errors")
    .select("id, user_id, path, message, server_message, digest, boundary, user_agent, resolved_at, created_at")
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(Number(options?.limit) || 100, 1), 200));
  if (!options?.includeResolved) query = query.is("resolved_at", null);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    userId: (r.user_id as string | null) ?? null,
    path: r.path as string,
    message: r.message as string,
    digest: (r.digest as string | null) ?? null,
    boundary: r.boundary as "root" | "global" | "app",
    userAgent: (r.user_agent as string | null) ?? null,
    resolvedAt: (r.resolved_at as string | null) ?? null,
    createdAt: r.created_at as string,
    serverMessage: (r.server_message as string | null) ?? null,
  }));
}

/** How many unresolved errors there are, for the admin dashboard card. */
export async function countUnresolvedClientErrors(): Promise<number> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { count, error } = await supabase
    .from("client_errors")
    .select("id", { count: "exact", head: true })
    .is("resolved_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** Mark one as dealt with, so the list stays a to-do rather than a history. */
export async function resolveClientError(id: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("client_errors")
    .update({ resolved_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

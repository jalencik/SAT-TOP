"use server";

import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";
import { runAdminAction, type AdminResult } from "@/lib/admin-result";
// The write budget and the dedupe, shared with the only other writer to this
// table (src/instrumentation.ts's onRequestError). They live over there rather
// than here because THIS file is "use server": Next allows it to export only
// async functions, and every one of those is a public HTTP endpoint. See the
// long comment at the top of src/instrumentation.ts.
import {
  ERRORS_ON_PAGE,
  MAX_PER_WINDOW_PER_USER,
  alreadyRecorded,
  browserWasNotTold,
  digestsWithoutWords,
  errorWindowStart,
  withinErrorBudget,
} from "@/instrumentation";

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

// A signed-out caller's message is attacker-controlled text that lands in
// front of the owner on the Errors page, so it is kept short. It is still
// kept, rather than dropped entirely: the public pages (landing, legal) and
// the auth path itself have no signed-in student behind them, and a crash
// there is exactly the crash nobody will ever file a bug report about. The
// admin page labels it as unverified instead - see the "not signed in" note
// in src/app/app/admin/errors/page.tsx.
const MAX_ANONYMOUS_MESSAGE = 500;

// THE RATE LIMITS ARE NOT DEFINED HERE any more, and the reason is worth
// stating: reportClientError was not the only writer to this table.
// src/instrumentation.ts inserts a row per failing server request and
// bypassed every cap added here, which made those caps decoration - it is
// triggerable by anyone who can make any route throw. The budget, the window
// and the dedupe now live in src/instrumentation.ts and both writers call the
// same functions. See the comment block at the top of that file for why a
// "use server" module cannot be the one to own them.
//
// Deliberately NOT solved by recording the caller's IP. That would put a
// personal identifier in a table which currently holds none, to defend
// against something the ceilings plus the dedupe already bound - and an
// attacker rotating addresses defeats per-IP limits anyway. A real outage
// produces a handful of DISTINCT errors, not hundreds, so a cap on rows per
// minute costs a genuine incident nothing.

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
    // apology, or its number, as though it were the failure. The real text
    // arrives separately in server_message via src/instrumentation.ts, and the
    // Errors page finds it by the digest both sides see.
    const message = browserWasNotTold(raw)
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

    // Anonymous text is capped harder than a student's, because nothing about
    // it is corroborated by a session. Everything else the row will hold -
    // path, boundary, digest - is either normalised above or validated.
    const stored = userId ? message : message.slice(0, MAX_ANONYMOUS_MESSAGE);

    const supabase = createServerSupabaseClient();
    const since = errorWindowStart();

    // Cheapest check first, and the only one that holds against a signed-out
    // caller. Two budgets over two disjoint sets of rows: a signed-out flood
    // is counted against the anonymous ceiling only, so it can no longer sit
    // on a single shared ceiling and starve every real student's reports
    // while still writing rows itself. See src/instrumentation.ts.
    if (!(await withinErrorBudget(supabase, userId ? "signed-in" : "anonymous"))) return;

    if (userId) {
      const { count } = await supabase
        .from("client_errors")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gt("created_at", since);
      if ((count ?? 0) >= MAX_PER_WINDOW_PER_USER) return;
    }

    // The same failure, already recorded this minute, is not new information.
    // It bounds a boundary re-rendering in a loop, and - for an anonymous
    // caller, whose key is (path, boundary) with the message deliberately left
    // out - it bounds a caller who varies the message to make every report
    // look new. Scoped to the caller when there is one, so two different
    // students hitting the same broken page are still two rows.
    if (await alreadyRecorded(supabase, { path, boundary, message: stored, userId, sinceIso: since })) return;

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
      message: stored,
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
}): Promise<ClientErrorRow[]> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  let query = supabase
    .from("client_errors")
    .select("id, user_id, path, message, server_message, digest, boundary, user_agent, resolved_at, created_at")
    .order("created_at", { ascending: false })
    .limit(ERRORS_ON_PAGE);
  if (!options?.includeResolved) query = query.is("resolved_at", null);
  const { data, error } = await query;
  if (error) throw error;
  const rows: ClientErrorRow[] = (data ?? []).map((r) => ({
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

  // The server's real words can be on a record that is not in this list: already
  // marked resolved, or older. Only then is there a second read, and if it fails
  // the page says less instead of nothing.
  const missing = digestsWithoutWords(rows);
  if (missing.length === 0) return rows;
  const { data: found, error: lookupError } = await supabase
    .from("client_errors")
    .select("digest, server_message")
    .in("digest", missing)
    .not("server_message", "is", null)
    .order("created_at", { ascending: false })
    .limit(ERRORS_ON_PAGE);
  if (lookupError) console.error("[client-errors] server message lookup failed:", lookupError.message);
  const words = new Map((found ?? []).map((r) => [r.digest as string, r.server_message as string]));
  return rows.map((r) => ({ ...r, serverMessage: r.serverMessage ?? words.get(r.digest ?? "") ?? null }));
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

/**
 * Mark a cause as dealt with, so the list stays a to-do rather than a history.
 *
 * `ids` is every open record of one entry on the page, joined with commas: the
 * button (ResolveErrorButton) carries one string, and one entry is one press. A
 * record that came in after the page was opened is not among them and stays open.
 *
 * Returns its outcome rather than throwing it. This is the screen the owner
 * opens BECAUSE something is already broken, so it is the last place that can
 * afford to answer a refusal with more framework text - which is exactly what
 * a throw out of a server action becomes in production. See
 * src/lib/admin-result.ts; the wrapper/Impl split is courses-admin.ts's shape.
 */
export async function resolveClientError(ids: string): Promise<AdminResult> {
  return runAdminAction(() => resolveClientErrorImpl(ids));
}

async function resolveClientErrorImpl(ids: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  // One statement, so an entry is resolved whole or not at all.
  const { error } = await supabase
    .from("client_errors")
    .update({ resolved_at: new Date().toISOString() })
    .in("id", ids.split(","));
  if (error) throw error;
}

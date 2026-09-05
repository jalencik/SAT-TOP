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
};

const MAX_MESSAGE = 2000;
const MAX_UA = 500;
// One account cannot write more than this many rows in the window below. A
// boundary that re-renders in a loop would otherwise write a row per render
// and fill the table faster than anyone could read it - the same reasoning as
// the bug-report spacing, with a much tighter window because this is
// automatic rather than deliberate.
const RATE_WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;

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
    const path = String(input.path ?? "")
      .split("?")[0]
      .split("#")[0]
      .slice(0, 300);
    const message = String(input.message ?? "").slice(0, MAX_MESSAGE);
    if (!path || !message) return;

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

    if (userId) {
      const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
      const { count } = await supabase
        .from("client_errors")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gt("created_at", since);
      if ((count ?? 0) >= MAX_PER_WINDOW) return;
    }

    let userAgent: string | null = null;
    try {
      userAgent = (await headers()).get("user-agent")?.slice(0, MAX_UA) ?? null;
    } catch {
      // Header access can throw outside a request scope; the row is still
      // worth writing without it.
    }

    await supabase.from("client_errors").insert({
      user_id: userId,
      path,
      message,
      digest: input.digest ? String(input.digest).slice(0, 200) : null,
      boundary: input.boundary ?? "root",
      user_agent: userAgent,
    });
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
    .select("id, user_id, path, message, digest, boundary, user_agent, resolved_at, created_at")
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

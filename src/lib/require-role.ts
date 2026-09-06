import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { AdminRefusal } from "@/lib/admin-result";
import type { Role } from "@/lib/roles";

// Split out of roles.ts so that file can stay import-safe for client
// components (AccountRow.tsx needs ROLES/ROLE_LABELS/Role from there). This
// file pulls in Supabase - which pulls in "server-only" - so it must never be
// imported from anything with a "use client" directive.
//
// Deliberately NOT a "use server" module: every export of one becomes a
// callable endpoint, and the last thing that should be reachable from the
// browser is the guard itself.

/**
 * Re-checks the caller's role from the database and returns their id and
 * role. Throws if the role is not one of `allowed`.
 *
 * Server actions are reachable directly as endpoints, not only through the
 * layout that renders their UI. The layout guard stops a wrong role seeing
 * the screen; this stops them invoking what the screen calls.
 */
export async function requireRole(allowed: Role[]): Promise<{ userId: string; role: Role }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (error) throw error;
  const role = data?.role as Role | undefined;
  // An AdminRefusal, not a plain Error, and the distinction matters now that
  // runAdminAction sorts the two. A wrong role reaching an admin action is the
  // authorization working exactly as designed - it is the single most likely
  // refusal a mentor will ever hit - and classifying it as "unexpected" told
  // them "Something went wrong on our side... send a bug report" for a
  // correct, benign decision. That teaches staff to file bug reports about
  // working access control.
  //
  // The message says nothing about who they are or what exists: not which role
  // is required, not whether the thing they aimed at is even there.
  if (!role || !allowed.includes(role)) {
    throw new AdminRefusal("You do not have permission to do that.");
  }
  return { userId, role };
}

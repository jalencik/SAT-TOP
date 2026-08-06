import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";

// Deliberately NOT a "use server" module. Every export of a "use server" file
// becomes a callable endpoint, and the last thing that should be reachable
// from the browser is the guard itself. Kept in its own plain module so
// src/lib/admin.ts and src/lib/site-content-admin.ts share one definition of
// "is an admin" rather than drifting apart with a copy each.

/**
 * Re-checks the admin role from the database and returns the caller's id.
 * Throws otherwise.
 *
 * Server actions are reachable directly as endpoints, not only through the
 * /app/admin layout that renders their UI. The layout guard stops a non-admin
 * seeing the screen; this stops them invoking what the screen calls.
 */
export async function requireAdmin(): Promise<string> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (data?.role !== "admin") throw new Error("Admin access required");
  return userId;
}

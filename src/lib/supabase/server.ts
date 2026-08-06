// Holds the service-role key, which bypasses every RLS policy. This import
// makes a client-component import of this file a build error rather than a
// silent leak of that key into the browser bundle.
import "server-only";
import { createClient } from "@supabase/supabase-js";

// Server-only Supabase client. Import this only from Server Components,
// Server Actions, or Route Handlers - never from a "use client" file, or
// the service-role key would end up in the browser bundle
// (CLAUDE.md non-negotiable #4).
export function createServerSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env"
    );
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

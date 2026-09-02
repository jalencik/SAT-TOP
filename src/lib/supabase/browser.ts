import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The browser-side counterpart to server.ts's service-role client. Anon
// key only - safe to ship to the client (that is what NEXT_PUBLIC_ is for;
// it is not the secret CLAUDE.md non-negotiable #4 is about, the same way
// NEXT_PUBLIC_SUPABASE_URL already shipped to the browser before this file
// existed). Used for exactly one thing: subscribing to Realtime Postgres
// Changes on community_messages from CommunityChat.tsx. Every actual read
// or write of message content still goes through the server actions in
// src/lib/community.ts (service-role client, RLS bypassed, full
// role/ownership checks) - this client only ever reaches the one table
// with a public select policy (see the RLS comment in
// 20260809120000_create_community_tables.sql).
//
// Returns null instead of throwing when the env var is missing, so a
// worktree/deploy that has not set NEXT_PUBLIC_SUPABASE_ANON_KEY yet still
// renders the whole page - it only loses live push updates, not the app.
export function createBrowserSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    console.warn(
      "[community] NEXT_PUBLIC_SUPABASE_ANON_KEY is not set - live message updates are disabled. " +
        "Add it (Settings > API > anon public key in the Supabase dashboard) to .env.local and Netlify."
    );
    return null;
  }
  return createClient(url, anonKey);
}

// Holds the service-role key, which bypasses every RLS policy. This import
// makes a client-component import of this file a build error rather than a
// silent leak of that key into the browser bundle.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { patientFetch } from "@/lib/supabase/patient-fetch";

// The one service-role client, built once per server process.
//
// WHY IT IS A SINGLETON NOW
// This function is called 182 times across src/, and most of those are once
// per request. Every call used to build a whole new Supabase client, and a
// Supabase client is not a cheap object: it carries a PostgREST client, a
// Storage client, a Realtime client and a GoTrue (auth) client, and the auth
// client starts a 30-SECOND setInterval to refresh its session. A live timer
// is a GC root - it holds the client, its fetch wrapper and its config alive
// for as long as it ticks - so a busy minute left dozens of dead clients in
// memory, each waking the event loop twice a minute, on a Netlify function
// with a small heap.
//
// WHY A SHARED ONE IS SAFE HERE, which is the only reason to do it: this
// client holds no per-user state to leak between requests. It authenticates
// with a static service-role key in a header, not with a session, so there is
// nothing per-request to overwrite. Nothing in this codebase calls
// supabase.auth.* on it (checked: no call sites), which is the one thing that
// WOULD make it stateful - .auth.setSession() on a shared client would mean
// one request's identity bleeding into the next. If that day ever comes, this
// must go back to per-call construction. Every query still filters by the
// signed-in user's id in its own caller (CLAUDE.md non-negotiable #3); the
// client never knew who the user was and still does not.
//
// Realtime is not connected by construction either - createClient builds the
// Realtime client lazily and only opens a socket when .channel() is called,
// which only the browser does (see CommunityChat.tsx).
let client: SupabaseClient | null = null;

// Server-only Supabase client. Import this only from Server Components,
// Server Actions, or Route Handlers - never from a "use client" file, or
// the service-role key would end up in the browser bundle
// (CLAUDE.md non-negotiable #4).
export function createServerSupabaseClient(): SupabaseClient {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env"
    );
  }
  // Built on first use rather than at import time on purpose: a route that
  // imports this file but never calls it must not fail to build or boot
  // because an env var is missing - the error belongs at the call that
  // actually needs the database.
  client = createClient(url, serviceRoleKey, {
    // A read the gateway gave up on is asked once more. Never a write.
    global: { fetch: patientFetch },
    auth: {
      // No cookie jar and no localStorage on a server, so there was never a
      // session to persist.
      persistSession: false,
      // THE TIMER. The service-role key is a static JWT with no refresh token
      // attached, so the refresh loop has nothing it could ever refresh - it
      // only kept the client alive and woke the process every 30 seconds.
      autoRefreshToken: false,
      // Nothing here ever returns from an OAuth redirect; this is a server.
      detectSessionInUrl: false,
    },
  });
  return client;
}

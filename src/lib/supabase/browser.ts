import type { SupabaseClient } from "@supabase/supabase-js";

// There is no browser-side Supabase client any more, and this function exists
// only to say so at the one call site that used to want one.
//
// WHAT IT USED TO DO. It built an anon-key client whose single job was a
// Realtime Postgres Changes subscription to community_messages, so that other
// people's chat messages appeared without a refresh (CommunityChat.tsx).
//
// WHY IT IS GONE. Realtime only forwards a row to a subscriber whose role
// passes that table's RLS policies, so that subscription required a select
// policy granting `anon` - and it had one, `using (true)`. Measured against
// the live database on 2026-09-06: policy community_messages_select_all, cmd
// SELECT, roles {anon,authenticated}, qual `true`, with the anon table grant
// in place. The anon key is a NEXT_PUBLIC_ value, which means Next inlines it
// into the JavaScript every visitor downloads. Put together, every message in
// the room was readable by anyone on the internet who opened the bundle - a
// room of 13-to-18-year-olds, about to gain ~300 members.
//
// Migration 20260906190000 drops that policy. Once it is applied the
// subscription can never receive anything, so keeping the client would leave a
// socket open to a feed that is permanently silent. Returning null instead
// takes the path CommunityChat.tsx already had for a missing key.
//
// WHAT REPLACES IT. Nothing here: message reads belong on the server, where
// getCurrentUserId() has already established who is asking. listMessagesSince()
// in src/lib/community.ts is that read, it is already what every realtime
// event triggered, and polling it is the live-update path from now on.
//
// This is deliberately still a function returning null rather than a deleted
// export: its caller is a client component that must keep compiling, and a
// null return is the case it already handles. Delete both together.
export function createBrowserSupabaseClient(): SupabaseClient | null {
  return null;
}

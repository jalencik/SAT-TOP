-- Belt to 20260906190000's braces.
--
-- That migration dropped community_messages_select_all, so the table now has
-- RLS on and zero policies. That is already enough: PostgREST hands anon an
-- empty array, and no student text leaves the database.
--
-- But it leaves the failure SILENT. `anon` still holds the SELECT grant, so a
-- future migration that adds any permissive policy - for a Realtime feature,
-- for a public "recent activity" widget, for anything - re-opens the whole
-- room in one line, and nothing anywhere would go wrong loudly enough to
-- notice. The table comment warns about it in prose; this makes the database
-- itself enforce it.
--
-- Safe because there is exactly one reader: src/lib/supabase/server.ts builds
-- its client with SUPABASE_SERVICE_ROLE_KEY, which bypasses both grants and
-- RLS. There is no browser Supabase client any more at all
-- (src/lib/supabase/browser.ts), and the app authenticates with Clerk, not
-- Supabase Auth, so the `authenticated` role never matches a real visitor
-- either. Both are revoked for that reason.
--
-- After this, an accidentally-added policy still cannot expose the room: the
-- role has to be able to reach the table before a policy can let it read one.
revoke select on public.community_messages from anon, authenticated;

comment on table public.community_messages is
  'One shared chat room, service-role reads only. RLS is on, there are deliberately NO policies, and the anon/authenticated SELECT grants are revoked - both layers, so re-adding a policy alone cannot expose it. Do not grant either role access for a Realtime subscription: the anon key is public and this table holds text written by 13-to-18-year-olds. Reads belong in src/lib/community.ts, behind getCurrentUserId().';

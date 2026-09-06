-- Community messages stop being readable without an account.
--
-- WHAT WAS TRUE BEFORE THIS FILE. Measured against the live database on
-- 2026-09-06, not inferred from these migrations:
--
--   pg_policies   community_messages_select_all
--                 cmd SELECT, roles {anon,authenticated}, qual `true`
--   pg_class      relrowsecurity = true
--   relacl        {postgres=arwdDxtm/postgres, anon=arwdDxtm/postgres,
--                  authenticated=arwdDxtm/postgres, service_role=...}
--   has_table_privilege('anon','public.community_messages','SELECT') = true
--
-- So the table-level grant was there AND the only policy said yes to `anon`
-- unconditionally. Every message body, every author id and every timestamp in
-- the room was readable by anyone holding the project's anon key - and that
-- key is a NEXT_PUBLIC_ value, which Next inlines into the JavaScript bundle
-- shipped to every browser (src/lib/supabase/browser.ts). Nothing but
-- possession of a public string stood between the internet and a chat room
-- that is about to be opened to ~300 students aged 13-18.
--
-- WHY THE POLICY EXISTED, because it was not carelessness. Supabase Realtime's
-- Postgres Changes only forwards a row to a subscriber whose role passes that
-- table's RLS policies. A permissive select policy was the price of the live
-- chat updates in CommunityChat.tsx, and the original migration
-- (20260809120000) reasoned that every signed-in student may read every
-- message anyway. The gap in that reasoning is the words "signed-in": the
-- policy grants `anon`, and `anon` is not a student. It is everybody.
--
-- WHY THIS DOES NOT NARROW THE POLICY TO `to authenticated` INSTEAD, which
-- was the obvious smaller change. It would be a no-op dressed as a fix. This
-- app authenticates with Clerk; there is no Supabase-Auth session anywhere in
-- the browser, so createBrowserSupabaseClient() connects with the anon key and
-- PostgREST/Realtime see the role `anon`, never `authenticated`. A policy
-- naming `authenticated` would match nobody at all, while looking like a
-- working read path to the next person who reads it and leaving a live grant
-- waiting for the day someone adds Supabase Auth for an unrelated reason.
-- Dropping the policy states what is actually true: only the service-role key
-- reads this table, exactly like every other table in this schema.
--
-- Note the deliberate non-action: the anon GRANT is left alone. That matches
-- 20260903170000, which explains why revoking Supabase's default grants is
-- not the lever here (PostgREST needs them, and Supabase's own tooling
-- re-grants them). RLS with no policy is the deny.
--
-- WHAT THIS COSTS, stated plainly rather than discovered later. The browser's
-- Realtime subscription can no longer be delivered anything, so somebody
-- else's new message stops appearing on its own. The room still works - every
-- send calls router.refresh(), and a reload or a navigation shows everything -
-- but until CommunityChat.tsx replaces that subscription with a poll of
-- listMessagesSince() (which is a server action, so it reads through the
-- service-role client behind getCurrentUserId(), and is what the page already
-- calls on every realtime event today), Community is a refresh-to-see room.
-- That is the correct trade against publishing children's messages.

drop policy if exists community_messages_select_all on public.community_messages;

-- And out of the realtime publication, because nothing can subscribe to it any
-- more. Leaving it published would advertise a live feed that silently
-- delivers nothing, which is the kind of half-truth that costs somebody a
-- day of debugging.
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'community_messages'
  ) then
    alter publication supabase_realtime drop table public.community_messages;
  end if;
end $$;

comment on table public.community_messages is
  'One shared chat room. Service-role reads only: RLS is on and there is deliberately no policy, so PostgREST refuses anon and authenticated outright. Do not re-add a permissive select policy for Realtime - the anon key is public, and this table holds student-authored text.';

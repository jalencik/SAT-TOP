-- Close a real gap in the Community delete feature: deleteMessage() in
-- src/lib/community.ts has only ever set deleted_at/deleted_by, never
-- cleared body. listMessages() nulls body for a deleted row before it
-- reaches the browser, so the app's own UI has always shown "Message
-- deleted" correctly - but community_messages carries an RLS policy of
-- `using (true)` for anon+authenticated (required so Realtime can broadcast
-- the room at all, see 20260809120000_create_community_tables.sql), and
-- Postgres RLS has no column-level granularity. That means the real text of
-- a message a moderator deleted - the exact thing "admins gotta be able to
-- delete" was meant to remove - stayed permanently readable by anyone who
-- queried the table directly with the project's anon key (which ships in
-- every client bundle by design; it is not a secret) instead of going
-- through listMessages(). A moderator deleting something offensive or
-- privacy-sensitive did not actually make it unreadable.
--
-- Fix: null the body in storage, not just in the API response. body was
-- `not null` (see the original table definition) - drop that so a deleted
-- row can hold body = null, then backfill every row already soft-deleted
-- before this migration ran so the gap is closed retroactively, not just
-- for future deletes.
--
-- Both CHECK constraints already tolerate this: char_length(body) <= 500
-- and char_length(btrim(body)) > 0 both evaluate to NULL (which Postgres
-- treats as satisfied, not violated) when body itself is NULL - so no
-- constraint needs to change, only the NOT NULL.
alter table public.community_messages alter column body drop not null;

update public.community_messages
set body = null
where deleted_at is not null and body is not null;

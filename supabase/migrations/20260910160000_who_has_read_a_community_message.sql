-- WHO HAS READ A COMMUNITY MESSAGE.
--
-- The owner asked for the thing Telegram groups have: "if we could we should
-- add who saw the message when feature as well man". This is the table behind
-- it, and the shape is chosen for a room that has to survive 10,000 students.
--
-- ONE ROW PER (MESSAGE, READER), AND NOT PER VIEW. read_at is a FIRST-read
-- timestamp: the writer upserts with ON CONFLICT DO NOTHING, so scrolling past
-- the same message again does not bump it forward and does not write. That
-- makes the write idempotent, which is what lets the client batch generously
-- without worrying about duplicates.
--
-- The row count is the honest cost of this feature and is worth stating: a
-- room of N readers and M messages tends to N x M. The cheaper model - storing
-- only "the last message id I have seen" per reader - cannot answer "who read
-- THIS message" once somebody scrolls back, which is the whole feature. So the
-- rows are real, and the primary key below is what keeps them from
-- multiplying: the same reader can never store a second row for a message.
--
-- WHO MAY SEE IT. Only the message's author, enforced in src/lib/community.ts
-- (getReadCounts and getReadReceiptDetail both check author_id first). That is
-- deliberate: this is a room of 13-18 year olds, and a public "seen by" list is
-- a social pressure and a way to work out who is online. The count is shown to
-- the sender; the names sit behind a deliberate tap.
--
-- No policy is added below, matching the rest of this schema: RLS is on and
-- anon/authenticated are denied by default, so every read goes through the
-- server, where the author check lives. A policy here would be a second place
-- for that rule to live and a second place for it to drift.

create table if not exists public.community_message_reads (
  message_id uuid not null references public.community_messages (id) on delete cascade,
  -- The Clerk user id, matching profiles.id and community_messages.author_id,
  -- which are both text rather than uuid.
  user_id text not null,
  read_at timestamptz not null default now(),

  -- The pair is the identity. This is what makes the writer's ON CONFLICT DO
  -- NOTHING work, and what caps the table at one row per reader per message
  -- however many times the client re-sends an id.
  primary key (message_id, user_id)
);

-- "How many people read my message" is the common read, and it filters on
-- message_id alone. The primary key already leads with message_id, so that
-- query is served by it; this index exists for the other direction - removing
-- a student's rows, and any future "what have I read" - which would otherwise
-- scan.
create index if not exists community_message_reads_user_idx
  on public.community_message_reads (user_id, read_at desc);

alter table public.community_message_reads enable row level security;

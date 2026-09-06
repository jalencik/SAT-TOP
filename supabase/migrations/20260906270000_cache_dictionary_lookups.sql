-- Look a word up once, for everybody, for ever.
--
-- WHAT THE OWNER SAW: "The dictionary service is not responding right now"
-- for the word "Hi", on production, with a perfectly good connection.
--
-- WHAT IS ACTUALLY WRONG. dictionaryapi.dev is not down - it is degraded, and
-- unevenly. Measured from this machine on 2026-09-06, four consecutive
-- lookups:
--
--   ephemeral   HTTP 200   0.57s
--   hi          HTTP 200  20.21s
--   ubiquitous  HTTP 200  20.31s
--   candid      HTTP 522  20.26s     (Cloudflare: upstream timed out)
--
-- src/lib/dictionary.ts allows the request 4 seconds. So three of those four
-- words fail, and the student is told the dictionary is not responding - which
-- is true, but reads as "this feature is broken", because for them it is.
--
-- Raising the timeout alone is not a fix: a 20-second spinner on a free
-- third-party service is not a feature either, and 522 means no amount of
-- waiting would have helped.
--
-- THE FIX IS TO STOP ASKING. SAT vocabulary is a bounded, heavily repeated
-- set - "ubiquitous" is looked up by student after student, year after year.
-- One successful lookup should serve all of them. This table is that cache:
-- the flaky API is consulted at most once per word, and every student after
-- the first gets an instant answer from our own database.
--
-- The cache gets better on its own. Every word any student successfully looks
-- up is one more word nobody ever has to wait for again.

create table if not exists public.dictionary_entries (
  -- Lowercased and trimmed by the caller. The lookup key, not display text -
  -- the entry's own `word` field carries whatever the dictionary calls it.
  word        text primary key,

  -- The parsed entry, or NULL meaning "this dictionary has no such word".
  --
  -- Caching the misses matters as much as caching the hits: a student typing
  -- a misspelling, or an SAT coinage no general dictionary carries, would
  -- otherwise pay the full 20-second failure every single time they tried.
  -- A null row answers instantly with "not found", which is what unlocks the
  -- "add it yourself" path.
  entry       jsonb,

  fetched_at  timestamptz not null default now()
);

-- No user_id, and that is deliberate: this holds no student data. It is a
-- copy of a public dictionary's answer about an English word, shared by
-- everyone, exactly like ai_explanations holds one explanation per question
-- rather than one per student. Nothing here is scoped to a person, so
-- CLAUDE.md non-negotiable #3 has nothing to filter.
--
-- RLS on with no policies: only the service-role client reads or writes it,
-- same as every other table in this schema.
alter table public.dictionary_entries enable row level security;

comment on table public.dictionary_entries is
  'Cache of dictionaryapi.dev lookups, keyed by lowercased word. entry IS NULL means the dictionary has no such word. Exists because that API is intermittently 20s-slow or 522, which made the Vocab bank look broken; see src/lib/dictionary.ts.';

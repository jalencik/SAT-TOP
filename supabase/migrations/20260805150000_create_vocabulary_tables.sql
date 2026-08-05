-- Phase 6: personal word bank. user_id is a stub cookie value
-- (src/lib/current-user.ts) until Clerk auth merges - see the TODO(auth)
-- there. Every app-level query still filters by it regardless
-- (CLAUDE.md non-negotiable #3).

create table if not exists public.vocabulary_words (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  word        text not null,
  definition  text not null,
  example     text,
  image_url   text,
  status      text not null default 'active' check (status in ('active', 'archived')),
  created_at  timestamptz not null default now()
);

create index if not exists vocabulary_words_user_id_idx on public.vocabulary_words (user_id);

create table if not exists public.vocabulary_progress (
  word_id         uuid primary key references public.vocabulary_words (id) on delete cascade,
  user_id         text not null,
  rating          text check (rating in ('hard', 'medium', 'easy')),
  next_review_at  timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists vocabulary_progress_next_review_idx
  on public.vocabulary_progress (user_id, next_review_at);

-- A new word is due for practice immediately - create its progress row
-- automatically so the app never has to do this as a second write that
-- could fail independently of the word insert.
create or replace function public.handle_new_vocabulary_word()
returns trigger
language plpgsql
as $$
begin
  insert into public.vocabulary_progress (word_id, user_id, next_review_at)
  values (new.id, new.user_id, now());
  return new;
end;
$$;

drop trigger if exists vocabulary_words_after_insert on public.vocabulary_words;
create trigger vocabulary_words_after_insert
  after insert on public.vocabulary_words
  for each row execute function public.handle_new_vocabulary_word();

alter table public.vocabulary_words enable row level security;
alter table public.vocabulary_progress enable row level security;

-- No anon/authenticated policies yet: user_id is a stub cookie value, not
-- a Postgres/Clerk auth claim, so there is nothing safe to key a policy
-- on until Phase 2's auth lands. All access goes through the server-only
-- Supabase client (service role bypasses RLS; app code enforces the
-- user_id filter instead - see src/lib/vocabulary.ts). Add real policies
-- once auth.uid() is wired to Clerk.

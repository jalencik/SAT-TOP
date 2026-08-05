-- In-website support conversations. Replaces the Telegram deep links: the
-- student and the admin now talk inside the app, so the history stays with
-- the account instead of in someone's DMs.
create table if not exists public.support_threads (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null,
  topic           text not null,
  status          text not null default 'open' check (status in ('open', 'closed')),
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create index if not exists support_threads_user_idx on public.support_threads (user_id, last_message_at desc);
create index if not exists support_threads_status_idx on public.support_threads (status, last_message_at desc);

create table if not exists public.support_messages (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.support_threads(id) on delete cascade,
  author_id  text not null,
  from_admin boolean not null default false,
  body       text not null,
  read_by_user boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists support_messages_thread_idx on public.support_messages (thread_id, created_at);

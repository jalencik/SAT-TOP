-- Errors students hit, recorded where the owner can see them.
--
-- WHY THIS EXISTS. Until now the only way the owner learned that something was
-- broken for a student was if that student pressed the bug-report button and
-- described it. Most people do not. They close the tab. With a few hundred
-- students arriving at once, a page that throws at 11pm for everyone on a
-- particular route would look, from the admin panel, exactly like a quiet
-- night.
--
-- WHAT THIS IS NOT. Not analytics, and not a third-party script - CLAUDE.md
-- forbids both, correctly. Nothing is sent anywhere: this is one table in the
-- owner's own database, written by the app's own error boundary through a
-- server action, and read back in the admin panel. No page views, no sessions,
-- no behavioural tracking, no external service, no extra script in the browser.
-- It records only what a React error boundary already caught, which is to say
-- only failures.
--
-- WHAT IT DELIBERATELY DOES NOT STORE. No message body, no answer, no
-- question content, no email. `message` and `digest` come from the Error the
-- boundary caught; `path` is the route. user_id is nullable on purpose - a
-- crash on the public landing page has no signed-in student behind it, and a
-- crash that happens BECAUSE the session failed must still be recordable.

create table if not exists public.client_errors (
  id          uuid primary key default gen_random_uuid(),
  -- Null for anonymous visitors and for failures in the auth path itself.
  user_id     text,
  -- Which route threw. Path only - never the query string, which can carry a
  -- session id or a search term a student typed.
  path        text not null,
  -- The Error's own message, capped. A runaway message cannot fill the table.
  message     text not null check (char_length(message) <= 2000),
  -- Next's error digest: the id that ties a client-side boundary to the
  -- matching server log line. The single most useful field for diagnosing a
  -- server-render failure, and it is not sensitive.
  digest      text,
  -- "root" (src/app/error.tsx), "global" (global-error.tsx), or "app" for the
  -- signed-in subtree. Says how much of the screen the student actually lost.
  boundary    text not null default 'root' check (boundary in ('root', 'global', 'app')),
  -- Browser UA string, for "this only breaks on old Android WebViews". Capped.
  user_agent  text check (char_length(user_agent) <= 500),
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);

-- The admin screen reads newest-first and filters to unresolved.
create index if not exists client_errors_created_idx on public.client_errors (created_at desc);
create index if not exists client_errors_unresolved_idx on public.client_errors (created_at desc)
  where resolved_at is null;

-- Same posture as every other table here: RLS on, no policy, so PostgREST
-- refuses anon and authenticated outright. All access is server-side through
-- the service-role client, which is the only thing that ever needs to read or
-- write this.
alter table public.client_errors enable row level security;

-- Every signed-in user gets a profile row, lazily created/updated on their
-- next request (see src/lib/profile.ts) - no Clerk webhook to configure.
-- Role defaults to 'member'; the ADMIN_EMAILS env var promotes specific
-- emails to 'admin' on first sync, matching New Infrastructure's "specific
-- emails only" bootstrap. Admins can then promote/demote anyone from the
-- admin accounts table.

create table if not exists public.profiles (
  id          text primary key,       -- Clerk user id
  email       text not null,
  name        text,
  avatar_url  text,
  role        text not null default 'member' check (role in ('member', 'admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

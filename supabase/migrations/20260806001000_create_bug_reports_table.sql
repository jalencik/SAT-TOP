-- F-11 (master plan): a Supabase table is the whole subsystem. Email
-- notification to jaloliddin2009applicant@gmail.com needs a Resend account
-- (external signup, not something to create unattended) - until that's
-- wired up, admins see reports in the admin panel instead.
create table if not exists public.bug_reports (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  description   text not null,
  urgency       text not null check (urgency in ('urgent', 'important', 'annoying')),
  attachment_url text,
  status        text not null default 'open' check (status in ('open', 'resolved')),
  created_at    timestamptz not null default now()
);

create index if not exists bug_reports_status_idx on public.bug_reports (status);

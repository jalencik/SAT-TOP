-- A NAME AND A PHONE NUMBER, LEFT BY SOMEBODY WHO IS NOT SIGNED IN.
--
-- The book-a-lesson page (src/app/book-a-lesson) is modelled on a competitor's
-- sales page: a short form where a prospective student leaves their details
-- and asks for a lesson. This is where those details land.
--
-- WHY THIS TABLE IS DIFFERENT FROM EVERY OTHER ONE IN THIS SCHEMA. Every other
-- table holding personal data is written by a SIGNED-IN student, and CLAUDE.md
-- non-negotiable #3 - "every DB read of user data filters by the signed-in
-- user's id" - is what keeps one student out of another's rows. There is no
-- signed-in anybody here. The form is on a public page, the endpoint takes
-- anything anyone posts to it, and there is no id to scope by.
--
-- So the id cannot be the guard, and two other things have to be instead:
--
--   1. NOBODY BUT STAFF EVER READS A ROW. Not the student who wrote it, not a
--      signed-in student, not anon. RLS on, zero policies, grants revoked -
--      the same deny-by-default posture as 20260906193000, stated explicitly
--      here rather than inherited, because a table of children's phone numbers
--      should not depend on a default privilege staying revoked.
--   2. THE COLUMNS THEMSELVES REFUSE NONSENSE. The server action validates
--      (src/lib/lesson-signups.ts), and so does Postgres. A public endpoint
--      that ever gets a validation branch wrong writes what it was given; a
--      CHECK constraint is the half of the defence that cannot be edited out
--      of a TypeScript file by accident.
--
-- WHAT IS DELIBERATELY NOT HERE.
--
--   * No unique index on the phone. It is the obvious thing to add and it is
--     an ENUMERATION ORACLE: a second submission of the same number would come
--     back as a 23505 the caller can see, so anybody could ask this form
--     "is +998 90 123 45 67 one of your students?" and get an answer. A
--     duplicate row costs the owner one wasted glance. Answering that question
--     costs a child their privacy.
--   * No IP address column, and no user agent. Neither is needed to call
--     somebody back, and this table is not the place to accumulate what the
--     rest of the schema has carefully avoided holding (see the note in
--     src/lib/client-errors.ts). The rate limit keys on a HASH of the address
--     and never stores the address itself.
--   * No "contacted" flag yet. It is the obvious next column, and adding it
--     before the owner has used this screen once would be inventing a workflow
--     for him rather than watching which one he has.

create table if not exists public.lesson_signups (
  id            uuid primary key default gen_random_uuid(),
  -- What they are called, for the owner to use on the phone. Two characters is
  -- the shortest real name; 80 is a hard stop against a novel being pasted in.
  full_name     text        not null check (char_length(full_name) between 2 and 80),
  -- Stored in exactly one shape, always dialable: +998 and nine digits. The
  -- admin screen turns this straight into a tel: link, so a number stored any
  -- other way is a number the owner cannot tap.
  phone         text        not null check (phone ~ '^\+998[0-9]{9}$'),
  -- Optional, and stored WITHOUT the leading @ so the admin screen can build
  -- https://t.me/<handle> without guessing. Telegram's own rule for a public
  -- username: 5-32 characters, letters, digits and underscores. Anything else
  -- would become a link the owner clicks, pointed wherever the sender liked.
  telegram      text        check (telegram ~ '^[A-Za-z0-9_]{5,32}$'),
  -- The six the form offers, pinned here as well as in the action, so a row
  -- written by hand or by a future caller cannot invent a seventh.
  english_level text        not null check (english_level in (
                  'beginner', 'elementary', 'intermediate',
                  'upper_intermediate', 'advanced', 'not_sure')),
  -- Which teacher's "Book a lesson" button they came in through, when they
  -- came in through one. Null is the ordinary case - somebody who found the
  -- page itself - and is never an error: attribution must not be able to cost
  -- a student their place in the list.
  mentor_slug   text        check (char_length(mentor_slug) <= 60),
  -- Which language they read the page in. The owner asked to see this so he
  -- knows which language to call in.
  locale        text        not null check (locale in ('en', 'uz')),
  created_at    timestamptz not null default now()
);

-- The admin screen reads newest-first, a page at a time, and nothing else ever
-- reads this table.
create index if not exists lesson_signups_created_idx
  on public.lesson_signups (created_at desc);

-- Same posture as every other table here: on, with no policy, so PostgREST
-- refuses anon and authenticated outright and the service-role client used by
-- the server (src/lib/supabase/server.ts) is the only thing that can see a row.
alter table public.lesson_signups enable row level security;

-- SAID OUT LOUD RATHER THAN INHERITED. 20260906193000 already revoked these
-- schema-wide and set the default privileges so new tables arrive closed, and
-- this table would be closed without the two lines below. They are here anyway
-- because "closed because somebody remembered to revoke a default three months
-- ago" is not the assurance this particular table needs, and because a reader
-- checking whether children's phone numbers are exposed should find the answer
-- in this file rather than by tracing a default privilege.
revoke all on table public.lesson_signups from public, anon, authenticated;

comment on table public.lesson_signups is
  'Prospective students who asked for a lesson through the public book-a-lesson form. Nobody is signed in when a row is written, so the usual per-user scoping does not apply: read only by staff, only through the service-role client. No unique index on phone - that would answer "is this number already registered?" to anybody.';

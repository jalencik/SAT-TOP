-- SAT TOP'S OWN BOOKS, AND WHO MAY OPEN THEM.
--
-- The two English books were PDFs in a Telegram chat. This puts them on the
-- site: chapters with their rules, the questions in the book's own order, and
-- the Uzbek solution to each one.
--
-- THE QUESTIONS THEMSELVES ARE NOT HERE. Every question in these books is one
-- the bank already holds, so book_questions says WHICH bank question stands at
-- which number and nothing else about it. The text, the choices, the answer
-- key and the official explanation stay in public.questions, in one copy - a
-- question repaired in the bank is repaired in the book, and an answer given
-- in a book is the same answer in Mistakes, Saved and Performance.
--
-- WHO GETS IN. The owner's words: "this book is only for those who study on our
-- course - after they join, we give them access; the rest can see the book but
-- cannot go in". So the list of books is public, and course_students is the
-- list of people the books open for. One list for all of the books, because
-- that is what a course is.
--
-- WHY AN EMAIL AND NOT AN ACCOUNT. Staff know a student's email before the
-- student has ever signed in to the site. A row keyed on profiles(id) could
-- only be written afterwards, so staff would have to chase every student to
-- sign in first. The row waits here instead and matches on the first visit.

create table if not exists public.books (
  -- A slug, because it is the address: /app/books/english-1.
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text        not null check (char_length(title) between 2 and 120),
  subject     text        not null check (subject in ('math', 'english')),
  summary     text        not null default '' check (char_length(summary) <= 400),
  -- Draft by default, so a half-loaded book is never on a student's screen.
  status      text        not null default 'draft' check (status in ('draft', 'published')),
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.book_chapters (
  id          text primary key,
  book_id     text        not null references public.books (id) on delete cascade,
  slug        text        not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- The small line the book prints above the chapter's number: the SAT domain.
  label       text        not null default '',
  title       text        not null check (char_length(title) between 2 and 120),
  -- The chapter's one line in Uzbek, as the book prints it under the title.
  subtitle    text        not null default '',
  -- The chapter opener's rule cards: [{"title": "...", "text": "..."}], where
  -- text may carry **bold** and *italic* and nothing else. Never HTML.
  rules       jsonb       not null default '[]'::jsonb check (jsonb_typeof(rules) = 'array'),
  tip         text        not null default '',
  sort_order  integer     not null default 0,
  unique (book_id, slug)
);

create table if not exists public.book_questions (
  chapter_id  text        not null references public.book_chapters (id) on delete cascade,
  -- The number printed in the book. A teacher says "chapter 3, number 27" in
  -- class, and that has to be the number on the screen as well.
  number      integer     not null check (number between 1 and 2000),
  -- No "on delete" rule, like every other link to this table: removing a bank
  -- question that a book still prints must fail loudly, not leave a hole.
  question_id text        not null references public.questions (id),
  -- The book's Uzbek solution, one string per step, same marks as rules above.
  steps       jsonb       not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  primary key (chapter_id, number)
);

create index if not exists book_questions_question_idx on public.book_questions (question_id);

create table if not exists public.course_students (
  -- The email as it is COMPARED: lower case, and for Gmail without the dots
  -- and the +tag that Gmail itself ignores (src/lib/course-email.ts). It is
  -- the primary key so that adding somebody twice is not two rows.
  email_key   text primary key check (email_key = lower(email_key) and position('@' in email_key) > 1),
  -- The email as staff typed it, which is how they will look for it.
  email       text        not null check (char_length(email) between 3 and 254),
  -- Who opened the books for them. Kept when that member of staff goes.
  added_by    text        references public.profiles (id) on delete set null,
  added_at    timestamptz not null default now(),
  -- The first time this student opened a book. Empty means they never got in,
  -- which on the admin screen is how a mistyped email gives itself away.
  opened_at   timestamptz
);

-- The admin screen lists newest first.
create index if not exists course_students_added_idx on public.course_students (added_at desc);

-- Closed to the browser, like every table here: row level security on, no
-- policy, and nothing granted. The Uzbek solutions are what a student joins the
-- course for and course_students is a list of children's emails, so both are
-- read only by the server, after it has checked who is asking.
alter table public.books           enable row level security;
alter table public.book_chapters   enable row level security;
alter table public.book_questions  enable row level security;
alter table public.course_students enable row level security;

revoke all on table public.books           from public, anon, authenticated;
revoke all on table public.book_chapters   from public, anon, authenticated;
revoke all on table public.book_questions  from public, anon, authenticated;
revoke all on table public.course_students from public, anon, authenticated;

comment on table public.books is
  'SAT TOP''s own books. Everybody may see that a published book exists; only course_students (and staff) may open it.';
comment on table public.book_chapters is
  'Chapters of a book with their Uzbek rules and tip. rules is [{title, text}]; text is plain text with ** and * marks, never HTML.';
comment on table public.book_questions is
  'Which bank question stands at which printed number, and the book''s Uzbek solution to it. The question itself lives in public.questions only.';
comment on table public.course_students is
  'Emails the books are open for, added by staff on /app/admin/students. Matched against profiles.email, which mirrors the confirmed email a student signs in with.';

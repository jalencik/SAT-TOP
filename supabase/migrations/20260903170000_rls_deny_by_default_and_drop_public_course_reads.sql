-- Two things, and the first one is not what the audit thought it was.
--
-- 1. RLS IS ALREADY ON EVERYWHERE - BUT ONLY BY ACCIDENT OF HOSTING.
--
-- Two separate audits reported "RLS is disabled on 28 tables". Measured
-- against the live database on 2026-09-03, that is false: all 38 tables in
-- public have relrowsecurity = true. The audits read these migration files,
-- which genuinely never say `enable row level security` for most tables, and
-- inferred the live state from them.
--
-- What actually turns it on is a Supabase event trigger:
--
--   evtname   ensure_rls
--   evtevent  ddl_command_end
--   proname   rls_auto_enable
--
-- It fires on every `create table` in this project and enables RLS behind our
-- backs. So production is protected, and the repository does not know it.
--
-- That gap is the real defect. `supabase/migrations/` is the only description
-- of this schema that is under version control, and restoring from it onto a
-- plain Postgres - or any Supabase project whose bootstrap differs - would
-- produce 28 tables with RLS OFF and full `anon` grants. The statements below
-- are therefore no-ops against production today and the entire protection on
-- a rebuild. `enable row level security` is idempotent, so running them
-- changes nothing that is already correct.
--
-- Why this matters so much here: measured the same day, `anon` holds FULL
-- privileges on all 38 tables -
--
--   relacl:  anon=arwdDxtm/postgres
--   has_table_privilege('anon', <table>, 'SELECT')  ->  38 of 38
--   has_table_privilege('anon', <table>, 'INSERT')  ->  38 of 38
--
-- so RLS is not defence in depth here, it is the whole defence. Revoking
-- those grants instead was considered and rejected: PostgREST needs them to
-- work at all, and Supabase's own tooling re-grants them.
--
-- CLAUDE.md non-negotiable #3 ("every DB read of user data filters by the
-- signed-in user's id") is honoured perfectly in application code and, until
-- this file, was enforced nowhere in the database. Deny-by-default makes the
-- application filter the ONLY path rather than merely the intended one.

alter table public.ai_explain_requests      enable row level security;
alter table public.ai_explanations          enable row level security;
alter table public.ai_refusals              enable row level security;
alter table public.bug_reports              enable row level security;
alter table public.community_blocks         enable row level security;
alter table public.community_message_reads  enable row level security;
alter table public.community_messages       enable row level security;
alter table public.community_rate_limits    enable row level security;
alter table public.course_chapters          enable row level security;
alter table public.course_quiz_questions    enable row level security;
alter table public.course_quizzes           enable row level security;
alter table public.course_resources         enable row level security;
alter table public.courses                  enable row level security;
alter table public.mock_annotations         enable row level security;
alter table public.mock_answers             enable row level security;
alter table public.mock_modules             enable row level security;
alter table public.mock_questions           enable row level security;
alter table public.mock_session_modules     enable row level security;
alter table public.mock_sessions            enable row level security;
alter table public.mocks                    enable row level security;
alter table public.past_paper_annotations   enable row level security;
alter table public.past_paper_attempts      enable row level security;
alter table public.past_paper_questions     enable row level security;
alter table public.past_paper_scores        enable row level security;
alter table public.past_paper_sections      enable row level security;
alter table public.past_papers              enable row level security;
alter table public.practice_checkpoints     enable row level security;
alter table public.practice_sessions        enable row level security;
alter table public.profiles                 enable row level security;
alter table public.question_annotations     enable row level security;
alter table public.question_attempts        enable row level security;
alter table public.questions                enable row level security;
alter table public.sat_exam_dates           enable row level security;
alter table public.site_content             enable row level security;
alter table public.support_messages         enable row level security;
alter table public.support_threads          enable row level security;
alter table public.vocabulary_progress      enable row level security;
alter table public.vocabulary_words         enable row level security;

-- No policies are added. Every read and write in this application goes through
-- the SERVICE ROLE client (src/lib/supabase/server.ts), which bypasses RLS
-- entirely - all ~220 `.from(` sites and all 4 `.rpc(` sites in src/ resolve
-- to it. RLS enabled with no policy means anon and authenticated are denied by
-- default, which is the correct posture for a table the browser never
-- legitimately reads. That is not a new idea here; it is exactly what
-- 20260902040000_drop_public_read_on_quiz_answer_key.sql concluded for the one
-- table it touched, and it generalises to 37 of the 38.
--
-- The 38th is community_messages - see the end of this file.

-- 2. THE FOUR POLICIES THAT ACTUALLY LEAK, AND WHY DROPPING THEM IS SAFE.
--
-- These are the only real exposure. RLS is ROW level, not column level, and
-- `using (true)` matches every row - so a draft course's title, teacher,
-- video_id, price and cover_url, plus its chapters, its resource PDFs and its
-- quiz titles, are all readable by the anon role. courses.status is
-- constrained to ('draft','published') and the policy does not look at it.
--
-- This is the same class of bug 20260902040000 fixed on course_quiz_questions,
-- left behind on that table's four siblings.
--
-- WHY DROPPING RATHER THAN REWRITING TO `using (status = 'published')`:
-- nothing reads these tables through PostgREST. /courses is not under /app, so
-- src/proxy.ts never protects it, and a signed-out visitor gets a
-- SERVER-RENDERED page - getCourses() in src/lib/courses.ts is a service-role
-- read that already applies .eq("status","published"). The catalogue is public
-- because the server renders it for anonymous visitors, NOT because anon can
-- query the table. A scoped policy would be more code to maintain for a
-- capability nothing uses.
--
-- The owner's standing decision that courses stay open is preserved exactly:
-- this adds NO authentication gate and NO payment gate. A signed-out visitor
-- sees published courses before and after.

drop policy if exists "courses are publicly readable"          on public.courses;
drop policy if exists "course chapters are publicly readable"  on public.course_chapters;
drop policy if exists "course resources are publicly readable" on public.course_resources;
drop policy if exists "course quizzes are publicly readable"   on public.course_quizzes;

-- site_content has no draft concept, so it leaks nothing on that axis, but the
-- policy is equally dead: src/lib/site-content.ts reads it service-role for
-- the landing page. Removed for the same reason - a permissive policy nothing
-- relies on is a standing invitation to a future leak when a column with a
-- different sensitivity is added to the table.
drop policy if exists "site content is publicly readable" on public.site_content;

-- DELIBERATELY UNTOUCHED: community_messages.
--
-- Its `using (true)` policy to anon is the one that is load-bearing.
-- CommunityChat.tsx subscribes to Realtime Postgres Changes on this table, and
-- Realtime evaluates RLS before forwarding an event - so RLS must stay ON and
-- the policy must stay, scoped to anon. It cannot be narrowed to
-- `to authenticated`: authentication here is Clerk, the browser holds no
-- Supabase JWT, and createBrowserSupabaseClient() passes no accessToken, so
-- that subscriber's role is always anon. Narrowing it would silently kill live
-- chat updates - no error, no console warning, other people's messages simply
-- stop appearing until the page is refreshed.
--
-- The row content is not the exposure it looks like: the subscription discards
-- the payload and calls router.refresh(), and message bodies come back through
-- the server render in src/lib/community.ts with the real role and ownership
-- checks applied.

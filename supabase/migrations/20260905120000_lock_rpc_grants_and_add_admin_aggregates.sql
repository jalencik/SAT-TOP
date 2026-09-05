-- Two things, both found by the 2026-09-05 launch audit against the LIVE
-- database (not the migration files - see the note at the bottom on why those
-- disagree).
--
-- 1. LOCK THE RPC GRANTS. Measured with has_function_privilege on
--    2026-09-05: anon could EXECUTE question_filter_tree, question_filter_count,
--    question_item_stats and community_claim_post_slot. Every one of them
--    takes p_user_id as a parameter and none of them checks it against a
--    session, because they are only ever meant to be called by the server
--    with the Clerk id it has already verified. Through PostgREST with the
--    public anon key, that is "read any student's per-skill answer history"
--    and "consume any student's community post slot". question_filter_draw
--    was the only one locked down properly; this does the same to the rest.
--
--    Why the earlier revokes did not stick: 20260902070000 ran
--    `revoke all ... from public; grant execute ... to authenticated,
--    service_role` for question_item_stats, and anon still has EXECUTE live.
--    Whatever the path (a direct grant to anon at some point, or a recreate
--    outside these files), the fix is the same and is idempotent: revoke from
--    PUBLIC, anon AND authenticated by name, then grant service_role alone.
--    The app never uses Supabase auth, so `authenticated` has no business
--    holding anything either - every RPC call goes through the service-role
--    client in src/lib/supabase/server.ts.
--
--    handle_new_vocabulary_word() and rls_auto_enable() are trigger functions
--    and are left alone.
--
-- 2. THREE READ-ONLY AGGREGATES for reads that were unbounded:
--    - getChoiceStats (src/lib/practice-session.ts) selected every attempt
--      row for a question and counted in JavaScript. Supabase caps an
--      unbounded select at 1,000 rows silently, so the "N% of students chose
--      B" figure would go quietly wrong on any question past 1,000 attempts -
--      at 10,000 students that is every popular question.
--    - listAccounts (src/lib/admin.ts) paged through EVERY attempt row in the
--      table to fold per-student totals, on every load of the admin accounts
--      page. Fine at 124 attempts; a full-table read at a million.
--    - The accounts page header counted registered/active/staff by fetching
--      every profile row (capped at 1,000).
--    All three are security invoker, service_role only, and use the indexes
--    that already exist (question_attempts_question_idx,
--    question_attempts_user_idx).

-- ---------------------------------------------------------------- grants

revoke all on function public.question_filter_tree(text, text) from public, anon, authenticated;
grant execute on function public.question_filter_tree(text, text) to service_role;

revoke all on function public.question_filter_count(text, text, text[], text[], text[], boolean) from public, anon, authenticated;
grant execute on function public.question_filter_count(text, text, text[], text[], text[], boolean) to service_role;

revoke all on function public.question_filter_draw(text, text, text[], text[], text[], boolean, integer) from public, anon, authenticated;
grant execute on function public.question_filter_draw(text, text, text[], text[], text[], boolean, integer) to service_role;

revoke all on function public.question_item_stats(text[]) from public, anon, authenticated;
grant execute on function public.question_item_stats(text[]) to service_role;

revoke all on function public.community_claim_post_slot(text, integer) from public, anon, authenticated;
grant execute on function public.community_claim_post_slot(text, integer) to service_role;

-- ------------------------------------------------------------ aggregates

-- How many students currently have each choice selected on one question.
-- Replaces a JavaScript fold over an unbounded select.
create or replace function public.question_choice_counts(p_question_id text)
returns table (choice text, n bigint)
language sql
stable
security invoker
as $$
  select a.selected_choice as choice, count(*) as n
  from public.question_attempts a
  where a.question_id = p_question_id
    and a.selected_choice is not null
  group by a.selected_choice;
$$;

revoke all on function public.question_choice_counts(text) from public, anon, authenticated;
grant execute on function public.question_choice_counts(text) to service_role;

-- Per-student totals for the accounts page, for ONE page of students at a
-- time rather than the whole table. answered counts rows with an answer;
-- correct counts rows marked correct; last_active_at is the latest answer.
create or replace function public.admin_account_stats(p_user_ids text[])
returns table (user_id text, answered bigint, correct bigint, last_active_at timestamptz)
language sql
stable
security invoker
as $$
  select a.user_id,
         count(*) filter (where a.answered_at is not null) as answered,
         count(*) filter (where a.is_correct is true) as correct,
         max(a.answered_at) as last_active_at
  from public.question_attempts a
  where a.user_id = any(p_user_ids)
  group by a.user_id;
$$;

revoke all on function public.admin_account_stats(text[]) from public, anon, authenticated;
grant execute on function public.admin_account_stats(text[]) to service_role;

-- The three numbers in the accounts page header, computed in SQL instead of
-- by fetching every profile row. active = students with at least one answer.
create or replace function public.admin_accounts_summary()
returns table (registered bigint, staff bigint, active bigint)
language sql
stable
security invoker
as $$
  select
    (select count(*) from public.profiles) as registered,
    (select count(*) from public.profiles where role <> 'student') as staff,
    (select count(distinct a.user_id) from public.question_attempts a where a.answered_at is not null) as active;
$$;

revoke all on function public.admin_accounts_summary() from public, anon, authenticated;
grant execute on function public.admin_accounts_summary() to service_role;

-- ON MIGRATION HISTORY. Never diff these filenames against
-- supabase_migrations.schema_migrations: the applied version ids are
-- timestamps Supabase generated at apply time and do not match the numbers in
-- these filenames. The only reliable check is whether the OBJECTS exist - for
-- this file, `select has_function_privilege('anon', 'public.question_filter_tree(text,text)', 'EXECUTE')`
-- must be false and `public.admin_accounts_summary()` must exist.

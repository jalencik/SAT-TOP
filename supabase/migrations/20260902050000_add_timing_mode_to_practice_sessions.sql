-- Timing modes for the question bank. A run remembers the mode it was started
-- in, so the per-question clock survives a reload, a resume, and a Continue
-- into the next set.
--
-- Its own column rather than a key inside filters jsonb, deliberately.
-- practice_sessions.filters is a QUERY SPEC - it is fed straight back into
-- getFilteredQuestionIds to decide which questions a run draws from. A timing
-- mode changes nothing about the draw, only how long each question is worth
-- once drawn. session_length is the existing precedent: also a per-run option,
-- also its own text column with a default, also not part of the draw.
--
-- 'without' is the default because that is what every run created before this
-- column existed effectively was - untimed - and because the owner asked for
-- untimed to stay the default for new runs. Existing rows therefore need no
-- backfill; the column default already describes them correctly.
--
-- The CHECK is the real guard. A server action is a public endpoint and a
-- TypeScript union is erased at runtime, so the database is the only thing
-- that actually stops a hand-crafted request writing a junk mode.
alter table public.practice_sessions
  add column if not exists timing_mode text not null default 'without';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.practice_sessions'::regclass
      and conname = 'practice_sessions_timing_mode_check'
  ) then
    alter table public.practice_sessions
      add constraint practice_sessions_timing_mode_check
        check (timing_mode in ('without', 'easy', 'normal', 'hard'));
  end if;
end $$;

comment on column public.practice_sessions.timing_mode is
  'Per-question timing mode this run was started in: without (untimed, the default), easy, normal (real SAT pace), or hard. Read by the practice screen to compute each question''s allotment from its section, difficulty and question type - see src/lib/practice-timing.ts.';

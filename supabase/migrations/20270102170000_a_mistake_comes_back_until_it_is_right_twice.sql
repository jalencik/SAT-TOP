-- THE MISTAKE NOTEBOOK (SAT TOP Pro, 2027-01-02).
--
-- Every wrong answer goes into the student's notebook with its skill. It stays
-- open until the student gets that skill right twice in a row afterwards: a
-- right answer moves the entry for that very question forward, or, when the
-- question was something else, the oldest open entry of the same skill. A wrong
-- answer on the question puts its entry back to zero. So a mistake leaves the
-- notebook only once the method is learnt, not once the letter is remembered.
--
-- Practice answers arrive by the trigger below, inside the same statement that
-- saves the answer, so nothing in the app has to remember to do it. Mock
-- mistakes are added by the app when the results of a mock are opened
-- (source = 'mock'), because a mock's answers are graded there and not in
-- question_attempts.
--
-- Safe to run more than once.

create table if not exists public.notebook_entries (
  user_id         text not null,
  question_id     text not null references public.questions (id),
  section         text not null check (section in ('math', 'rw')),
  skill           text not null,
  source          text not null default 'practice' check (source in ('practice', 'mock')),
  right_in_a_row  smallint not null default 0,
  added_at        timestamptz not null default now(),
  last_seen_at    timestamptz,
  cleared_at      timestamptz,
  primary key (user_id, question_id)
);

create index if not exists notebook_entries_open_idx
  on public.notebook_entries (user_id, skill, added_at)
  where cleared_at is null;

alter table public.notebook_entries enable row level security;
revoke all on table public.notebook_entries from public, anon, authenticated;

comment on table public.notebook_entries is
  'The mistake notebook: one row per question a student got wrong. Open while cleared_at is null; cleared after two right answers in a row on the same skill. Written by notebook_after_answer on question_attempts and by the app for mock mistakes.';

create or replace function public.notebook_after_answer()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  q_section text;
  q_skill   text;
  target    text;
begin
  if new.is_correct is null then
    return null;
  end if;
  -- A row touched without a new answer (a mark, a save, a pick) is not an answer.
  if tg_op = 'UPDATE'
     and new.answered_at is not distinct from old.answered_at
     and new.is_correct is not distinct from old.is_correct then
    return null;
  end if;

  select section, skill into q_section, q_skill from public.questions where id = new.question_id;
  if q_skill is null then
    return null;
  end if;

  if new.is_correct is false then
    insert into public.notebook_entries (user_id, question_id, section, skill, source, right_in_a_row, added_at, last_seen_at)
    values (new.user_id, new.question_id, q_section, q_skill, 'practice', 0, now(), now())
    on conflict (user_id, question_id) do update
      set right_in_a_row = 0,
          cleared_at     = null,
          last_seen_at   = now();
    return null;
  end if;

  -- A right answer: this question's own open entry, else the oldest open one of the skill.
  select e.question_id into target
  from public.notebook_entries e
  where e.user_id = new.user_id
    and e.cleared_at is null
    and (e.question_id = new.question_id or e.skill = q_skill)
  order by (e.question_id = new.question_id) desc, e.added_at asc
  limit 1;

  if target is not null then
    update public.notebook_entries
    set right_in_a_row = right_in_a_row + 1,
        last_seen_at   = now(),
        cleared_at     = case when right_in_a_row + 1 >= 2 then now() else null end
    where user_id = new.user_id and question_id = target;
  end if;
  return null;
end;
$$;

drop trigger if exists notebook_after_answer on public.question_attempts;
create trigger notebook_after_answer
  after insert or update on public.question_attempts
  for each row execute function public.notebook_after_answer();

-- Everything already missed, so the notebook does not start empty. A question
-- whose standing answer is now right has one right answer behind it already.
insert into public.notebook_entries (user_id, question_id, section, skill, source, right_in_a_row, added_at, last_seen_at)
select a.user_id, a.question_id, q.section, q.skill, 'practice',
       case when a.is_correct is true then 1 else 0 end,
       coalesce(a.answered_at, a.updated_at, now()),
       coalesce(a.answered_at, a.updated_at, now())
from public.question_attempts a
join public.questions q on q.id = a.question_id
where a.wrong_count > 0 or a.is_correct is false
on conflict (user_id, question_id) do nothing;

-- The cards of a student's open entries, as the Mistakes list draws them.
create or replace function public.notebook_question_cards(p_user_id text)
returns table (
  id             text,
  section        text,
  domain         text,
  skill          text,
  difficulty     text,
  card_html      text,
  source         text,
  right_in_a_row smallint,
  added_at       timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select q.id,
         q.section,
         q.domain,
         q.skill,
         q.difficulty,
         left(
           regexp_replace(
             regexp_replace(
               case when q.section = 'rw' then coalesce(q.stimulus_html, q.stem_html)
                    else concat_ws(' ', q.stimulus_html, q.stem_html) end,
             '<figure.*?</figure>', ' ', 'gi'),
           '<svg.*?</svg>', ' ', 'gi'),
         case when q.section = 'rw' then 1200 else 4000 end) as card_html,
         e.source,
         e.right_in_a_row,
         e.added_at
  from public.notebook_entries e
  join public.questions q on q.id = e.question_id
  where e.user_id = p_user_id
    and e.cleared_at is null
  order by e.added_at asc
  limit 1000;
$$;

revoke all on function public.notebook_question_cards(text) from public, anon, authenticated;
grant execute on function public.notebook_question_cards(text) to service_role;

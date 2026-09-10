-- BUILDING A MOCK'S SIX PARTS, ALL OR NOTHING, IN ONE ROUND TRIP.
--
-- The owner can name a mock in the admin panel but cannot fill it: the six
-- parts came only from scripts/generate-mock.ts, a command he has no way to
-- run. So every mock he created was permanently unpublishable and the screen
-- told him to run a file.
--
-- WHY THIS IS A DATABASE FUNCTION AND NOT A SERVER ACTION LOOP. Three reasons,
-- and each one on its own is decisive:
--
--   1. ATOMICITY. Filling a mock is 6 module rows plus 147 question rows. A
--      Server Action doing that with supabase-js has no transaction, so a
--      failure partway leaves a module row with no questions behind it - and
--      that shape PASSES the publish guard, which only counted module rows.
--      A student would then start a real exam and hit an empty part. A
--      function body is one transaction: it all lands or none of it does.
--
--   2. TIME. The same work from Node is ~57 selects plus 13 inserts, each a
--      network round trip to the database. Netlify's synchronous functions
--      give a request about ten seconds. This is one call.
--
--   3. THE 1000-ROW CAP. The script excluded already-used questions with an
--      unpaginated PostgREST select over mock_questions, and PostgREST stops
--      at 1000 rows. That table holds 735 today and every mock adds 147, so
--      the seventh mock would have silently started reusing questions that
--      were already in another paper - with no error, just a quietly broken
--      guarantee. SQL has no such cap.
--
-- THE FUNCTION KNOWS NOTHING ABOUT THE SAT. It is handed a spec as JSON and
-- told "fill these buckets from unused questions". The blueprint - the domain
-- counts, the adaptive easy/hard split, the 32 and 35 minute limits - lives in
-- exactly one place, src/lib/mock-blueprint.ts, and both the admin button and
-- the CLI script pass it in. Embedding it here would have created a second
-- copy that could drift from the first, and the copy students actually sit
-- would be whichever one nobody was checking.

create or replace function public.build_mock_parts(p_mock_id uuid, p_spec jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_module     jsonb;
  v_pick       jsonb;
  v_module_id  uuid;
  v_section    text;
  v_variant    text;
  v_module_no  smallint;
  v_time_limit integer;
  v_domain     text;
  v_difficulty text;
  v_need       integer;
  v_found      integer;
  v_part       text[];
  v_chosen     text[];
  v_taken      text[];
  v_modules    integer := 0;
  v_total      integer := 0;
begin
  if not exists (select 1 from public.mocks where id = p_mock_id) then
    raise exception 'MOCK_NOT_FOUND';
  end if;

  -- Idempotent by refusal rather than by overwrite. Pressing Build twice must
  -- never double a mock's parts, and it must never silently discard a paper a
  -- student may already have sat.
  if exists (select 1 from public.mock_modules where mock_id = p_mock_id) then
    raise exception 'MOCK_ALREADY_BUILT';
  end if;

  -- Every question used by ANY mock, draft or published. Deliberately
  -- conservative: a question must never appear in two papers, because a
  -- student who sits both would get a free answer and a meaningless score.
  select coalesce(array_agg(distinct question_id), array[]::text[])
    into v_taken
    from public.mock_questions;

  for v_module in select value from jsonb_array_elements(p_spec)
  loop
    v_section    := v_module ->> 'section';
    v_variant    := v_module ->> 'variant';
    v_module_no  := (v_module ->> 'module_no')::smallint;
    v_time_limit := (v_module ->> 'time_limit_sec')::integer;
    v_chosen     := array[]::text[];

    for v_pick in select value from jsonb_array_elements(v_module -> 'picks')
    loop
      v_domain     := v_pick ->> 'domain';
      v_difficulty := v_pick ->> 'difficulty';
      v_need       := (v_pick ->> 'count')::integer;

      select coalesce(array_agg(q.id), array[]::text[])
        into v_part
        from (
          select id
            from public.questions
           where section = v_section
             and domain = v_domain
             and difficulty = v_difficulty
             and not (id = any (v_taken))
           order by random()
           limit v_need
        ) q;

      v_found := coalesce(array_length(v_part, 1), 0);

      -- The bank is finite, so running out is an ordinary outcome rather than
      -- a fault. The message carries the exact bucket so the admin screen can
      -- tell the owner WHICH kind of question ran out and how many are left,
      -- instead of showing him "something went wrong".
      if v_found < v_need then
        raise exception 'NOT_ENOUGH_QUESTIONS|%|%|%|%|%',
          v_section, v_domain, v_difficulty, v_need, v_found;
      end if;

      -- Added to v_taken as well as v_chosen so two modules in the SAME build
      -- cannot both pick the same question.
      v_taken  := v_taken || v_part;
      v_chosen := v_chosen || v_part;
    end loop;

    insert into public.mock_modules
      (mock_id, section, module_no, variant, time_limit_sec, question_count)
    values
      (p_mock_id, v_section, v_module_no, v_variant, v_time_limit, array_length(v_chosen, 1))
    returning id into v_module_id;

    -- Shuffled across the whole module, so a student does not meet all the
    -- Algebra questions first and then all the Geometry - the real exam
    -- interleaves domains, and a predictable order would teach the wrong habit.
    insert into public.mock_questions (mock_module_id, position, question_id)
    select v_module_id, (s.rn - 1)::integer, s.id
      from (
        select id, row_number() over (order by random()) as rn
          from unnest(v_chosen) as id
      ) s;

    v_modules := v_modules + 1;
    v_total   := v_total + array_length(v_chosen, 1);
  end loop;

  return jsonb_build_object('modules', v_modules, 'questions', v_total);
end;
$$;

-- HOW MANY MORE MOCKS THE BANK CAN STILL SUPPLY.
--
-- A mock spends 147 questions and can never reuse one, so the answer to "can I
-- build another?" is a real number that shrinks. The admin screen shows it
-- BEFORE the owner presses Build, because finding out by pressing a button and
-- reading a refusal is a worse way to learn that the bank is nearly empty.
--
-- Answered per (section, domain, difficulty) bucket because the pool is shared
-- across the six modules: the smallest unused/needed ratio is the true limit,
-- and the bucket it comes from is the one worth telling him about.
create or replace function public.mock_build_headroom(p_spec jsonb)
returns jsonb
language plpgsql
stable
as $$
declare
  v_taken  text[];
  v_min    integer;
  v_bucket jsonb;
begin
  select coalesce(array_agg(distinct question_id), array[]::text[])
    into v_taken
    from public.mock_questions;

  with demand as (
    select m.value ->> 'section'                as section,
           p.value ->> 'domain'                 as domain,
           p.value ->> 'difficulty'             as difficulty,
           sum((p.value ->> 'count')::integer)  as need
      from jsonb_array_elements(p_spec) m,
           jsonb_array_elements(m.value -> 'picks') p
     group by 1, 2, 3
  ),
  supply as (
    select d.section,
           d.domain,
           d.difficulty,
           d.need,
           (select count(*)
              from public.questions q
             where q.section = d.section
               and q.domain = d.domain
               and q.difficulty = d.difficulty
               and not (q.id = any (v_taken))) as unused
      from demand d
  )
  select min(s.unused / s.need)::integer,
         (select jsonb_build_object(
                   'section', t.section,
                   'domain', t.domain,
                   'difficulty', t.difficulty,
                   'unused', t.unused,
                   'needPerMock', t.need)
            from supply t
           order by t.unused / t.need asc, t.unused asc
           limit 1)
    into v_min, v_bucket
    from supply s;

  return jsonb_build_object('mocksRemaining', coalesce(v_min, 0), 'tightest', v_bucket);
end;
$$;

-- Deny by default, exactly as the rest of this schema does: students and
-- anonymous visitors must never be able to spend 147 questions out of the bank
-- or enumerate which ones are still unused. Only the service role - which is
-- reachable only from the server, behind requireStaffAdmin - may execute these.
revoke all on function public.build_mock_parts(uuid, jsonb) from public;
revoke all on function public.mock_build_headroom(jsonb) from public;
revoke all on function public.build_mock_parts(uuid, jsonb) from anon, authenticated;
revoke all on function public.mock_build_headroom(jsonb) from anon, authenticated;
grant execute on function public.build_mock_parts(uuid, jsonb) to service_role;
grant execute on function public.mock_build_headroom(jsonb) to service_role;

-- Focus-mode strikes, counted on the server instead of in a React ref.
--
-- THE HOLE THIS CLOSES. The mock exam's three-strike rule lived entirely in
-- the browser: strikeTrackerRef in ExamScreen.tsx. Only the THIRD strike
-- reached the server, through terminateModuleForViolations. So the count
-- itself never survived a reload - a student on their second strike could
-- press F5 and be back to zero, forever, and the rule was enforceable only
-- against someone who did not think to try. Reported and left open through
-- several audits as "enforceable against a careless student, not a determined
-- one". This is the fix.
--
-- WHERE THE COUNT LIVES. On mock_session_modules, not on mock_sessions: a
-- strike belongs to the module a student was sitting when it happened, and a
-- fresh module legitimately starts from zero. The row already exists for every
-- module of every attempt, is already keyed by (session_id, mock_module_id),
-- and is already the thing submit and terminate write to.
--
-- WHY AN RPC AND NOT AN UPDATE FROM THE APP. Two tabs of the same exam, or one
-- tab retrying after a dropped connection, must not both read 1 and both write
-- 2. `set violation_count = violation_count + 1` inside a single statement is
-- atomic in Postgres; a read-then-write from the application is not. The
-- function also does the authorisation and the liveness check in the same
-- statement, so there is no window between "is this the live module" and
-- "charge it".

alter table public.mock_session_modules
  add column if not exists violation_count integer not null default 0;

comment on column public.mock_session_modules.violation_count is
  'Focus-mode strikes charged against this module. Server-authoritative: the browser displays it but never decides it. Reset is impossible by design - there is no path that lowers it.';

-- Charges one strike against the live module of one attempt and returns the
-- new total. Returns no row when the caller does not own the session, when the
-- named module is not the one currently live, or when it has already been
-- submitted - all three of which mean "this browser is out of date", not "this
-- is an error", so the caller simply refreshes its state.
--
-- p_seq is the module the BROWSER believes it is sitting. Without it, a stale
-- tab whose old timer fires could charge a strike against a module the student
-- has since moved on to - the same class of bug that was fixed for submit and
-- terminate by scoping them to a seq.
create or replace function public.mock_charge_violation(
  p_session_id uuid,
  p_user_id text,
  p_seq smallint
)
returns table (violation_count integer, seq smallint)
language sql
volatile
security invoker
as $$
  update public.mock_session_modules m
     set violation_count = m.violation_count + 1
   where m.session_id = p_session_id
     and m.seq = p_seq
     and m.submitted_at is null
     and exists (
       select 1
         from public.mock_sessions s
        where s.id = m.session_id
          and s.user_id = p_user_id
          and s.status = 'in_progress'
          and s.current_module_id = m.mock_module_id
     )
  returning m.violation_count, m.seq;
$$;

-- Same posture as every other function here: the app reaches Postgres only
-- through the service-role client, so nothing else needs to execute this.
revoke all on function public.mock_charge_violation(uuid, text, smallint) from public, anon, authenticated;
grant execute on function public.mock_charge_violation(uuid, text, smallint) to service_role;

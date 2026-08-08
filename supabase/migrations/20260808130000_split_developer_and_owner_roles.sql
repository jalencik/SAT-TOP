-- Wave 2 follow-up: split the single top role into Developer and Owner.
--
-- The owner's own words: "developer gets everything on the admin panel,
-- which in case it is gonna be me jaloliddin2009applicant@gmail.com and i
-- will assign roles myself, owner gets everything except assigning roles."
--
-- This is a NEW migration on purpose. 20260808120000 already ran against the
-- live database and must never be edited (CLAUDE.md non-negotiable #2).
--
-- Inspected the live table before writing this: profiles.role currently holds
-- 'owner', 'admin', 'math_mentor', 'english_mentor', 'student'. The remap:
--
--   existing 'owner' rows -> 'developer'   today's top tier keeps its exact
--                                           power, only the name changes.
--   existing 'admin' rows -> 'owner'       the new second tier - full admin
--                                           panel minus assigning roles -
--                                           is exactly what 'admin' already
--                                           had, so this is a rename too.
--
-- A single CASE update reads every row's OLD value before writing any of
-- them, so 'owner'->'developer' and 'admin'->'owner' cannot collide with
-- each other regardless of row order.
--
-- Guarded by checking the constraint definition first: rerunning the plain
-- UPDATE a second time would incorrectly promote former-admin rows (already
-- correctly sitting at 'owner') up to 'developer', since they now match
-- `role = 'owner'` themselves. Wrapping the whole drop+remap+add in "only if
-- 'developer' is not already an allowed value" makes the file safe to run
-- more than once, the same idempotency the previous migration already relies
-- on.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check'
      and pg_get_constraintdef(oid) like '%developer%'
  ) then
    alter table public.profiles drop constraint if exists profiles_role_check;

    update public.profiles
    set role = case role
      when 'owner' then 'developer'
      when 'admin' then 'owner'
      else role
    end
    where role in ('owner', 'admin');

    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('developer', 'owner', 'math_mentor', 'english_mentor', 'student'));
  end if;
end $$;

-- default stays 'student' - unaffected, already set by 20260808120000.

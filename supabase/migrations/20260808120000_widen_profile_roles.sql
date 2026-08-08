-- Wave 2: the role system grows from two roles (member, admin) to five -
-- Developer/Owner, Admin, Math Mentor, English Mentor, Student - so mentors
-- can get their own scoped access without full admin rights.
--
-- This is a NEW migration on purpose. 20260806000000 already created
-- public.profiles against the live database and must never be edited
-- (CLAUDE.md non-negotiable #2).
--
-- Inspected the live table before writing this: 4 rows exist today, 2
-- 'member' and 2 'admin'. Both remapping steps below are safe for that data:
--
--   'member' -> 'student'   is a pure rename, so every existing row stays
--                            valid under the new constraint.
--
--   existing 'admin' rows   are left as 'admin'. No row is auto-promoted to
--                            'owner' here, because knowing WHICH admin is the
--                            site owner is an application-level fact (the
--                            OWNER_EMAILS env var, see src/lib/profile.ts),
--                            not something this SQL file can see - and a real
--                            user's email address does not belong in a
--                            migration that lives in version control. The one
--                            existing owner is promoted the same way the one
--                            existing admin originally was: by env-driven
--                            bootstrap, re-asserted on every sync so the
--                            owner can never be locked out of their own app
--                            by an admin's mistake.
--
-- Order matters: the old constraint only allows ('member', 'admin'), so the
-- data rename below must happen strictly between dropping it and adding the
-- new one - never while the old constraint is still in force.

alter table public.profiles drop constraint if exists profiles_role_check;

update public.profiles set role = 'student' where role = 'member';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('owner', 'admin', 'math_mentor', 'english_mentor', 'student'));
  end if;
end $$;

alter table public.profiles alter column role set default 'student';

-- Staff-side read tracking for support threads, mirroring support_messages'
-- existing student-side read_by_user column. Without this, the admin
-- Messages count could only show open-vs-closed thread status, which is not
-- the same thing as unread: replyToThread() reopens a thread on every
-- reply, including a staff member's own, so a thread staff just personally
-- answered looked identical to one holding a genuinely new unread student
-- message.
--
-- Null means "never opened by any staff member yet" - deliberately not
-- defaulted to now(), or a thread's very first student message would never
-- register as unread.
alter table public.support_threads
  add column if not exists last_read_by_staff_at timestamptz;

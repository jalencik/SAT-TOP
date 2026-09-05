-- Hardening for client_errors, from the 2026-09-06 pre-launch audit.
--
-- Two problems with the table as first shipped, both found by agents probing
-- the live site rather than by reading the code:
--
-- 1. THE RATE LIMIT DID NOT COVER ANONYMOUS CALLERS. reportClientError is a
--    "use server" export, which makes it a public HTTP endpoint, and the
--    throttle sat inside `if (userId)`. An auditor extracted the action id
--    from the public bundle and POSTed to sattop.uz with no cookies; the row
--    was written. The application-side fix is in src/lib/client-errors.ts (a
--    global window cap plus a dedupe); this index is what makes the checks
--    that fix relies on cheap enough to run on the error path.
--
-- 2. THE RATE-LIMIT QUERY HAD NO USABLE INDEX. It filters
--    (user_id = ?, created_at > ?) and the table had only created_at indexes,
--    so Postgres rechecked user_id row by row. Self-amplifying: the exact
--    condition the throttle exists to survive - a storm of rows - is what made
--    the throttle slow.
--
-- server_message exists because in a PRODUCTION build React refuses to send a
-- server-render error's real text to the browser; every such failure arrives
-- at the boundary as the same 252-character placeholder. src/instrumentation.ts
-- captures the real one server-side and writes it here, keyed by the digest
-- both sides see. Without it the Errors page can say that something broke but
-- never what.

alter table public.client_errors
  add column if not exists server_message text;

comment on column public.client_errors.server_message is
  'The real Error message, captured server-side by instrumentation.ts onRequestError and matched by digest. React replaces the browser-visible message with a fixed placeholder in production builds, so this is the only place the actual failure is legible.';

-- Serves the per-caller throttle: (user_id = ?, created_at > ?).
create index if not exists client_errors_user_recent_idx
  on public.client_errors (user_id, created_at desc);

-- Serves the dedupe check, which asks whether an identical report already
-- exists inside the window before writing another one.
create index if not exists client_errors_dedupe_idx
  on public.client_errors (path, boundary, created_at desc);

-- Lets the server-side capture find the row the browser wrote for the same
-- failure, and vice versa. Partial: most rows have no digest.
create index if not exists client_errors_digest_idx
  on public.client_errors (digest)
  where digest is not null;

"use client";

import { useFormStatus } from "react-dom";

// The mocks list button had no pending state at all: a plain <button
// type="submit"> inside a server-action <form>. Starting or resuming a mock
// runs several sequential Supabase reads/writes (session lookup, module
// lookup, then the whole exam-state load on the redirect target) before the
// next screen appears, and on a slow mobile connection that can take a real,
// visible moment. With nothing on screen acknowledging the tap, students
// reported it as "starts to lag... feels like it is not working" - and,
// worse, a plain button stays tappable while that work is in flight, so an
// impatient second or third tap can fire the server action again.
//
// useFormStatus reads the pending state of the nearest enclosing <form>, so
// this has to be its own client component rendered inside that form (a
// server component can't call hooks). Disabling on pending also closes the
// double-submit gap for free.
export function StartMockButton({
  label,
  pendingLabel,
  ariaLabel,
  className,
}: {
  label: string;
  pendingLabel: string;
  ariaLabel: string;
  className: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      aria-label={pending ? pendingLabel : ariaLabel}
      className={`${className} disabled:cursor-wait disabled:opacity-60`}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

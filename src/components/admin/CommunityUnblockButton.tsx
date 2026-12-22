"use client";

import { useState, useTransition } from "react";
import { unblockUser } from "@/lib/community";

// Mirrors ThreadStatusSelect.tsx's shape: a single small client component
// wrapping one server action call with useTransition, split out of the
// (server) admin page the same reason that one is.
//
// The refusal path is a value, not an exception - unblockUser re-checks
// requireRole itself, and "You do not have permission to do that." is exactly
// the sentence a production build used to replace with framework text. The
// catch is kept for the other failure: the request never left the phone.
const NETWORK = "Could not reach the server. Nothing was changed.";
// Names what is still true (the student remains blocked) and then what to do
// about it, rather than only reporting that a button did not work.
const FALLBACK = "Could not unblock this student. Try again, and if it happens twice tell your developer.";

export function CommunityUnblockButton({ userId, name }: { userId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await unblockUser(userId);
              if (!result.ok) setError(result.message || FALLBACK);
            } catch {
              setError(NETWORK);
            }
          });
        }}
        className="flex min-h-11 items-center justify-center rounded-control border border-divider px-4 text-sm text-text-2 hover:border-blue hover:text-text disabled:opacity-50"
      >
        {pending ? "Unblocking…" : `Unblock ${name}`}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}

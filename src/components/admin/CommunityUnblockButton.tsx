"use client";

import { useState, useTransition } from "react";
import { unblockUser } from "@/lib/community";

// Mirrors ThreadStatusSelect.tsx's shape: a single small client component
// wrapping one server action call with useTransition, split out of the
// (server) admin page the same reason that one is.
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
              await unblockUser(userId);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not unblock this student.");
            }
          });
        }}
        className="flex min-h-11 items-center justify-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:border-blue hover:text-text disabled:opacity-50"
      >
        {pending ? "Unblocking…" : `Unblock ${name}`}
      </button>
      {error && <p className="mt-1 text-xs text-red">{error}</p>}
    </div>
  );
}

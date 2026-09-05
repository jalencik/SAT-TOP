"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resolveClientError } from "@/lib/client-errors";

// Marks one recorded error as dealt with, so /app/admin/errors stays a to-do
// list rather than a growing history nobody can read. Same shape as the other
// small admin controls: a transition, an inline failure message, and a
// router.refresh() rather than local state, so the row's resolved styling
// comes from the server's own view of the row.
export function ResolveErrorButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              await resolveClientError(id);
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not mark that resolved.");
            }
          });
        }}
        className="flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text disabled:opacity-50"
      >
        {pending ? "Saving…" : "Mark resolved"}
      </button>
      {error && <span className="text-sm text-red">{error}</span>}
    </div>
  );
}

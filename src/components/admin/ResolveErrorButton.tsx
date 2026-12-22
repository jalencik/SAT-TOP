"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resolveClientError } from "@/lib/client-errors";

// Marks one recorded error as dealt with, so /app/admin/errors stays a to-do
// list rather than a growing history nobody can read. Same shape as the other
// small admin controls: a transition, an inline failure message, and a
// router.refresh() rather than local state, so the row's resolved styling
// comes from the server's own view of the row.
//
// This is the screen the owner opens BECAUSE something is already broken, so
// it is the last place that can afford to answer with framework text. The
// refusal arrives as a value (see src/lib/admin-result.ts); the catch below is
// only for the request never reaching the server, which is a different fact
// and gets a different sentence.
const NETWORK = "Could not reach the server. Nothing was changed.";
// Keeps the old meaning - the error is still sitting on the list - and adds
// what to do about it.
const FALLBACK = "Could not mark that resolved. Try again, and if it happens twice tell your developer.";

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
              const result = await resolveClientError(id);
              if (!result.ok) {
                setError(result.message || FALLBACK);
                return;
              }
              router.refresh();
            } catch {
              setError(NETWORK);
            }
          });
        }}
        className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift disabled:opacity-50"
      >
        {pending ? "Saving…" : "Mark resolved"}
      </button>
      {error && (
        <span role="alert" className="text-sm text-red">
          {error}
        </span>
      )}
    </div>
  );
}

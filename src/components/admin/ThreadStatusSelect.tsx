"use client";

import { useState, useTransition } from "react";
import { setThreadStatus } from "@/lib/support";

export function ThreadStatusSelect({ id, status }: { id: string; status: "open" | "closed" }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <select
        value={status}
        disabled={pending}
        aria-label="Conversation status"
        onChange={(e) => {
          const next = e.target.value as "open" | "closed";
          setError(null);
          startTransition(async () => {
            try {
              await setThreadStatus(id, next);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not update status.");
            }
          });
        }}
        className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text disabled:opacity-50"
      >
        <option value="open">Open</option>
        <option value="closed">Closed</option>
      </select>
      {error && <p className="mt-1 text-xs text-red">{error}</p>}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { setThreadStatus } from "@/lib/support";

// Same two sentences, same reasoning, as BugReportStatusSelect.tsx: a refusal
// comes back as a value with its own words, and only a genuine transport
// failure gets the "could not reach" line. Kept worded identically across the
// panel so a staff member learns one pair of meanings, not four.
const NETWORK = "Could not reach the server. Nothing was changed.";
const FALLBACK = "That did not save. Try again, and if it happens twice tell your developer.";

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
              const result = await setThreadStatus(id, next);
              if (!result.ok) setError(result.message || FALLBACK);
            } catch {
              setError(NETWORK);
            }
          });
        }}
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-sm text-text disabled:opacity-50"
      >
        <option value="open">Open</option>
        <option value="closed">Closed</option>
      </select>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}

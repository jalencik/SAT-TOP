"use client";

import { useState, useTransition } from "react";
import { setBugReportStatus, type BugReportStatus } from "@/lib/admin";

export function BugReportStatusSelect({ id, status }: { id: string; status: BugReportStatus }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <select
        value={status}
        disabled={pending}
        aria-label="Bug report status"
        onChange={(e) => {
          const next = e.target.value as BugReportStatus;
          setError(null);
          startTransition(async () => {
            try {
              await setBugReportStatus(id, next);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not update status.");
            }
          });
        }}
        className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-2 text-xs text-text disabled:opacity-50"
      >
        <option value="open">Open</option>
        <option value="resolved">Resolved</option>
      </select>
      {error && <p className="mt-1 text-xs text-red">{error}</p>}
    </div>
  );
}

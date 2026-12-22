"use client";

import { useState, useTransition } from "react";
import { setBugReportStatus, type BugReportStatus } from "@/lib/admin";

// TWO DIFFERENT FAILURES, TWO DIFFERENT SENTENCES.
//
// A refusal is the app working and declining - it arrives as a value on the
// result, in words written for the reader (see src/lib/admin-result.ts for why
// it cannot arrive any other way: a thrown message is stripped out of a server
// action in production). The catch below is the other kind: the request never
// reached the server at all, so there is no message to show and nothing was
// changed. The owner has to be able to tell those apart, because one means
// "you can't do that" and the other means "try again".
const NETWORK = "Could not reach the server. Nothing was changed.";
const FALLBACK = "That did not save. Try again, and if it happens twice tell your developer.";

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
              const result = await setBugReportStatus(id, next);
              if (!result.ok) setError(result.message || FALLBACK);
            } catch {
              setError(NETWORK);
            }
          });
        }}
        className="min-h-11 rounded-control border border-input-border bg-canvas px-2 text-xs text-text disabled:opacity-50"
      >
        <option value="open">Open</option>
        <option value="resolved">Resolved</option>
      </select>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}

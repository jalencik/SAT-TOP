"use client";

import { useTransition } from "react";
import { setBugReportStatus, type BugReportStatus } from "@/lib/admin";

export function BugReportStatusSelect({ id, status }: { id: string; status: BugReportStatus }) {
  const [pending, startTransition] = useTransition();

  return (
    <select
      value={status}
      disabled={pending}
      aria-label="Bug report status"
      onChange={(e) => {
        const next = e.target.value as BugReportStatus;
        startTransition(() => setBugReportStatus(id, next));
      }}
      className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-2 text-xs text-text disabled:opacity-50"
    >
      <option value="open">Open</option>
      <option value="resolved">Resolved</option>
    </select>
  );
}

"use client";

import { useTransition } from "react";
import { setThreadStatus } from "@/lib/support";

export function ThreadStatusSelect({ id, status }: { id: string; status: "open" | "closed" }) {
  const [pending, startTransition] = useTransition();

  return (
    <select
      value={status}
      disabled={pending}
      aria-label="Conversation status"
      onChange={(e) => {
        const next = e.target.value as "open" | "closed";
        startTransition(() => setThreadStatus(id, next));
      }}
      className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text disabled:opacity-50"
    >
      <option value="open">Open</option>
      <option value="closed">Closed</option>
    </select>
  );
}

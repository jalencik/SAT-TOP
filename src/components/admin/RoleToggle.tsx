"use client";

import { useState, useTransition } from "react";
import { setAccountRole } from "@/lib/admin";

export function RoleToggle({ userId, role }: { userId: string; role: "member" | "admin" }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    const next = role === "admin" ? "member" : "admin";
    startTransition(async () => {
      try {
        await setAccountRole(userId, next);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to update role");
      }
    });
  }

  return (
    <div className="flex items-center justify-end gap-2">
      {error && <span className="text-xs text-red">{error}</span>}
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className="min-h-9 rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text disabled:opacity-50"
      >
        {pending ? "…" : role === "admin" ? "Revoke admin" : "Make admin"}
      </button>
    </div>
  );
}

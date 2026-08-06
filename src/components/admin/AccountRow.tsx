"use client";

import { useState, useTransition } from "react";
import { setAccountRole, updateAccountDetails, type AdminAccount } from "@/lib/admin";

function shortDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function AccountRow({ account }: { account: AdminAccount }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name ?? "");
  const [examDate, setExamDate] = useState(account.examDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSave() {
    setError(null);
    startTransition(async () => {
      try {
        await updateAccountDetails(account.id, { name, examDate: examDate || null });
        setEditing(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save");
      }
    });
  }

  function handleToggleRole() {
    setError(null);
    const next = account.role === "admin" ? "member" : "admin";
    startTransition(async () => {
      try {
        await setAccountRole(account.id, next);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not change role");
      }
    });
  }

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {editing ? (
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Student name"
              placeholder="Student name"
              className="min-h-11 w-full max-w-xs rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text"
            />
          ) : (
            <p className="truncate font-medium text-text">{account.name ?? "Unnamed student"}</p>
          )}
          <p className="truncate text-sm text-text-2">{account.email}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-[2px] border px-2 py-0.5 text-xs ${
              account.role === "admin" ? "border-yellow text-yellow" : "border-divider text-text-3"
            }`}
          >
            {account.role}
          </span>
          <button
            type="button"
            onClick={handleToggleRole}
            disabled={pending}
            className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text disabled:opacity-50"
          >
            {account.role === "admin" ? "Revoke admin" : "Make admin"}
          </button>
          <button
            type="button"
            onClick={() => (editing ? handleSave() : setEditing(true))}
            disabled={pending}
            className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text disabled:opacity-50"
          >
            {editing ? (pending ? "Saving…" : "Save") : "Edit"}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setName(account.name ?? "");
                setExamDate(account.examDate ?? "");
              }}
              className="min-h-11 rounded-[2px] px-2 text-xs text-text-3 hover:text-text"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-5">
        <Field label="Exam date">
          {editing ? (
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              // The Field wrapper in this file is a <div><p>, not the <label>
              // that the identically named component in ContentFields renders,
              // so this input has no implicit label to inherit.
              aria-label="Exam date"
              className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-2 text-xs text-text"
            />
          ) : (
            shortDate(account.examDate)
          )}
        </Field>
        <Field label="Joined">{shortDate(account.createdAt)}</Field>
        <Field label="Answered">{account.answered.toLocaleString("en-US")}</Field>
        <Field label="Accuracy">
          {account.accuracyPercent === null ? "—" : `${account.accuracyPercent}%`}
        </Field>
        <Field label="Last active">{shortDate(account.lastActiveAt)}</Field>
      </div>

      {error && <p className="mt-2 text-xs text-red">{error}</p>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-text-3">{label}</p>
      <p className="mt-0.5 text-text-2">{children}</p>
    </div>
  );
}

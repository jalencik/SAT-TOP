"use client";

import { useState } from "react";
import { setExamDate } from "@/lib/profile";

function daysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function ExamCountdown({ examDate }: { examDate: string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(examDate ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!value) return;
    setSaving(true);
    await setExamDate(value);
    setSaving(false);
    setEditing(false);
  }

  if (!examDate || editing) {
    return (
      <div className="rounded-[2px] border border-divider bg-surface p-5">
        <p className="text-sm font-medium text-text-2">
          {examDate ? "Update your test date" : "When is your SAT?"}
        </p>
        <form onSubmit={handleSave} className="mt-3 flex items-center gap-2">
          <input
            type="date"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text"
          />
          <button
            type="submit"
            disabled={!value || saving}
            className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-text disabled:opacity-60"
          >
            {saving ? "Saving…" : "Set date"}
          </button>
          {examDate && (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="flex min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 hover:text-text"
            >
              Cancel
            </button>
          )}
        </form>
      </div>
    );
  }

  const days = daysUntil(examDate);

  return (
    <div className="flex items-center justify-between rounded-[2px] border border-divider bg-surface p-5">
      <div>
        <p className="text-sm text-text-2">
          {days > 0 ? "Days until your SAT" : days === 0 ? "Your SAT is today" : "Your SAT date has passed"}
        </p>
        <p className="font-heading text-3xl text-text">{days > 0 ? days : days === 0 ? "🎯" : "—"}</p>
      </div>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex min-h-11 items-center rounded-[2px] border border-divider px-3 text-sm text-text-2 hover:text-text"
      >
        Edit
      </button>
    </div>
  );
}

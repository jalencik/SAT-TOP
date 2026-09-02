"use client";

import { useState } from "react";
import { setTargetScore } from "@/lib/profile";
import { TargetIcon } from "@/components/app/icons";

// Split out of ExamCountdown into its own standalone card per the owner's
// report - "I wanted target to stand as out another section in our
// dashboard rather than being under one". It used to live as a compact row
// inside the exam-date card (see ExamCountdown.tsx's git history); this is
// the same read/save logic, just given its own box so it reads as its own
// goal rather than a footnote under the countdown. Matches the visual
// language of the other standalone dashboard cards (StreakCard,
// ExamCountdown, the Accuracy tile): rounded-[2px] border, bg-surface,
// p-5, a big font-heading number for the "set" state.
export function TargetScoreCard({ targetScore }: { targetScore: number | null }) {
  const [editing, setEditing] = useState(targetScore === null);
  const [value, setValue] = useState(targetScore?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(value);
    if (!value || Number.isNaN(parsed) || parsed < 400 || parsed > 1600) {
      setError("Enter a score between 400 and 1600.");
      return;
    }
    setError(null);
    setSaving(true);
    await setTargetScore(parsed);
    setSaving(false);
    setEditing(false);
  }

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-5">
      <div className="flex items-center gap-2">
        <TargetIcon className="text-blue" />
        <p className="text-sm font-medium text-text-2">Target score</p>
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="mt-4 flex flex-wrap items-center gap-2">
          <label htmlFor="target-score" className="sr-only">
            Target score
          </label>
          <input
            id="target-score"
            type="number"
            inputMode="numeric"
            min={400}
            max={1600}
            step={10}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="1500"
            className="min-h-11 w-24 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text"
          />
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {targetScore !== null && (
            <button
              type="button"
              onClick={() => {
                setValue(targetScore.toString());
                setError(null);
                setEditing(false);
              }}
              className="flex min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:text-text"
            >
              Cancel
            </button>
          )}
          {error && <p className="w-full text-xs text-red">{error}</p>}
        </form>
      ) : (
        <div className="mt-4 flex items-end justify-between">
          <p className="font-heading text-3xl text-text">{targetScore}</p>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex min-h-11 items-center rounded-[2px] border border-divider px-3 text-sm text-text-2 transition-colors hover:text-text"
          >
            Change
          </button>
        </div>
      )}
    </div>
  );
}

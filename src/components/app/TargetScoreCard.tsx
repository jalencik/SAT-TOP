"use client";

import { useEffect, useState } from "react";
import { setTargetScore } from "@/lib/profile";
import { useT } from "@/lib/i18n/client";

// Split out of ExamCountdown into its own standalone card per the owner's
// report - "I wanted target to stand as out another section in our
// dashboard rather than being under one". It used to live as a compact row
// inside the exam-date card (see ExamCountdown.tsx's git history); this is
// the same read/save logic, just given its own box so it reads as its own
// goal rather than a footnote under the countdown. Matches the visual
// language of the other standalone dashboard cards (StreakCard,
// ExamCountdown, the Accuracy tile): rounded-card, bg-surface, p-5, a big
// font-heading number for the "set" state.
export function TargetScoreCard({ targetScore }: { targetScore: number | null }) {
  const t = useT();
  const [editing, setEditing] = useState(targetScore === null);
  const [value, setValue] = useState(targetScore?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  // The last value we successfully wrote. It covers the window between the
  // save resolving and the revalidated page data arriving - without it the
  // card can show "Saved." above the OLD number, which reads as "the save
  // lied". Once the fresh prop lands the two agree, so nothing has to clear
  // it, and this card unmounts on navigation, so it cannot go stale against
  // a target changed elsewhere (the profile page is a different route).
  const [savedValue, setSavedValue] = useState<number | null>(null);

  // The confirmation is a reassurance, not a status the student has to
  // dismiss - it clears itself so the card settles back to just the number.
  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 4000);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const shownScore = savedValue ?? targetScore;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(value.trim());
    if (!value.trim() || !Number.isFinite(parsed) || parsed < 400 || parsed > 1600) {
      // Rejection has to be SEEN. This used to be the browser's job via the
      // min/max/step attributes below, and the browser did it by silently
      // refusing to submit the form: typing 9999 and pressing Save produced
      // no message, no confirmation, and the form did not even close, so the
      // card looked broken rather than strict. The form is noValidate now and
      // this message is the only gatekeeper the student ever sees.
      setError(t("Enter a score between 400 and 1600."));
      return;
    }
    // A REAL SAT TOTAL ALWAYS ENDS IN 0.
    //
    // Each section is scored 200-800 in steps of 10, so the total is a
    // multiple of 10 by construction - there is no such score as 1523. The
    // step={10} attribute below was supposed to say this and cannot: the form
    // is noValidate (see the comment above), which switches off every native
    // constraint, so step has been decorative and 1523 saved happily. Measured
    // on the owner's own account.
    if (parsed % 10 !== 0) {
      setError(t("SAT scores go up in tens - try 1520 or 1530."));
      return;
    }
    setError(null);
    // THE CARD CHANGES AT ONCE (Dec 26, the owner: "when saving your SAT score
    // there is wait"). The save goes to the server and the dashboard is
    // redrawn there before the action answers, which on mobile data is a
    // second or more of "Saving…". The new score is shown the moment Save is
    // pressed and the save carries on behind it; if it fails, the old score
    // comes back and the form reopens with what they typed and the reason.
    const before = shownScore;
    setSaving(true);
    setSavedValue(parsed);
    setJustSaved(true);
    setEditing(false);
    try {
      await setTargetScore(parsed);
    } catch {
      setSavedValue(before);
      setJustSaved(false);
      setValue(parsed.toString());
      setEditing(true);
      setError(t("Could not save. Check your connection and try again."));
    } finally {
      // In `finally` on purpose: a thrown error must never leave saving stuck.
      setSaving(false);
    }
  }

  return (
    <div className="flex h-full flex-col rounded-card bg-surface p-5">
      {editing ? (
        <form onSubmit={handleSave} noValidate className="flex flex-wrap items-center gap-2">
          <p className="w-full pb-1 text-sm font-medium text-text-2">{t("Target score")}</p>
          <label htmlFor="target-score" className="sr-only">
            {t("Target score")}
          </label>
          <input
            id="target-score"
            type="number"
            inputMode="numeric"
            // Kept for the number spinner and the phone keypad only - with
            // noValidate above they no longer decide whether the form submits.
            min={400}
            max={1600}
            step={10}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error !== null}
            aria-describedby="target-score-help"
            placeholder="1500"
            className="min-h-11 w-28 rounded-control border border-input-border bg-canvas px-3 text-base text-text"
          />
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
          >
            {saving ? t("Saving…") : t("Save")}
          </button>
          {targetScore !== null && (
            <button
              type="button"
              onClick={() => {
                setValue(targetScore.toString());
                setError(null);
                setEditing(false);
              }}
              className="flex min-h-11 items-center rounded-control px-3 text-sm text-text-2 hover:bg-lift hover:text-text"
            >
              {t("Cancel")}
            </button>
          )}
          {/* One line, always in the same place: the rule up front so most
              students never trip it, and the same slot turns red when they
              do - a message that appears somewhere new is a message that
              gets missed. */}
          <p
            id="target-score-help"
            role={error ? "alert" : undefined}
            className={`w-full text-sm ${error ? "text-red" : "text-text-2"}`}
          >
            {error ?? t("Any score from 400 to 1600.")}
          </p>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-2">{t("Target score")}</p>
              <p className="mt-1 font-heading text-2xl font-semibold tabular-nums text-text">{shownScore}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setValue(shownScore?.toString() ?? "");
                setError(null);
                setJustSaved(false);
                setEditing(true);
              }}
              className="flex min-h-11 shrink-0 items-center rounded-control border border-input-border px-3.5 text-sm text-text-2 hover:bg-lift hover:text-text"
            >
              {t("Change")}
            </button>
          </div>
          <div aria-live="polite">
            {justSaved && <p className="animate-rise mt-2 text-sm text-green">{saving ? t("Saving…") : t("Saved.")}</p>}
          </div>
        </>
      )}
    </div>
  );
}

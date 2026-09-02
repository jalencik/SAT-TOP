"use client";

import { useEffect, useState } from "react";
import { setExamDate, type ExamDateOption } from "@/lib/profile";
import { TargetIcon } from "@/components/app/icons";

type Remaining = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  passed: boolean;
  // The clock reading this was computed from. Carried so anything else that
  // needs "now" can read it from state instead of calling Date.now() during
  // render, which is impure and makes the server and client disagree.
  computedAtMs: number;
};

// Every SAT sitting in this calendar starts at 08:00 in Tashkent. Counting to
// midnight would overstate the time left by most of a day on the final day.
//
// The offset is written out rather than left to the browser. "T08:00:00" with
// no zone is parsed as the VIEWER'S local time, so the countdown was only
// accurate for a student who happened to be in UTC+5 - and silently wrong by
// hours for anyone travelling, on a mis-set device, or for the server render.
// Uzbekistan has had no daylight saving since 1992, so +05:00 is a constant and
// not something that needs a timezone library. Verified against Postgres:
// (exam_date + time '08:00') at time zone 'Asia/Tashkent' = 03:00:00 UTC.
const EXAM_START_LOCAL_TIME = "T08:00:00+05:00";

function remainingUntil(dateStr: string): Remaining {
  const target = new Date(`${dateStr}${EXAM_START_LOCAL_TIME}`).getTime();
  const now = Date.now();
  const diff = target - now;
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, passed: true, computedAtMs: now };
  const totalSeconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    passed: false,
    computedAtMs: now,
  };
}

export function ExamCountdown({
  examDate,
  options,
}: {
  examDate: string | null;
  options: ExamDateOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(examDate ?? options[0]?.examDate ?? "");
  const [saving, setSaving] = useState(false);
  // Seeded during render and advanced only from the interval, so the first
  // paint already shows a real countdown without a setState-in-effect cascade.
  const [remaining, setRemaining] = useState<Remaining | null>(() =>
    examDate ? remainingUntil(examDate) : null
  );

  useEffect(() => {
    if (!examDate) return;
    const timer = setInterval(() => setRemaining(remainingUntil(examDate)), 1000);
    return () => clearInterval(timer);
  }, [examDate]);

  const [saveError, setSaveError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!choice) return;
    setSaving(true);
    setSaveError(null);
    try {
      await setExamDate(choice);
      setEditing(false);
    } catch {
      // QA reported this button hanging on "Saving..." forever, for every user,
      // and it did: setSaving(false) used to sit AFTER the await with no catch,
      // so any thrown server action - a dropped connection, a 503, a stale
      // action id after a deploy - skipped it and left the button disabled with
      // no message and no way back except a reload. The date was never saved
      // and nothing said so.
      setSaveError("Could not save your test date. Check your connection and try again.");
    } finally {
      // In finally, not on the success path. That is the whole fix: the button
      // has to come back whatever happened.
      setSaving(false);
    }
  }

  const picking = !examDate || editing;

  if (picking) {
    return (
      <div className="rounded-[2px] border border-divider bg-surface p-5">
        <div className="flex items-center gap-2">
          <TargetIcon className="text-blue" />
          <p className="text-sm font-medium text-text-2">
            {examDate ? "Change your test date" : "Which SAT are you taking?"}
          </p>
        </div>
        {options.length === 0 ? (
          <p className="mt-3 text-sm text-text-3">No upcoming test dates are listed yet.</p>
        ) : (
          <form onSubmit={handleSave} className="mt-3 flex flex-wrap items-center gap-2">
            <select
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              aria-label="SAT test date"
              // min-w-0 is load-bearing. A flex item defaults to min-width:auto,
              // so this select refused to shrink below the intrinsic width of
              // its longest option - "October 3, 2026 (to be confirmed)" - and
              // pushed itself past the edge of the card, clipping the text it
              // exists to show. basis-full keeps it on its own row on a narrow
              // card so the date is never competing with Set date and Cancel
              // for the same line.
              className="min-h-11 w-full min-w-0 basis-full rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text sm:w-auto sm:flex-1 sm:basis-auto"
            >
              {options.map((o) => (
                <option key={o.examDate} value={o.examDate}>
                  {o.label}
                  {o.isConfirmed ? "" : " (to be confirmed)"}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!choice || saving}
              className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-60"
            >
              {saving ? "Saving…" : "Set date"}
            </button>
            {examDate && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:text-text"
              >
                Cancel
              </button>
            )}
            {saveError && (
              <p role="alert" className="basis-full text-sm text-red">
                {saveError}
              </p>
            )}
          </form>
        )}
      </div>
    );
  }

  const selected = options.find((o) => o.examDate === examDate);
  const label = selected?.label ?? examDate;

  // Registration closes weeks before the sitting, and missing it is a quieter
  // failure than missing the exam - nothing else in the app would ever mention
  // it. Only shown while it is still actionable.
  const deadline = selected?.registrationDeadline ?? null;
  // Read off the ticking state rather than calling Date.now() here - this runs
  // during render, where an impure clock read is both a lint error and a real
  // server/client hydration mismatch.
  const deadlinePassed =
    deadline !== null &&
    remaining !== null &&
    remaining.computedAtMs > new Date(`${deadline}${EXAM_START_LOCAL_TIME}`).getTime();

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-text-3">Your SAT</p>
          <p className="truncate text-sm font-medium text-text">{label}</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="flex min-h-11 shrink-0 items-center rounded-[2px] border border-divider px-3 text-sm text-text-2 transition-colors hover:text-text"
        >
          Change
        </button>
      </div>

      {deadline && !deadlinePassed && !remaining?.passed && (
        <p className="mt-2 text-xs text-text-3">
          Register by{" "}
          {new Date(`${deadline}T12:00:00Z`).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </p>
      )}

      {remaining?.passed ? (
        <p className="mt-4 text-sm text-text-2">That date has passed. Pick your next sitting.</p>
      ) : (
        <div className="mt-4 grid grid-cols-4 gap-2" aria-live="off">
          <Unit value={remaining?.days ?? 0} label="days" />
          <Unit value={remaining?.hours ?? 0} label="hrs" />
          <Unit value={remaining?.minutes ?? 0} label="min" />
          <Unit value={remaining?.seconds ?? 0} label="sec" />
        </div>
      )}
    </div>
  );
}

function Unit({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-[2px] border border-divider bg-canvas py-2">
      {/* Server and client render this a second or two apart by definition. */}
      <span className="font-heading text-xl text-text tabular-nums" suppressHydrationWarning>
        {value.toString().padStart(2, "0")}
      </span>
      <span className="text-[10px] tracking-wide text-text-3 uppercase">{label}</span>
    </div>
  );
}

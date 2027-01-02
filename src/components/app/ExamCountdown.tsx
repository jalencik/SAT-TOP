"use client";

import { useState } from "react";
import { setExamDate, type ExamDateOption } from "@/lib/profile";
import { daysUntil, startingChoice } from "@/lib/exam-date";
import { useLocale, useT } from "@/lib/i18n/client";
import { formatDay } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";

const longDate = (day: string, locale: Locale) =>
  locale === "uz"
    ? formatDay(locale, new Date(`${day}T12:00:00Z`), { timeZone: "UTC" })
    : new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// The stored label is the date in English ("March 6, 2027"); in Uzbek the
// date is written from the day itself ("6-mart 2027").
const dateLabel = (o: ExamDateOption, locale: Locale) => (locale === "uz" ? longDate(o.examDate, locale) : o.label);

// The student's SAT date and the days left to it. Days only: hours, minutes and
// seconds that tick away beside a question bank worry a student and tell them
// nothing they can act on.
export function ExamCountdown({ examDate: savedDate, options }: { examDate: string | null; options: ExamDateOption[] }) {
  const t = useT();
  const locale = useLocale();
  // THE NEW DATE SHOWS THE MOMENT "Set date" IS PRESSED (Jan 2 2027), as the
  // target score beside it already does (TargetScoreCard). It used to sit on
  // "Saving..." through the save AND Home being drawn again on the server -
  // a second or more on mobile data, for a date the phone already knew. The
  // save still goes out at once; if it fails, the card goes back to the old
  // date, reopens the picker and says so.
  const [shownDate, setShownDate] = useState<string | null>(null);
  const examDate = shownDate ?? savedDate;
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(() => startingChoice(examDate, options));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!choice) return;
    const before = shownDate;
    setSaving(true);
    setSaveError(null);
    setShownDate(choice);
    setEditing(false);
    try {
      await setExamDate(choice);
    } catch {
      setShownDate(before);
      setEditing(true);
      // Same reason as TargetScoreCard: a failed save that says nothing is
      // indistinguishable from a successful one, and the student will find
      // the old date still there next time they look.
      setSaveError(t("Could not save your test date. Check your connection and try again."));
    } finally {
      setSaving(false);
    }
  }

  if (!examDate || editing) {
    return (
      <div className="flex h-full flex-col rounded-card bg-surface p-5">
        <p className="text-sm font-medium text-text-2">{examDate ? t("Change your test date") : t("Which SAT are you taking?")}</p>
        {options.length === 0 ? (
          <p className="mt-3 text-sm text-text-3">{t("No upcoming test dates are listed yet.")}</p>
        ) : (
          <form onSubmit={handleSave} className="mt-3 flex flex-wrap items-center gap-2">
            {/* text-base, not text-sm: iOS zooms the page in on a smaller field. */}
            <select
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              aria-label={t("SAT test date")}
              className="min-h-11 w-full min-w-0 basis-full rounded-control border border-input-border bg-canvas px-3 text-base text-text sm:w-auto sm:flex-1 sm:basis-auto"
            >
              {options.map((o) => (
                <option key={o.examDate} value={o.examDate}>
                  {o.isConfirmed ? dateLabel(o, locale) : t("{date} (to be confirmed)", { date: dateLabel(o, locale) })}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!choice || saving}
              className="flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
            >
              {saving ? t("Saving…") : t("Set date")}
            </button>
            {examDate && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex min-h-11 items-center rounded-control px-3 text-sm text-text-2 hover:bg-lift hover:text-text"
              >
                {t("Cancel")}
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
  const deadline = selected?.registrationDeadline ?? null;
  const days = daysUntil(examDate);
  const canRegister = deadline !== null && daysUntil(deadline) >= 0;

  return (
    <div className="flex h-full flex-col rounded-card bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-2">{t("Your SAT")}</p>
          {/* The server and the phone can stand on two sides of midnight. */}
          <p className="mt-1 font-heading text-2xl font-semibold text-text" suppressHydrationWarning>
            {days < 0 ? t("Passed") : days === 0 ? t("Today") : t(days === 1 ? "{n} day" : "{n} days", { n: days })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            // Start from a date the list really holds, every time it opens.
            setChoice(startingChoice(examDate, options));
            setEditing(true);
          }}
          className="flex min-h-11 shrink-0 items-center rounded-control border border-input-border px-3.5 text-sm text-text-2 hover:bg-lift hover:text-text"
        >
          {t("Change")}
        </button>
      </div>
      <p className="mt-2 text-sm text-text-2">
        {days < 0
          ? t("That date has passed. Pick your next one.")
          : selected
            ? dateLabel(selected, locale)
            : longDate(examDate, locale)}
      </p>
      {canRegister && days > 0 && (
        <p className="mt-0.5 text-sm text-text-3">{t("Register by {date}", { date: longDate(deadline, locale) })}</p>
      )}
    </div>
  );
}

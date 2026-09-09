"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PAST_PAPER_SUBJECT_LABEL } from "@/lib/past-paper-subject";
import type { PastPaperListRow, PastPaperRegion } from "@/lib/past-papers";

// TYPE-ONLY IMPORT, DELIBERATELY. src/lib/past-papers.ts builds its Supabase
// client from the service-role key behind `server-only`; the moment this file
// imports a *value* from it that key is in the browser bundle (CLAUDE.md
// non-negotiable #4). The score action arrives instead as `row.saveScore`, a
// Server Action the server bound to this row's paper and handed down as a
// prop - which is also exactly what Next's own compiler tells you to do.

// The owner, on the old control: "in past papers section man what the hell is
// wrong with soring out section... there is gonna be 'Sort by:' colon and
// there is gonna be sort biers which is basically a year, when tapped on year
// it should be unfolded downwards and students should choose year of the past
// paper they will be solving, same goes for month and a region as well."
//
// So: three choosers, not one sort key, and they FILTER rather than reorder -
// "students should choose year of the past paper they will be solving" is a
// narrowing, not a sequence. past_papers already stores year, month and
// region, so no new data was needed for any of it.
//
// The control is the same native <select> that SortedQuestionList.tsx's
// "Sort by:" bar uses on Saved and Mistakes, for the same reasons written
// there: on a phone it opens the OS picker, it is keyboard operable for free,
// and it announces itself correctly to a screen reader. It is copied rather
// than imported because that file keeps its SortSelect private and is owned by
// another change right now; if a third screen ever needs this bar, hoist all
// three into one shared component instead of adding a fourth copy.
function SortSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2">
      <span className="sr-only">{label}</span>
      <span className="relative flex min-w-0 flex-1 items-center">
        {/* Pill-shaped, and a deliberate exception to CLAUDE.md's "radius 2px
            on controls" - the owner asked for these specific filters to be
            oval. The rule still holds everywhere else, including the exam
            action bar, whose three pill buttons were squared off to match
            their neighbours in the same row.

            Scoped to the filter row on purpose: a rounded FILTER reads as a
            chip you can flick through, which is what a sort control is. A
            rounded ACTION button reads as a different design language, which
            is why that row went the other way. */}
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-11 w-full appearance-none rounded-full border border-divider bg-canvas py-2 pr-9 pl-4 text-sm text-text transition-colors hover:border-input-border focus-visible:border-blue"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span aria-hidden className="pointer-events-none absolute right-3 text-text-3">
          &#9662;
        </span>
      </span>
    </label>
  );
}

const MONTHS = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// The "paper indication" the owner asked for under the date: which edition of
// the sitting this is, never a second copy of the date. Only USA papers are
// imported today, so this line reads "USA paper" on all six of them - which is
// information, not filler: an Uzbek student sitting an international paper
// needs to know at a glance that this one is not it.
const REGION_LABELS: Record<PastPaperRegion, string> = {
  USA: "USA paper",
  INT: "International paper",
  other: "Other region paper",
};

// Shorter forms for the chooser, where the column already means "region".
const REGION_FILTER_LABELS: Record<PastPaperRegion, string> = {
  USA: "USA",
  INT: "International",
  other: "Other",
};

// Fixed display order rather than alphabetical - USA/INT/other reads better
// than INT/USA/other, and matches the type's own declaration order in
// src/lib/past-papers.ts.
const REGION_ORDER: Record<PastPaperRegion, number> = { USA: 0, INT: 1, other: 2 };

// Mirrors the `check (score between 400 and 1600)` on past_paper_scores, and
// the same range savePastPaperScore() re-checks server-side. Repeated here so
// the student is told the rule before they trip it; the database is still the
// thing that actually enforces it.
const MIN_SCORE = 400;
const MAX_SCORE = 1600;

// "80 min" is technically right and reads like a stopwatch. Students think in
// hours once it is over one.
function formatDuration(minutes: number): string {
  if (minutes <= 0) return "—";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-xs text-text-3">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-text">{value}</dd>
    </div>
  );
}

// The owner: "There should be a button called Score: as well it should be
// inputted once the test is over, I mean the student's score". Collapsed it is
// one 44px-tall button reading "Score:"; open it is an input, a Save and a
// Cancel - the same shape, wording and validation as the dashboard's
// TargetScoreCard, so a student who has met one has met both.
//
// It sits OUTSIDE the card's <Link>: a button nested inside an anchor is
// invalid HTML and, on a phone, an ambiguous tap.
function ScoreControl({
  row,
  paperLabel,
}: {
  row: PastPaperListRow;
  paperLabel: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(row.myScore?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  // The last number we successfully wrote. It covers the gap between the save
  // resolving and the refreshed page data arriving - without it the row can
  // show "Saved." next to the OLD score, which reads as if the save lied.
  const [savedValue, setSavedValue] = useState<number | null>(null);

  // A reassurance, not a status to dismiss: it clears itself.
  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 4000);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const shownScore = savedValue ?? row.myScore;
  const inputId = `past-paper-score-${row.id}`;
  const helpId = `${inputId}-help`;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(value.trim());
    if (!value.trim() || !Number.isInteger(parsed) || parsed < MIN_SCORE || parsed > MAX_SCORE) {
      // Rejection has to be SEEN. The form is noValidate so the browser cannot
      // silently refuse to submit and leave the card looking broken rather
      // than strict - the same bug that was fixed on TargetScoreCard.
      setError(`Enter a whole score between ${MIN_SCORE} and ${MAX_SCORE}.`);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const result = await row.saveScore(parsed);
      if (!result.ok) {
        // A rejection the server explained - show its words, not ours.
        setError(result.message);
        return;
      }
      setSavedValue(parsed);
      setJustSaved(true);
      setEditing(false);
      // Pull the rebuilt list: this paper's average is shown on this card AND
      // on every sibling card for the same sitting, so all of them are stale
      // the moment this write lands.
      router.refresh();
    } catch {
      // Network or server failure rather than a bad number: keep what they
      // typed so Save is one tap from retrying.
      setError("Could not save. Check your connection and try again.");
    } finally {
      // In `finally` on purpose. On the success-only path any thrown error
      // leaves this button stuck on "Saving…" and disabled for the rest of the
      // visit, with no way back but a reload. Two buttons in this app have
      // already shipped that way.
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setValue(shownScore?.toString() ?? "");
            setError(null);
            setEditing(true);
          }}
          aria-label={
            shownScore === null
              ? `Add your score for ${paperLabel}`
              : `Change your score for ${paperLabel}, currently ${shownScore}`
          }
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[2px] border border-divider px-3 text-sm text-text-2 transition-colors hover:border-input-border hover:text-text"
        >
          <span>Score:</span>
          <span
            className={shownScore === null ? "text-text-3" : "font-heading text-base text-text"}
          >
            {shownScore ?? "Add yours"}
          </span>
        </button>
        <div aria-live="polite">
          {justSaved && <p className="mt-2 text-xs text-green">Saved.</p>}
        </div>
      </>
    );
  }

  return (
    <form onSubmit={handleSave} noValidate className="flex flex-wrap items-center gap-2">
      <label htmlFor={inputId} className="shrink-0 text-sm text-text-2">
        Score:
      </label>
      <input
        id={inputId}
        type="number"
        inputMode="numeric"
        // Kept for the phone keypad and the spinner only - with noValidate
        // above they no longer decide whether the form submits.
        min={MIN_SCORE}
        max={MAX_SCORE}
        step={10}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError(null);
        }}
        aria-invalid={error !== null}
        aria-describedby={helpId}
        placeholder="1400"
        className="min-h-11 w-20 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text"
      />
      <button
        type="submit"
        disabled={saving}
        className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setEditing(false);
        }}
        className="flex min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:text-text"
      >
        Cancel
      </button>
      {/* One line, always in the same slot: the rule up front so most students
          never trip it, and the same slot turns red when they do. A message
          that appears somewhere new is a message that gets missed. */}
      <p
        id={helpId}
        role={error ? "alert" : undefined}
        className={`w-full text-xs ${error ? "text-red" : "text-text-3"}`}
      >
        {error ?? `Your composite score, ${MIN_SCORE} to ${MAX_SCORE}.`}
      </p>
    </form>
  );
}

export function PastPapersList({
  sections,
  emptyMessage,
}: {
  sections: PastPaperListRow[];
  emptyMessage: string;
}) {
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  const [region, setRegion] = useState("all");

  // Each chooser offers only what still exists after the ones above it. An
  // option that yields an empty list is a dead end, not a filter - and with
  // six papers, all of them USA, that is not hypothetical: Region legitimately
  // has one option today, and inventing "International" to pad it would send
  // a student looking for a paper this app does not have.
  const yearOptions = useMemo(() => {
    const years = [...new Set(sections.map((s) => s.paper.year))].sort((a, b) => b - a);
    return [
      { value: "all", label: "All years" },
      ...years.map((y) => ({ value: String(y), label: String(y) })),
    ];
  }, [sections]);

  const inYear = useMemo(
    () => sections.filter((s) => year === "all" || String(s.paper.year) === year),
    [sections, year]
  );

  const monthOptions = useMemo(() => {
    const months = [...new Set(inYear.map((s) => s.paper.month))].sort((a, b) => a - b);
    return [
      { value: "all", label: "All months" },
      ...months.map((m) => ({ value: String(m), label: MONTHS[m] })),
    ];
  }, [inYear]);

  const inMonth = useMemo(
    () => inYear.filter((s) => month === "all" || String(s.paper.month) === month),
    [inYear, month]
  );

  const regionOptions = useMemo(() => {
    const regions = [...new Set(inMonth.map((s) => s.paper.region))].sort(
      (a, b) => REGION_ORDER[a] - REGION_ORDER[b]
    );
    return [
      { value: "all", label: "All regions" },
      ...regions.map((r) => ({ value: r, label: REGION_FILTER_LABELS[r] })),
    ];
  }, [inMonth]);

  const visible = useMemo(
    () => inMonth.filter((s) => region === "all" || s.paper.region === region),
    [inMonth, region]
  );

  const filtered = year !== "all" || month !== "all" || region !== "all";

  if (sections.length === 0) {
    return (
      <div className="mt-6 rounded-[2px] border border-divider bg-surface p-8 text-center">
        <p className="text-sm text-text-2">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <div className="flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-3 sm:flex-row sm:items-center">
        <span className="shrink-0 text-sm text-text-2">Sort by:</span>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
          <SortSelect
            label="Year"
            value={year}
            options={yearOptions}
            onChange={(v) => {
              setYear(v);
              // The month and region almost certainly do not exist inside the
              // new year, and leaving them set shows an empty list with no
              // visible cause.
              setMonth("all");
              setRegion("all");
            }}
          />
          <SortSelect
            label="Month"
            value={month}
            options={monthOptions}
            onChange={(v) => {
              setMonth(v);
              setRegion("all");
            }}
          />
          <SortSelect label="Region" value={region} options={regionOptions} onChange={setRegion} />
        </div>
      </div>

      {filtered && (
        <p className="mt-2 text-xs text-text-3" aria-live="polite">
          Showing {visible.length} of {sections.length}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="mt-6 rounded-[2px] border border-divider bg-surface px-4 py-6 text-center text-sm text-text-2">
          Nothing here with those filters.
        </p>
      ) : (
        /* A box per sitting rather than a thin text row - "I meant that it
           should be inside professional square boxes". One column on a 375px
           phone, two from sm, three from lg. */
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((row) => {
            // Named by SUBJECT. Derived from row.section, this printed
            // "Reading" on every card of the Writing tab - the section value
            // is 'rw' for both tests, so sixteen Writing passages introduced
            // themselves as Reading on the one screen a student uses to choose
            // what to practise.
            const subject = PAST_PAPER_SUBJECT_LABEL[row.subject];
            // One 'rw' section is one PASSAGE, not a whole test - a sitting
            // contributes four or five cards that would otherwise be
            // indistinguishable. Numbered within the subject, in the order the
            // sections appear in the source PDF; see listPastPaperSections().
            const unitWord = row.subject === "math" ? "Part" : "Passage";
            const unit =
              row.unitCount > 1 ? ` · ${unitWord} ${row.unitIndex} of ${row.unitCount}` : "";
            const paperLabel = `${MONTHS[row.paper.month]} ${row.paper.year} ${row.paper.region}`;
            return (
              <li key={row.id}>
                <div className="flex h-full flex-col rounded-[2px] border border-divider bg-surface transition-colors hover:border-input-border">
                  <Link
                    href={`/app/past-papers/${row.id}`}
                    className="flex flex-1 flex-col gap-3 p-4 focus-visible:outline-2 focus-visible:outline-blue"
                  >
                    <span className="block">
                      {/* The head the owner asked for: the sitting's date,
                          big, then what edition of the paper it is - never
                          the date twice. */}
                      <span className="block font-heading text-lg text-text">
                        {MONTHS[row.paper.month]} {row.paper.year}
                      </span>
                      <span className="mt-0.5 block text-sm text-text-2">
                        {REGION_LABELS[row.paper.region]}
                      </span>
                      <span className="mt-0.5 block text-xs text-text-3">
                        {subject}
                        {unit}
                      </span>
                    </span>

                    <dl className="flex flex-col gap-1.5">
                      <MetaRow
                        label="Questions"
                        value={`${row.questionCount} question${row.questionCount === 1 ? "" : "s"}`}
                      />
                      {/* Replaces the old form/module count. */}
                      <MetaRow label="Duration" value={formatDuration(row.durationMinutes)} />
                      {/* Real students' reported scores or nothing at all -
                          never a placeholder number (CLAUDE.md: never
                          hardcode student statistics). */}
                      <MetaRow
                        label="Average score"
                        value={
                          row.averageScore === null
                            ? "No scores yet"
                            : `${row.averageScore} · ${row.scoreCount} student${
                                row.scoreCount === 1 ? "" : "s"
                              }`
                        }
                      />
                    </dl>

                    {/* A filled button on every card regardless of state, so
                        nothing here can be mistaken for disabled. */}
                    <span className="mt-auto flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent">
                      Open section
                    </span>
                  </Link>

                  <div className="border-t border-divider p-4">
                    <ScoreControl row={row} paperLabel={paperLabel} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

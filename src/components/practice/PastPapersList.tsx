"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PAST_PAPER_SUBJECT_LABEL, type PastPaperSubject } from "@/lib/past-paper-subject";
import type {
  PastPaperListRow,
  PastPaperRegion,
  ReadingPassageType,
} from "@/lib/past-papers";
import { SubjectTabs } from "@/components/practice/SubjectTabLabel";

// TYPE-ONLY IMPORT, DELIBERATELY. src/lib/past-papers.ts builds its Supabase
// client from the service-role key behind `server-only`; the moment this file
// imports a *value* from it that key is in the browser bundle (CLAUDE.md
// non-negotiable #4). The subject labels come from past-paper-subject.ts, which
// exists for exactly that reason - see its own note.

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

// The three paper-SAT subjects, in the order the booklet prints them: the
// Reading test, then Writing and Language, then the two Math tests, which this
// app stores as one Math unit.
const SUBJECT_TABS: { subject: PastPaperSubject; label: string }[] = [
  { subject: "math", label: "Math" },
  { subject: "reading", label: "Reading" },
  { subject: "writing", label: "Writing" },
];

const EMPTY_MESSAGE: Record<PastPaperSubject, string> = {
  math: "No Math past papers yet. Check back soon.",
  reading: "No Reading past papers yet. Check back soon.",
  writing: "No Writing and Language past papers yet. Check back soon.",
};

// The five the owner named, in the order a printed Reading Test runs: the
// Literature passage opens it, the History or Social Science passages sit in
// the middle, the Science passages close it, and one of them is a pair.
const PASSAGE_TYPES: { type: ReadingPassageType; label: string }[] = [
  { type: "literature", label: "Literature" },
  { type: "history", label: "History" },
  { type: "social_science", label: "Social Science" },
  { type: "science", label: "Science" },
  { type: "paired", label: "Paired passages" },
];

const PASSAGE_TYPE_LABEL: Record<ReadingPassageType, string> = {
  literature: "Literature",
  history: "History",
  social_science: "Social Science",
  science: "Science",
  paired: "Paired",
};

// EVERY TICKED TYPE HAS TO MATCH, WHICH IS WHAT "NARROWER" MEANS.
//
// The owner: "the more categories student chooses the narrower it is gonna
// get". `some` would have done the opposite - each extra tick would have shown
// MORE rows than the tick before, which is the behaviour of a search, not of a
// filter. `every` is the whole feature.
//
// A passage carries a SET of types, not one, so ticking Science and Paired
// together is a real question with a real answer: the paired Science set. See
// the ReadingPassageType comment in past-papers.ts for why that is modelled as
// a set rather than as six mutually exclusive buckets.
//
// AN UNCLASSIFIED PASSAGE DISAPPEARS AS SOON AS ANYTHING IS TICKED, and that is
// deliberate. scripts/classify-reading-passages.ts refuses to guess, so `null`
// here means "nobody has said what this is" - and a passage nobody has placed
// must not turn up under a heading it was never given.
//
// Module scope, one plain-object argument, every type in the signature and none
// in the body, closing over nothing: this is a "use client" file that cannot be
// imported under --conditions=react-server, so tests/past-papers-list.test.ts
// lifts this function out of the source and runs it for real. Same technique as
// satTopRowToExplanation in past-papers.ts.
function matchesPassageTypes(input: {
  types: string[] | null;
  chosen: string[];
}): boolean {
  if (input.chosen.length === 0) return true;
  const carried = input.types === null ? [] : input.types;
  return input.chosen.every((type) => carried.includes(type));
}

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

// "80 min" is technically right and reads like a stopwatch. Students think in
// hours once it is over one.
function formatDuration(minutes: number): string {
  if (minutes <= 0) return "—";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

// WHAT THE STUDENT GOT RIGHT, COUNTED FROM WHAT THEY ANSWERED.
//
// The owner: "students should not add their scores themselves, rather, it
// should calculate automatically for paper based sat, it should show how many
// correct out of how many". Nothing here is typed in and nothing is a
// placeholder - myCorrect and myAnswered are counted on the server from this
// student's own attempt rows (CLAUDE.md: never hardcode student statistics).
//
// "so far" while a passage is half-done. Reporting 3 out of 52 to somebody who
// has answered three questions is a true sentence that reads as a disaster.
function formatMyResult(correct: number, answered: number, total: number): string {
  if (answered === 0) return "Not started";
  if (answered < total) return `${correct} of ${answered} right so far`;
  return `${correct} of ${total} right`;
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-xs text-text-3">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-text">{value}</dd>
    </div>
  );
}

// A filter chip. A BUTTON, not a checkbox, for two reasons that both matter on
// a 375px phone: a checkbox and its label are two separate hit targets sharing
// one 44px row, and a checkbox drags a browser's own 13px box into a design
// that has no other one. aria-pressed says the same thing to a screen reader
// that the filled background says to everybody else.
function FilterChip({
  label,
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors ${
        pressed
          ? "border-blue bg-blue/10 text-text"
          : "border-divider bg-canvas text-text-2 hover:border-input-border hover:text-text"
      }`}
    >
      {label}
    </button>
  );
}

export function PastPapersList({
  sections,
  initialSubject,
}: {
  sections: PastPaperListRow[];
  initialSubject: PastPaperSubject;
}) {
  // THE WHOLE CATALOGUE IS ALREADY HERE, SO THE TAB IS A FILTER, NOT A VISIT.
  //
  // `sections` holds all three subjects - 42 rows, 16 KB, fetched once by the
  // page. Switching subject therefore costs zero requests: no server render, no
  // Supabase read, no blanked list while something loads, and the year / month
  // / region choosers keep working the instant the new rows appear.
  const [subject, setSubject] = useState<PastPaperSubject>(initialSubject);
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  const [region, setRegion] = useState("all");
  const [types, setTypes] = useState<ReadingPassageType[]>([]);

  // THE URL STILL SAYS WHICH TAB IS OPEN, WITHOUT ASKING FOR THE PAGE AGAIN.
  //
  // history.replaceState, not router.push: push is the round trip that was just
  // removed. Next reads its own router state back out of the History API, so
  // this keeps ?subject= truthful for a reload, for a shared link, and for the
  // "back to Past Papers" link a section page builds from section.subject.
  //
  // REPLACE rather than PUSH, deliberately. Five taps across the three tabs
  // would otherwise stack five history entries, and the student pressing Back
  // to leave the catalogue would walk backwards through their own tab taps
  // instead. A tab is a view of one page, not five pages.
  function chooseSubject(next: PastPaperSubject) {
    setSubject(next);
    // A year that exists in Reading need not exist in Math, and a filter left
    // set across the switch shows an empty list with no visible cause - the
    // same reason choosing a year resets the month below.
    setYear("all");
    setMonth("all");
    setRegion("all");
    setTypes([]);
    window.history.replaceState(null, "", `/app/past-papers?subject=${next}`);
  }

  const inSubject = useMemo(
    () => sections.filter((s) => s.subject === subject),
    [sections, subject]
  );

  // Each chooser offers only what still exists after the ones above it. An
  // option that yields an empty list is a dead end, not a filter - and with
  // six papers, all of them USA, that is not hypothetical: Region legitimately
  // has one option today, and inventing "International" to pad it would send
  // a student looking for a paper this app does not have.
  const yearOptions = useMemo(() => {
    const years = [...new Set(inSubject.map((s) => s.paper.year))].sort((a, b) => b - a);
    return [
      { value: "all", label: "All years" },
      ...years.map((y) => ({ value: String(y), label: String(y) })),
    ];
  }, [inSubject]);

  const inYear = useMemo(
    () => inSubject.filter((s) => year === "all" || String(s.paper.year) === year),
    [inSubject, year]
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

  const inRegion = useMemo(
    () => inMonth.filter((s) => region === "all" || s.paper.region === region),
    [inMonth, region]
  );

  const visible = useMemo(
    () =>
      inRegion.filter((s) =>
        matchesPassageTypes({ types: s.readingPassageTypes, chosen: types })
      ),
    [inRegion, types]
  );

  const filtered =
    year !== "all" || month !== "all" || region !== "all" || types.length > 0;

  // Offered only where Reading passages are in view. A Math section has no
  // passage and no type, so the row would be five controls that empty the list.
  const showTypeFilter = subject === "reading";

  function toggleType(type: ReadingPassageType) {
    setTypes((current) =>
      current.includes(type) ? current.filter((t) => t !== type) : [...current, type]
    );
  }

  return (
    <div>
      <SubjectTabs tabs={SUBJECT_TABS} active={subject} onSelect={chooseSubject} />

      {inSubject.length === 0 ? (
        <div className="mt-6 rounded-[2px] border border-divider bg-surface p-8 text-center">
          <p className="text-sm text-text-2">{EMPTY_MESSAGE[subject]}</p>
        </div>
      ) : (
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
                  // The month and region almost certainly do not exist inside
                  // the new year, and leaving them set shows an empty list with
                  // no visible cause.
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
              <SortSelect
                label="Region"
                value={region}
                options={regionOptions}
                onChange={setRegion}
              />
            </div>
          </div>

          {showTypeFilter && (
            /* Its own row rather than a fourth <select>, because this one is
               multi-select and a native <select multiple> on a phone is a
               scrolling box nobody can work. At 375px the chips wrap onto three
               lines and every one of them is a 44px tap target. */
            <div className="mt-2 flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-3 sm:flex-row sm:items-center">
              <span className="shrink-0 text-sm text-text-2">Passage type:</span>
              <div className="flex flex-wrap gap-2">
                <FilterChip
                  label="All types"
                  pressed={types.length === 0}
                  onClick={() => setTypes([])}
                />
                {PASSAGE_TYPES.map(({ type, label }) => (
                  <FilterChip
                    key={type}
                    label={label}
                    pressed={types.includes(type)}
                    onClick={() => toggleType(type)}
                  />
                ))}
              </div>
            </div>
          )}

          {filtered && (
            <p className="mt-2 text-xs text-text-3" aria-live="polite">
              Showing {visible.length} of {inSubject.length}
            </p>
          )}

          {visible.length === 0 ? (
            <p className="mt-6 rounded-[2px] border border-divider bg-surface px-4 py-6 text-center text-sm text-text-2">
              Nothing here with those filters.
            </p>
          ) : (
            /* A box per sitting rather than a thin text row - "I meant that it
               should be inside professional square boxes". One column on a
               375px phone, two from sm, three from lg. */
            <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((row) => {
                // Named by SUBJECT. Derived from row.section, this printed
                // "Reading" on every card of the Writing tab - the section
                // value is 'rw' for both tests, so sixteen Writing passages
                // introduced themselves as Reading on the one screen a student
                // uses to choose what to practise.
                const subjectLabel = PAST_PAPER_SUBJECT_LABEL[row.subject];
                // One 'rw' section is one PASSAGE, not a whole test - a sitting
                // contributes four or five cards that would otherwise be
                // indistinguishable. Numbered within the subject, in the order
                // the sections appear in the source PDF; see
                // listPastPaperSections().
                const unitWord = row.subject === "math" ? "Part" : "Passage";
                const unit =
                  row.unitCount > 1 ? ` · ${unitWord} ${row.unitIndex} of ${row.unitCount}` : "";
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
                            {subjectLabel}
                            {unit}
                          </span>
                        </span>

                        {/* The passage's own types, where it has any. A Reading
                            passage nobody has classified shows nothing here
                            rather than a guess. */}
                        {row.readingPassageTypes !== null && (
                          <span className="flex flex-wrap gap-1.5">
                            {row.readingPassageTypes.map((type) => (
                              <span
                                key={type}
                                className="rounded-full border border-divider px-2 py-0.5 text-xs text-text-3"
                              >
                                {PASSAGE_TYPE_LABEL[type]}
                              </span>
                            ))}
                          </span>
                        )}

                        <dl className="flex flex-col gap-1.5">
                          <MetaRow
                            label="Questions"
                            value={`${row.questionCount} question${
                              row.questionCount === 1 ? "" : "s"
                            }`}
                          />
                          {/* Replaces the old form/module count. */}
                          <MetaRow label="Duration" value={formatDuration(row.durationMinutes)} />
                          {/* Counted from this student's own answers, and from
                              how many students have opened this section - never
                              typed in, never a placeholder. */}
                          {/* NOT "Your score". These are 2017-2020 printed
                              papers and nothing in this codebase converts a
                              paper raw score to a digital scaled one - the
                              word "score" beside a number on an SAT product
                              reads as 520 or 1280, and this row has always
                              been a count of right answers. It now says so. */}
                          <MetaRow
                            label="Questions correct"
                            value={formatMyResult(
                              row.myCorrect,
                              row.myAnswered,
                              row.questionCount
                            )}
                          />
                          <MetaRow
                            label="Taken by"
                            value={
                              row.takerCount === 0
                                ? "Nobody yet"
                                : `${row.takerCount} student${row.takerCount === 1 ? "" : "s"}`
                            }
                          />
                        </dl>

                        {/* A filled button on every card regardless of state, so
                            nothing here can be mistaken for disabled. */}
                        <span className="mt-auto flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent">
                          {row.myAnswered > 0 ? "Continue section" : "Open section"}
                        </span>
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

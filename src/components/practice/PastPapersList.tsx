"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PAST_PAPER_SUBJECT_LABEL, type PastPaperSubject } from "@/lib/past-paper-subject";
import type {
  PastPaperListRow,
  PastPaperRegion,
  ReadingPassageType,
} from "@/lib/past-papers";
import { FilterChip, FilterSelect } from "@/components/app/FilterControls";
import { ChevronRightIcon } from "@/components/app/icons";
import { SubjectTabs } from "@/components/practice/SubjectTabLabel";
import { useLocale, useT } from "@/lib/i18n/client";
import { monthName, type T } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";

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
// The "Sort by:" words themselves came off later, when the owner looked at the
// finished screen and said "There's too many things". Three choosers that
// narrow the list are not a sort, and a label that names the wrong operation
// is worse than none - each chooser already says what it holds ("All years").
//
// The controls are the ones every list on the site has: FilterControls.tsx.

// A paper's month as the student reads it, 1-12: "March" / "Mart". The names
// come from the i18n helper, so Uzbek gets its own month names.
function monthLabel(locale: Locale, month: number): string {
  const name = monthName(locale, month - 1);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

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

const KNOWN_TYPES = PASSAGE_TYPES.map(({ type }) => type);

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
// the sitting this is, never a second copy of the date.
//
// PRINTED ONLY WHEN IT IS NOT USA. Every paper imported today is a USA paper,
// so this line read "USA paper" on every single card in the catalogue - a
// line of print that told a student nothing any card had not already told
// them, repeated on every card of the screen the owner called too busy. The
// day an International paper arrives, that card says so and the USA ones stay
// quiet; an Uzbek student looking for the paper they will actually meet still
// sees the one fact that matters.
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

// WHAT THE STUDENT HAS DONE HERE, COUNTED FROM WHAT THEY ANSWERED.
//
// The owner: "students should not add their scores themselves, rather, it
// should calculate automatically for paper based sat, it should show how many
// correct out of how many". Nothing here is typed in and nothing is a
// placeholder - myCorrect and myAnswered are counted on the server from this
// student's own attempt rows (CLAUDE.md: never hardcode student statistics).
//
// Three states, one short phrase each, because this now sits on the right of
// a single line rather than in a row of its own:
//   never touched   "Not started"
//   part-way        "3/10 answered" - progress, not a verdict. Reporting 1 of
//                   3 right to somebody three questions in is a true sentence
//                   that reads as a disaster, and it is not what they need to
//                   decide whether to carry on.
//   finished        "7/10 correct" - the raw count the owner asked for. A
//                   count, never a scaled score: these are 2017-2020 printed
//                   papers and nothing here converts one to the digital scale.
function formatMyResult(t: T, correct: number, answered: number, total: number): string {
  if (answered === 0) return t("Not started");
  if (answered < total) return t("{answered} of {total} answered", { answered, total });
  return t("{correct} of {total} correct", { correct, total });
}

// WHAT IS CHOSEN LIVES IN THE ADDRESS, ALL OF IT.
//
// The three helpers below are lifted out and run by
// tests/past-papers-list.test.ts, so each keeps its types in the signature and
// uses nothing from module scope.
type View = {
  subject: PastPaperSubject;
  year: string;
  month: string;
  region: string;
  types: ReadingPassageType[];
};

// ?subject=rw is from before Writing had a tab of its own; it meant Reading.
function readView(query: string, known: readonly ReadingPassageType[]): View {
  const params = new URLSearchParams(query);
  const subject = params.get("subject");
  const types = params.getAll("type");
  return {
    subject:
      subject === "reading" || subject === "rw"
        ? "reading"
        : subject === "writing"
          ? "writing"
          : "math",
    year: params.get("year") ?? "all",
    month: params.get("month") ?? "all",
    region: params.get("region") ?? "all",
    types: known.filter((type) => types.includes(type)),
  };
}

function viewHref(view: View): string {
  const params = new URLSearchParams({ subject: view.subject });
  if (view.year !== "all") params.set("year", view.year);
  if (view.month !== "all") params.set("month", view.month);
  if (view.region !== "all") params.set("region", view.region);
  for (const type of view.types) params.append("type", type);
  return `/app/past-papers?${params}`;
}

// An address can be old or typed by hand. A year this subject does not have
// would empty the list under a chooser that shows something else.
function offered(value: string, options: readonly { value: string }[]): string {
  return options.some((option) => option.value === value) ? value : "all";
}

export function PastPapersList({
  sections,
}: {
  sections: PastPaperListRow[];
  initialSubject: PastPaperSubject;
}) {
  const t = useT();
  const locale = useLocale();
  // THE WHOLE CATALOGUE IS ALREADY HERE, SO THE TAB IS A FILTER, NOT A VISIT.
  //
  // `sections` holds all three subjects - 42 rows, 16 KB, fetched once by the
  // page. Switching subject therefore costs zero requests: no server render, no
  // Supabase read, no blanked list while something loads, and the year / month
  // / region choosers keep working the instant the new rows appear.
  //
  // THE CHOICE IS READ FROM THE ADDRESS, NOT FROM initialSubject. Back restores
  // an older render of this page, with the subject the server knew THEN: a
  // student who chose Reading, opened a passage and pressed Back got Math under
  // an address that still said reading, and lost the year as well.
  //
  // `lastUrl` lets the address win when it changes under a mounted page. Why it
  // is compared with the last render and not with the choice: see
  // ReviewQuestionTables.tsx, which has the same few lines.
  const fromUrl = useSearchParams().toString();
  const [view, setView] = useState<View>(() => readView(fromUrl, KNOWN_TYPES));
  const [lastUrl, setLastUrl] = useState(fromUrl);
  if (fromUrl !== lastUrl) {
    setLastUrl(fromUrl);
    setView(readView(fromUrl, KNOWN_TYPES));
  }
  const { subject, types } = view;

  // THE URL STILL SAYS WHAT IS CHOSEN, WITHOUT ASKING FOR THE PAGE AGAIN.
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
  function choose(next: View) {
    setView(next);
    // Guarded as CourseCatalog guards its own: a failure here must never stop
    // the list from changing.
    try {
      window.history.replaceState(null, "", viewHref(next));
    } catch {
      // Ignored on purpose.
    }
  }

  function chooseSubject(next: PastPaperSubject) {
    // A year that exists in Reading need not exist in Math, and a filter left
    // set across the switch shows an empty list with no visible cause - the
    // same reason choosing a year resets the month below.
    choose({ subject: next, year: "all", month: "all", region: "all", types: [] });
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
      { value: "all", label: t("All years") },
      ...years.map((y) => ({ value: String(y), label: String(y) })),
    ];
  }, [inSubject, t]);
  const year = offered(view.year, yearOptions);

  const inYear = useMemo(
    () => inSubject.filter((s) => year === "all" || String(s.paper.year) === year),
    [inSubject, year]
  );

  const monthOptions = useMemo(() => {
    const months = [...new Set(inYear.map((s) => s.paper.month))].sort((a, b) => a - b);
    return [
      { value: "all", label: t("All months") },
      ...months.map((m) => ({ value: String(m), label: monthLabel(locale, m) })),
    ];
  }, [inYear, t, locale]);
  const month = offered(view.month, monthOptions);

  const inMonth = useMemo(
    () => inYear.filter((s) => month === "all" || String(s.paper.month) === month),
    [inYear, month]
  );

  const regionOptions = useMemo(() => {
    const regions = [...new Set(inMonth.map((s) => s.paper.region))].sort(
      (a, b) => REGION_ORDER[a] - REGION_ORDER[b]
    );
    return [
      { value: "all", label: t("All regions") },
      ...regions.map((r) => ({ value: r, label: t(REGION_FILTER_LABELS[r]) })),
    ];
  }, [inMonth, t]);
  const region = offered(view.region, regionOptions);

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
    choose({
      ...view,
      types: types.includes(type) ? types.filter((kept) => kept !== type) : [...types, type],
    });
  }

  // REGION IS ASKED ONLY WHEN THERE IS SOMETHING TO CHOOSE BETWEEN. Every
  // paper imported today is a USA paper, so the third chooser offered "All
  // regions" and "USA" - a control whose only two settings show the same list.
  // It comes back by itself the day a second region exists in the rows above
  // it, and it stays if the student has already narrowed by it, so a chosen
  // filter can never be hidden while it is still hiding cards.
  const showRegion = regionOptions.length > 2 || region !== "all";

  return (
    <div>
      <SubjectTabs
        tabs={SUBJECT_TABS.map((tab) => ({ ...tab, label: t(tab.label) }))}
        active={subject}
        onSelect={chooseSubject}
      />

      {inSubject.length === 0 ? (
        <p className="mt-6 rounded-card bg-surface p-8 text-center text-text-2">{t(EMPTY_MESSAGE[subject])}</p>
      ) : (
        <div className="@container mt-4">
          {/* THE FILTERS, WITHOUT THE FURNITURE.
              This was two bordered, filled boxes stacked one on the other, the
              first headed "Sort by:" - a label that was wrong, because these
              choosers FILTER the list and never reorder it - and the second
              headed "Passage type:" over chips that wrapped onto three lines
              at 375px. Two boxes, two headings and five rows of controls before
              the first paper.

              Now: Year and Month side by side in one row at every width (each
              names itself - "All years", "All months" - so neither needs a
              heading), Region beside them only when there is a region to
              choose, and the passage types as one strip that scrolls sideways
              under them. */}
          <div
            className={`grid gap-2 ${
              showRegion ? "grid-cols-2 sm:max-w-xl sm:grid-cols-3" : "grid-cols-2 sm:max-w-md"
            }`}
          >
            <FilterSelect
              label={t("Year")}
              value={year}
              options={yearOptions}
              // The month and region almost certainly do not exist inside
              // the new year, and leaving them set shows an empty list with
              // no visible cause.
              onChange={(v) => choose({ ...view, year: v, month: "all", region: "all" })}
            />
            <FilterSelect
              label={t("Month")}
              value={month}
              options={monthOptions}
              onChange={(v) => choose({ ...view, month: v, region: "all" })}
            />
            {showRegion && (
              <FilterSelect
                label={t("Region")}
                value={region}
                options={regionOptions}
                onChange={(v) => choose({ ...view, region: v })}
              />
            )}
          </div>

          {showTypeFilter && (
            /* ONE STRIP, NOT A BOX. Its own row rather than a fourth <select>,
               because this one is multi-select and a native <select multiple>
               on a phone is a scrolling box nobody can work. It scrolls
               sideways at 375px instead of wrapping, so six 44px chips cost
               one row of height rather than three, and it runs to the screen
               edge (-mx-5 px-5) so a half-visible last chip says "there is
               more this way". The group's name is what the old heading said,
               kept for the ear. */
            <div
              role="group"
              aria-label={t("Passage type")}
              className="-mx-5 mt-2 overflow-x-auto px-5"
            >
              <div className="flex w-max gap-2 pb-1">
                <FilterChip
                  label={t("All types")}
                  active={types.length === 0}
                  onClick={() => choose({ ...view, types: [] })}
                />
                {PASSAGE_TYPES.map(({ type, label }) => (
                  <FilterChip
                    key={type}
                    label={t(label)}
                    active={types.includes(type)}
                    onClick={() => toggleType(type)}
                  />
                ))}
              </div>
            </div>
          )}

          {filtered && (
            <p className="mt-2 text-sm text-text-2" aria-live="polite">
              {t("Showing {shown} of {total}", { shown: visible.length, total: inSubject.length })}
            </p>
          )}

          {visible.length === 0 ? (
            <p className="mt-6 rounded-card bg-surface px-4 py-6 text-center text-text-2">
              {t("Nothing here with those filters.")}
            </p>
          ) : (
            /* A box per sitting rather than a thin text row - "I meant that it
               should be inside professional square boxes". One column on a
               phone, and up to four as the page gets wider. Counted on the
               page and not on the window, because the menu beside it takes a
               part of the window: four on a 1280px screen left a card so
               narrow that "43 of 58 correct" broke in two. */
            <ul className="mt-3 grid grid-cols-1 gap-3 @min-[34rem]:grid-cols-2 @min-[52rem]:grid-cols-3 @min-[68rem]:grid-cols-4">
              {visible.map((row) => {
                // One 'rw' section is one PASSAGE, not a whole test - a sitting
                // contributes four or five cards that would otherwise be
                // indistinguishable. Numbered within the subject, in the order
                // the sections appear in the source PDF; see
                // listPastPaperSections().
                const unitVars = { index: row.unitIndex, count: row.unitCount };
                const unit =
                  row.unitCount > 1
                    ? row.subject === "math"
                      ? t("Part {index} of {count}", unitVars)
                      : t("Passage {index} of {count}", unitVars)
                    : null;
                // ONE QUIET LINE UNDER THE DATE, holding only what tells two
                // cards apart: the edition when it is not the usual one, the
                // passage's place in its booklet, and the passage's own types.
                //
                // Not the subject. The card used to print "Reading" under the
                // date of every card on the Reading tab - the tab directly
                // above says it, once. It is still in the link's accessible
                // name (the sr-only span below), because a screen reader's list
                // of links is read without the tab beside it.
                //
                // The types are plain words here, not boxes: a box is the shape
                // of a control on this screen (the filters above), and a box you
                // cannot press is a small lie. A passage nobody has classified
                // shows no type rather than a guess.
                const detail = [
                  row.paper.region === "USA" ? null : t(REGION_LABELS[row.paper.region]),
                  unit,
                  ...(row.readingPassageTypes ?? []).map((type) => t(PASSAGE_TYPE_LABEL[type])),
                ].filter((part): part is string => Boolean(part));
                // PART-WAY THROUGH is the one state that earns a filled button.
                // It used to be filled on every card "so nothing could be
                // mistaken for disabled" - and a wall of identical blue bars
                // made every card shout the same thing, so the one card a
                // student had actually started looked like all the others. The
                // whole card is the link (it always was), every other card has a
                // quiet arrow, and the card you left half-done is the one with a
                // bar across it.
                const inProgress = row.myAnswered > 0 && row.myAnswered < row.questionCount;
                return (
                  <li key={row.id}>
                    <Link
                      href={`/app/past-papers/${row.id}`}
                      className="flex h-full min-h-11 flex-col gap-1 rounded-card bg-surface p-4 hover:bg-lift"
                    >
                      <span className="sr-only">{t(PAST_PAPER_SUBJECT_LABEL[row.subject])}: </span>
                      <span className="flex items-center justify-between gap-3">
                        {/* The head the owner asked for: the sitting's date,
                            big - never the date twice. */}
                        <span className="font-heading text-base font-semibold text-text">
                          {monthLabel(locale, row.paper.month)} {row.paper.year}
                        </span>
                        {!inProgress && <ChevronRightIcon className="h-4 w-4 shrink-0 text-blue" />}
                      </span>

                      {detail.length > 0 && (
                        <span className="text-sm text-text-2">{detail.join(", ")}</span>
                      )}

                      {/* THE ONE META LINE. It was a four-row definition list -
                          Questions, Duration, Questions correct, Taken by - on
                          every card. Duration is the printed test's clock
                          divided across its passages, a number nobody sits
                          against on an untimed practice screen; "Taken by" was
                          a count of other students, which says nothing about
                          whether THIS student should open it. What is left is
                          what a student chooses by: how long it is, and how far
                          they have got. */}
                      <span className="mt-auto flex items-baseline justify-between gap-3 pt-2 text-sm">
                        <span className="text-text-2">
                          {row.questionCount === 1
                            ? t("{n} question", { n: row.questionCount })
                            : t("{n} questions", { n: row.questionCount })}
                        </span>
                        <span
                          className={row.myAnswered > 0 ? "text-text" : "text-text-2"}
                        >
                          {formatMyResult(t, row.myCorrect, row.myAnswered, row.questionCount)}
                        </span>
                      </span>

                      {inProgress && (
                        <span className="mt-2 flex min-h-11 w-full items-center justify-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent">
                          {t("Continue")}
                        </span>
                      )}
                    </Link>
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

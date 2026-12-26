"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { parseFilter, type ReviewCounts, type ReviewFilter, type ReviewVerdict } from "@/lib/mock-review-grade";

// SCORE DETAILS' QUESTION TABLES, AND THE "SHOW" CHIPS ABOVE THEM.
//
// THE CHIPS FILTER ROWS THAT ARE ALREADY HERE. Each chip used to be a link to
// ?show=..., and the page re-ran the whole review on the server - getExamState
// and eight more database reads - to send back a table the phone already had.
// Next keys a page by its path WITHOUT the search params, so the loading
// skeleton could not show either: a student tapped "Incorrect" and nothing at
// all changed for a second or more, then tapped again. Every row of every
// module is in the props below, so choosing a filter is now an array filter
// in the browser and the table changes in the same frame as the tap.
//
// THE ADDRESS BAR STILL FOLLOWS, via history.replaceState rather than a
// navigation - the device PastPapersList.tsx and CourseCatalog.tsx use for
// their tabs, for the same reasons. A reload, a shared link and the question
// page's "All questions" link all still land on the chosen filter, nothing is
// fetched, and replace rather than push means Back leaves Score details
// instead of walking back through every chip the student tried.
//
// STILL LINKS, AND THAT IS NOT DECORATION. Each chip is an <a> with the real
// href of its view, as SubjectTabLabel.tsx's tabs are: middle-click and
// open-in-new-tab work, a screen reader hears "link, current page", and - on a
// cheap phone where the page's JavaScript can take seconds to arrive - a tap
// before hydration is an ordinary page load to the right filter instead of a
// dead button. Only the plain left click is taken over, once the page is live.
// Bare <a>, not next/link: Link would prefetch three copies of this same page.
//
// WHAT THE BROWSER IS HANDED is exactly what the table prints - built field by
// field on the server (forTheTable in the page). No question HTML, no domain,
// no skill, no question id. A row withheld because it is also on a live exam
// arrives with correctAnswer and verdict already null; nothing here can
// recover what the server kept back.

export type ReviewTableRow = {
  index: number;
  numberInModule: number;
  // The student's own saved answer. Printed as TEXT, never as HTML: it is the
  // one string on this screen that came from a browser, not the question bank.
  yourAnswer: string | null;
  correctAnswer: string | null;
  verdict: ReviewVerdict | null;
  withheld: boolean;
};

export type ReviewTableModule = {
  seq: number;
  section: "rw" | "math";
  moduleNo: number;
  questionCount: number;
  rawScore: number;
  endedBy: "student" | "timeout" | "violation" | null;
  voided: boolean;
  rows: ReviewTableRow[];
};

const SECTION_LABEL = { rw: "Reading & Writing", math: "Math" } as const;

const FILTERS: { value: ReviewFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "incorrect", label: "Incorrect" },
  { value: "omitted", label: "Omitted" },
];

// The helpers below are lifted out of this file and RUN by
// tests/mock-review-taps.test.ts - a "use client" module cannot be imported
// under --conditions=react-server. So each keeps its types in the signature
// and none in the body, takes no optional parameter, and uses nothing from
// module scope.

type ClickLike = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

// Which clicks belong to the page and which to the browser. Middle-click and
// ctrl/cmd-click open a new tab, shift a window, alt downloads - swallowing
// any of them would break a promise the anchor makes by being an anchor.
function plainClick(event: ClickLike): boolean {
  if (event.button !== 0) return false;
  return !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

// Score details, or one question of it, with the filter carried along - so a
// question opened from "Incorrect" steps mistake to mistake. "All" is the bare
// address, as it always was.
function filterHref(sessionId: string, filter: ReviewFilter, index: number | null): string {
  const base = `/app/mocks/${sessionId}/review${index === null ? "" : `/${index}`}`;
  return filter === "all" ? base : `${base}?show=${filter}`;
}

// THE SAME RULE AS rowsFor in src/lib/mock-review-grade.ts, which is the list
// the question page's Previous / Next walks. It is restated rather than called
// only because rowsFor takes the server's full row type and these rows are
// deliberately smaller; the test runs both on one attempt and fails if they
// ever choose different rows.
function shownIn(rows: readonly ReviewTableRow[], filter: ReviewFilter): ReviewTableRow[] {
  return filter === "all" ? rows.slice() : rows.filter((r) => r.verdict === filter);
}

export function ReviewQuestionTables({
  sessionId,
  modules,
  counts,
}: {
  sessionId: string;
  modules: ReviewTableModule[];
  counts: ReviewCounts;
}) {
  // THE FIRST FILTER IS READ FROM THE ADDRESS BAR, here in the browser, not
  // handed down by the server. Back can restore an older render of this page
  // under a newer URL; reading the URL itself means the chips and the table
  // can never say one filter while the address bar says another.
  const t = useT();
  const fromUrl = parseFilter(useSearchParams().get("show"));
  const [filter, setFilter] = useState<ReviewFilter>(fromUrl);
  // If the address bar CHANGES under a page that stays mounted - Back or
  // Forward between two views of it - the address bar wins. React's "adjust
  // state while rendering" pattern, so it lands in the same render rather than
  // flashing the old filter for a frame.
  //
  // It compares the URL with the URL of the LAST RENDER, never with the
  // filter. Next applies a replaceState to useSearchParams inside a
  // transition, so for the render straight after a tap the hook still reports
  // the old filter. Comparing that with the chip just tapped would read as
  // "the URL disagrees" and snap the table back to the old filter until the
  // transition landed - the very flicker this component exists to remove.
  const [lastUrl, setLastUrl] = useState<ReviewFilter>(fromUrl);
  if (fromUrl !== lastUrl) {
    setLastUrl(fromUrl);
    setFilter(fromUrl);
  }

  function choose(next: ReviewFilter) {
    setFilter(next);
    // Guarded as CourseCatalog guards its own: the URL is a convenience, the
    // filter is the feature, and a failure here must never stop the switch.
    try {
      window.history.replaceState(null, "", filterHref(sessionId, next, null));
    } catch {
      // Ignored on purpose.
    }
  }

  const shownCount = modules.reduce((sum, m) => sum + shownIn(m.rows, filter).length, 0);

  return (
    <>
      <nav aria-label={t("Show")} className="mt-3">
        <ul className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = f.value === filter;
            return (
              <li key={f.value}>
                <a
                  href={filterHref(sessionId, f.value, null)}
                  aria-current={active ? "page" : undefined}
                  onClick={(e) => {
                    if (!plainClick(e)) return;
                    e.preventDefault();
                    choose(f.value);
                  }}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3.5 text-sm ${
                    active
                      ? "border-blue bg-blue/10 text-text"
                      : "border-divider text-text-2 hover:border-input-border hover:text-text"
                  }`}
                >
                  {t(f.label)}
                  <span className="text-text-2">{counts[f.value]}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      {shownCount === 0 && (
        <p className="mt-6 rounded-card bg-surface px-4 py-6 text-center text-base text-text-2">
          {filter === "incorrect"
            ? t("No incorrect answers on this attempt.")
            : filter === "omitted"
              ? t("You answered every question you reached.")
              : t("There are no questions to show for this attempt.")}
        </p>
      )}

      {modules.map((m) => {
        const rows = shownIn(m.rows, filter);
        if (rows.length === 0) return null;
        return (
          <div key={m.seq} className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="font-semibold text-text">
                {t("{section}, Module {n}", { section: t(SECTION_LABEL[m.section]), n: m.moduleNo })}
              </h3>
              <p className="text-sm text-text-2">
                {m.voided
                  ? t("0 of {total}, ended by focus mode", { total: m.questionCount })
                  : m.endedBy === "timeout"
                    ? t("{correct} of {total} correct, time ran out", { correct: m.rawScore, total: m.questionCount })
                    : t("{correct} of {total} correct", { correct: m.rawScore, total: m.questionCount })}
              </p>
            </div>
            <QuestionTable rows={rows} sessionId={sessionId} filter={filter} />
          </div>
        );
      })}
    </>
  );
}

function QuestionTable({
  rows,
  sessionId,
  filter,
}: {
  rows: ReviewTableRow[];
  sessionId: string;
  filter: ReviewFilter;
}) {
  const t = useT();
  return (
    // A real <table>: this IS tabular data, and a screen reader should announce
    // "Correct Answer, B" rather than a run of loose letters. Square corners -
    // CLAUDE.md sets 0 on tables.
    <table className="mt-2 w-full table-fixed border-collapse border border-divider text-sm">
      <thead className="bg-surface text-left text-xs text-text-2">
        <tr>
          <th scope="col" className="w-12 border-b border-divider px-2 py-2 font-medium sm:w-20 sm:px-3">
            <span className="sm:hidden">#</span>
            <span className="hidden sm:inline">{t("Question")}</span>
          </th>
          <th scope="col" className="border-b border-divider px-2 py-2 font-medium sm:px-3">
            {t("Correct answer")}
          </th>
          <th scope="col" className="border-b border-divider px-2 py-2 font-medium sm:px-3">
            {t("Your answer")}
          </th>
          <th scope="col" className="w-[5.5rem] border-b border-divider px-2 py-2 font-medium sm:w-28 sm:px-3">
            <span className="sr-only">{t("Actions")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.index} className="border-b border-divider last:border-b-0">
            <td className="px-2 py-1 font-heading text-text-2 sm:px-3">{r.numberInModule}</td>
            <td className="px-2 py-1 break-words text-text sm:px-3">
              {r.withheld ? <span className="text-text-3">{t("Hidden for now")}</span> : r.correctAnswer}
            </td>
            <td className="px-2 py-1 break-words sm:px-3">
              <YourAnswer row={r} />
            </td>
            <td className="px-2 py-1 sm:px-3">
              <Link
                href={filterHref(sessionId, filter, r.index)}
                aria-label={t("Review question {n}", { n: r.numberInModule })}
                className="flex min-h-11 items-center justify-center rounded-control px-2 text-sm font-medium text-blue hover:bg-surface"
              >
                {t("Review")}
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// "B; Correct" in green and "B; Incorrect" in red is College Board's own
// wording and colour. The word is always spelled out, never colour alone: a
// student who cannot tell red from green must not lose the one fact this
// column exists to give.
function YourAnswer({ row }: { row: ReviewTableRow }) {
  const t = useT();
  if (row.withheld) {
    return <span className="text-text-2">{row.yourAnswer ?? "—"}</span>;
  }
  if (row.verdict === "omitted") return <span className="text-text-3">{t("Omitted")}</span>;
  return (
    <span className={row.verdict === "correct" ? "text-green" : "text-red"}>
      {row.yourAnswer}; {row.verdict === "correct" ? t("Correct") : t("Incorrect")}
    </span>
  );
}

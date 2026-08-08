"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { PastPaperRegion, PastPaperSectionWithPaper } from "@/lib/past-papers";

// Changes.pdf item 16, verbatim: "Instead of difficult status sort by, we
// should basically have a Year/Month/International, Us asia or whatever we
// should sort it out by that." Scoped to exactly that: reordering the list
// listPastPaperSections() already returns. No new data, no backend change.
type SortKey = "year" | "month" | "region";

const SORT_LABELS: Record<SortKey, string> = { year: "Year", month: "Month", region: "Region" };

// Fixed display order rather than alphabetical - USA/INT/other reads better
// than INT/USA/other, and matches the type's own declaration order in
// src/lib/past-papers.ts.
const REGION_ORDER: Record<PastPaperRegion, number> = { USA: 0, INT: 1, other: 2 };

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

function sortSections(
  sections: PastPaperSectionWithPaper[],
  sortBy: SortKey
): PastPaperSectionWithPaper[] {
  const copy = [...sections];
  copy.sort((a, b) => {
    if (sortBy === "month") {
      // Same calendar month across years grouped together (all the Augusts,
      // then all the Mays, ...), newest year first within a month.
      return a.paper.month - b.paper.month || b.paper.year - a.paper.year;
    }
    if (sortBy === "region") {
      return (
        REGION_ORDER[a.paper.region] - REGION_ORDER[b.paper.region] ||
        b.paper.year - a.paper.year ||
        b.paper.month - a.paper.month
      );
    }
    // "year": the same newest-first order the server already returns.
    return b.paper.year - a.paper.year || b.paper.month - a.paper.month;
  });
  return copy;
}

export function PastPapersList({
  sections,
  emptyMessage,
}: {
  sections: PastPaperSectionWithPaper[];
  emptyMessage: string;
}) {
  const [sortBy, setSortBy] = useState<SortKey>("year");
  const sorted = useMemo(() => sortSections(sections, sortBy), [sections, sortBy]);

  if (sections.length === 0) {
    return (
      <div className="mt-6 rounded-[2px] border border-divider bg-surface p-8 text-center">
        <p className="text-sm text-text-2">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <>
      <div className="mt-6 flex items-center justify-end gap-2">
        <label htmlFor="past-papers-sort" className="text-sm text-text-2">
          Sort by
        </label>
        <select
          id="past-papers-sort"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="min-h-11 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text"
        >
          {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
            <option key={key} value={key}>
              {SORT_LABELS[key]}
            </option>
          ))}
        </select>
      </div>

      <ul className="mt-4 flex flex-col gap-3">
        {sorted.map((section) => (
          <li key={section.id}>
            <Link
              href={`/app/past-papers/${section.id}`}
              className="flex items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface p-4 hover:border-input-border"
            >
              <span>
                <span className="block text-base font-medium text-text">
                  {MONTHS[section.paper.month]} {section.paper.year}
                  {section.paper.region !== "USA" && (
                    <span className="text-text-3"> · {section.paper.region}</span>
                  )}
                </span>
                <span className="mt-0.5 block text-sm text-text-2">
                  {section.section === "math" ? "Math" : "Reading & Writing"} ·{" "}
                  {section.questionCount} question{section.questionCount === 1 ? "" : "s"}
                </span>
              </span>
              <span aria-hidden className="shrink-0 text-text-3">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

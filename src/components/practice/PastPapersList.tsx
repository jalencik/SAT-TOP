"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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

// The "Sort by" control. Was a plain native <select> - the owner's live-
// testing complaint was that it looked and behaved unlike anything else in
// the app ("what the hell is wrong with sorting out section"). Replaced with
// a button + menu built the same way MoreMenu.tsx (the exam surface's
// overflow menu) already does it in this codebase: a pointerdown-outside +
// Escape listener pair, bg-surface/border-divider/rounded-[2px] panel. Reused
// rather than reinvented, so this doesn't become a second dropdown language.
function SortMenu({
  value,
  onChange,
  labelId,
}: {
  value: SortKey;
  onChange: (key: SortKey) => void;
  labelId: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${labelId}-value`}
        className="flex min-h-11 items-center gap-2 rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text focus-visible:outline-2 focus-visible:outline-blue"
      >
        <span id={`${labelId}-value`}>{SORT_LABELS[value]}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 text-text-2 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          aria-labelledby={labelId}
          className="absolute right-0 z-40 mt-1 w-44 rounded-[2px] border border-divider bg-surface py-1 shadow-lg"
        >
          {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
            <button
              key={key}
              type="button"
              role="option"
              aria-selected={key === value}
              onClick={() => {
                onChange(key);
                setOpen(false);
              }}
              className={`flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm hover:bg-canvas ${
                key === value ? "text-text" : "text-text-2"
              }`}
            >
              {SORT_LABELS[key]}
              {key === value && (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="shrink-0 text-blue"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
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
        <span id="past-papers-sort-label" className="text-sm text-text-2">
          Sort by
        </span>
        <SortMenu value={sortBy} onChange={setSortBy} labelId="past-papers-sort-label" />
      </div>

      {/* Changes.pdf item 16: a box per sitting instead of a thin text row -
          "I meant that it should be inside professional square boxes" - grid
          of cards, one column on a 375px phone, three across on desktop. The
          whole card is the tap target (one <Link>, not a button nested inside
          it), on purpose: a small pill in the corner of an otherwise
          plain-looking row is exactly the shape of control a phone-first
          audience can miss or mistake for inert text, which was one of the
          owner's own live-testing complaints about the Mocks list (see
          src/app/app/mocks/page.tsx's matching redesign). "Duration" and
          "Last score", both in item 16's reference screenshot, are left out
          rather than faked - past papers are untimed self-study
          (PastPaperRunner.tsx's own header comment) so there is no duration
          to show, and per-section attempt aggregates are not part of what
          listPastPaperSections() fetches today. */}
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((section) => (
          <li key={section.id}>
            <Link
              href={`/app/past-papers/${section.id}`}
              className="flex h-full flex-col justify-between gap-4 rounded-[2px] border border-divider bg-surface p-4 hover:border-input-border"
            >
              <span>
                <span className="block text-base font-medium text-text">
                  {MONTHS[section.paper.month]} {section.paper.year}
                  {section.paper.region !== "USA" && (
                    <span className="text-text-3"> · {section.paper.region}</span>
                  )}
                </span>
                <span className="mt-1 block text-sm text-text-2">
                  {section.section === "math" ? "Math" : "Reading"} ·{" "}
                  {section.questionCount} question{section.questionCount === 1 ? "" : "s"}
                </span>
              </span>
              {/* A filled button, never the muted outline style, on every
                  card regardless of state - so nothing here can be mistaken
                  for disabled. */}
              <span className="flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent">
                Open section
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

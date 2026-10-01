"use client";

import { useState } from "react";
import type { StudentResult } from "@/lib/site-content";

const SAT_TOTAL_MAX = 1600;
// Each SAT section is scored 200-800, so a bar drawn from zero would make a
// 200 (the floor) look like a quarter of a perfect score. Bars run across the
// range a student can actually move within.
const SECTION_MIN = 200;
const SECTION_MAX = 800;

function sectionPercent(score: number): number {
  const clamped = Math.min(Math.max(score, SECTION_MIN), SECTION_MAX);
  return ((clamped - SECTION_MIN) / (SECTION_MAX - SECTION_MIN)) * 100;
}

/** null when a student's before-score was never published - the badge hides. */
function gainOf(student: StudentResult): number | null {
  if (student.fromScore <= 0 || student.fromScore >= student.total) return null;
  return student.total - student.fromScore;
}

// THE RULED GRID ALWAYS FINISHES ITS LAST ROW.
//
// Measured at 375px on 2026-09-10: fifteen published students in a
// two-column grid leave one card alone on the last row and a 171 x 71px hole
// beside it, so the block of hairlines that is meant to read as a score table
// stops half way across its own bottom edge. Features.tsx already names this
// as "the single ugliest thing a bordered grid can do" and solves it by
// having exactly eight cards; this grid cannot, because the count is whatever
// the owner has published and changes every time a student agrees to be
// listed.
//
// So the shortfall is filled rather than designed around. The awkward part is
// that this grid is 2 across below sm and 3 across from sm up, and one list
// leaves a DIFFERENT remainder at each width - fifteen is short by one at two
// columns and short by nothing at three. A single set of filler cells cannot
// satisfy both, so each filler carries the breakpoint it belongs to:
//
//   ""               drawn at both widths
//   "sm:hidden"      drawn only in the two-column grid
//   "hidden sm:block" drawn only in the three-column grid
//
// The three strings are written out whole. Tailwind finds classes by scanning
// source text, so a class assembled with `${}` has no CSS behind it and the
// fillers would either never appear or never leave - the same trap
// Teachers.tsx documents for its grid options.
//
// Filler cells are inert: no button, no tab stop, aria-hidden, no text. They
// are the rule continuing to the edge of the table, which is all the eye
// wants from them.
export function scoreGridFillers(count: number): string[] {
  if (count <= 0) return [];
  const shortAt = (columns: number) => (columns - (count % columns)) % columns;
  const narrow = shortAt(2);
  const wide = shortAt(3);

  const fillers: string[] = [];
  for (let i = 0; i < Math.max(narrow, wide); i++) {
    const inNarrow = i < narrow;
    const inWide = i < wide;
    if (inNarrow && inWide) fillers.push("");
    else if (inNarrow) fillers.push("sm:hidden");
    else fillers.push("hidden sm:block");
  }
  return fillers;
}

/**
 * The spec's results panel: a headline score for whichever student is
 * selected, a grid of every published score, and a report for whichever one
 * the student taps. Rendered only when there are real students to show - the
 * empty case is handled by the section around it.
 */
export function ScoreExplorer({ students }: { students: StudentResult[] }) {
  const [selectedId, setSelectedId] = useState(students[0].id);
  const selected = students.find((s) => s.id === selectedId) ?? students[0];
  const gain = gainOf(selected);

  return (
    <div className="mt-10">
      {/* The headline claim - whichever student is selected below, in the
          same oversized treatment a College Board report gives its own
          total. Swaps the instant a different chip is tapped. */}
      <div className="border border-divider bg-surface p-5 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div>
            <p className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
              Verified score report
            </p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className="font-heading text-5xl font-semibold text-text sm:text-6xl">
                {selected.total.toLocaleString("en-US")}
              </span>
              <span className="text-sm text-text-3">/ {SAT_TOTAL_MAX}</span>
            </p>
            <p className="mt-1 text-sm text-text-2">{selected.name}</p>
          </div>

          {gain !== null && (
            <div className="rounded-[2px] border border-green/40 bg-green/10 px-3 py-2 text-right">
              <span className="block font-heading text-lg font-semibold text-green">
                +{gain} points
              </span>
              <span className="block text-[0.6875rem] text-text-3">
                {selected.fromScore.toLocaleString("en-US")} &rarr;{" "}
                {selected.total.toLocaleString("en-US")}
                {selected.prepMonths > 0 &&
                  ` · ${selected.prepMonths} month${
                    selected.prepMonths === 1 ? "" : "s"
                  } of prep`}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10">
        <div>
          <p className="mb-3 text-xs text-text-3">
            Tap a score to see that student&apos;s full report.
          </p>
          <div
            role="group"
            aria-label="Published student scores"
            className="grid grid-cols-2 border-t border-l border-divider sm:grid-cols-3"
          >
            {students.map((student) => {
              const active = student.id === selected.id;
              return (
                <button
                  key={student.id}
                  type="button"
                  onClick={() => setSelectedId(student.id)}
                  aria-pressed={active}
                  className={`min-h-16 border-r border-b border-divider px-3 py-3 text-left transition-colors ${
                    active ? "bg-canvas" : "hover:bg-surface/60"
                  }`}
                >
                  <span
                    className={`block font-heading text-lg font-semibold ${
                      active ? "text-blue" : "text-text"
                    }`}
                  >
                    {student.total.toLocaleString("en-US")}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-text-2">
                    {student.name}
                  </span>
                </button>
              );
            })}
            {scoreGridFillers(students.length).map((visibility, i) => (
              <div
                key={`filler-${i}`}
                aria-hidden
                className={`min-h-16 border-r border-b border-divider ${visibility}`}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {selected.story !== "" && (
            <figure className="border-l-2 border-blue bg-surface px-5 py-4">
              {/* The stories are the students' own words, and they wrote them
                  in Uzbek; the document is lang="en". Without this a screen
                  reader pronounces the quote with English rules, and a
                  translation tool skips it as already-English. The name in
                  the figcaption stays under the document language. */}
              <blockquote lang="uz" className="text-sm leading-6 text-text-2">
                {selected.story}
              </blockquote>
              <figcaption className="mt-3 text-xs text-text-3">
                {selected.name}
              </figcaption>
            </figure>
          )}

          {/* Deliberately not a facsimile of the College Board report in the
              spec's reference screenshot - same information, our own styling.
              Reproducing their marks is a trademark exposure the founder
              specifically asked us to think about. */}
          <div className="border border-divider bg-surface p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-3 border-b border-divider pb-3">
              <span className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
                Score report
              </span>
              <span className="truncate text-sm text-text-2">{selected.name}</span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-heading text-4xl font-semibold text-text sm:text-5xl">
                {selected.total.toLocaleString("en-US")}
              </span>
              <span className="text-sm text-text-3">/ {SAT_TOTAL_MAX}</span>
            </p>

            <dl className="mt-6 space-y-5">
              <SectionBar label="Reading &amp; Writing" score={selected.ebrw} />
              <SectionBar label="Math" score={selected.math} />
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}

// One group per section, and a dl group may hold ONLY dt and dd - the bar and
// the scale note used to sit beside the pair in their own div and p, which
// Lighthouse failed as an invalid list. They are now a second dd of the same
// term (one term, two descriptions is valid HTML). flex-wrap keeps the picture:
// label and score share the first line, the full-width dd wraps beneath them.
function SectionBar({ label, score }: { label: string; score: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between">
      <dt className="text-sm text-text-2">{label}</dt>
      <dd className="font-heading text-lg font-semibold text-text">
        {score.toLocaleString("en-US")}
      </dd>
      <dd className="w-full">
        <div aria-hidden className="mt-2 h-1.5 w-full bg-canvas">
          <div className="h-1.5 bg-blue" style={{ width: `${sectionPercent(score)}%` }} />
        </div>
        <span className="mt-1 block text-[0.6875rem] text-text-3">
          {SECTION_MIN}&ndash;{SECTION_MAX} scale
        </span>
      </dd>
    </div>
  );
}

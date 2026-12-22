"use client";

import { useState } from "react";
import type { StudentResult } from "@/lib/site-content";

// Each SAT section is scored 200-800, so a bar drawn from zero would make a 200
// (the floor) look like a quarter of a perfect score. The bars run across the
// range a student can actually move within.
const SECTION_MIN = 200;
const SECTION_MAX = 800;

function sectionPercent(score: number): number {
  const clamped = Math.min(Math.max(score, SECTION_MIN), SECTION_MAX);
  return ((clamped - SECTION_MIN) / (SECTION_MAX - SECTION_MIN)) * 100;
}

/** null when a student's score from before was never published. */
function gainOf(student: StudentResult): number | null {
  if (student.fromScore <= 0 || student.fromScore >= student.total) return null;
  return student.total - student.fromScore;
}

// EVERY PUBLISHED SCORE AT ONCE, AND ONE STUDENT'S REPORT UNDER THEM.
//
// The report stands right below the scores: on a phone the two fit on one
// screen, so a tap shows what it did. The scores fill as many columns as the
// screen has room for, five on a phone and all of them in one row on a
// computer, however many students the owner publishes.
export function ScoreExplorer({ students }: { students: StudentResult[] }) {
  const [selectedId, setSelectedId] = useState(students[0].id);
  const selected = students.find((s) => s.id === selectedId) ?? students[0];
  const gain = gainOf(selected);

  return (
    <div className="mt-10 sm:mt-14">
      <p id="scores-hint" className="text-base text-text-2">
        Tap a score to meet the student.
      </p>
      <div
        role="group"
        aria-label="Published student scores"
        aria-describedby="scores-hint"
        className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(3.75rem,1fr))] gap-2"
      >
        {students.map((student) => {
          const active = student.id === selected.id;
          return (
            <button
              key={student.id}
              type="button"
              onClick={() => setSelectedId(student.id)}
              aria-pressed={active}
              aria-label={`${student.total}, ${student.name}`}
              className={`min-h-12 rounded-control font-heading text-[0.9375rem] font-semibold tabular-nums ${
                active ? "bg-picked text-on-picked" : "bg-surface text-text hover:bg-lift"
              }`}
            >
              {student.total}
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid gap-6 rounded-card bg-surface p-5 sm:p-7 lg:grid-cols-[15rem_minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center lg:gap-12">
        <div aria-live="polite">
          <h3 className="text-lg font-semibold text-text">{selected.name}</h3>
          <p className="mt-1 font-heading text-5xl leading-tight font-semibold text-text">{selected.total}</p>
          {gain !== null && (
            <p className="mt-1 text-base text-balance text-text-2">
              <span className="font-semibold text-green">+{gain} points</span>
              {selected.prepMonths > 0 && ` in ${selected.prepMonths} month${selected.prepMonths === 1 ? "" : "s"}`}, up
              from {selected.fromScore}
            </p>
          )}
        </div>

        <div>
          <dl className="space-y-4">
            <SectionBar label="Reading &amp; Writing" score={selected.ebrw} color="bg-rw" />
            <SectionBar label="Math" score={selected.math} color="bg-math" />
          </dl>
          <p className="mt-3 text-xs text-text-3">
            Each section is scored from {SECTION_MIN} to {SECTION_MAX}.
          </p>
        </div>

        {/* The students' own words, and they wrote them in Uzbek; the page is
            lang="en". Without this a screen reader pronounces the quote with
            English rules, and a translator skips it as already English. */}
        {selected.story !== "" && (
          <blockquote lang="uz" className="text-base leading-relaxed text-pretty text-text">
            &ldquo;{selected.story}&rdquo;
          </blockquote>
        )}
      </div>
    </div>
  );
}

// One group per section, and a group of a dl may hold ONLY dt and dd: the bar is
// a second dd of the same term (one term, two descriptions is valid HTML). With
// a div beside the pair a screen reader found items without a list.
function SectionBar({ label, score, color }: { label: string; score: number; color: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between">
      <dt className="text-base text-text-2">{label}</dt>
      <dd className="font-heading text-lg font-semibold text-text">{score}</dd>
      <dd aria-hidden="true" className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-lift">
        <span
          className={`block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 ${color}`}
          style={{ width: `${sectionPercent(score)}%` }}
        />
      </dd>
    </div>
  );
}

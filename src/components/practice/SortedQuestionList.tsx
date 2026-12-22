"use client";

import { useMemo, useState } from "react";
import type { QuestionListItem } from "@/lib/practice-session";
import { QuestionListCard } from "@/components/practice/QuestionListCard";

// The "Sort by:" bar the owner asked for on Saved and Mistakes: pick a Type,
// then narrow by Skill within it. Shared by both screens so the two can never
// drift apart - he asked for "the same" bar on Mistakes, and the only
// difference is the pill container he wanted there.
//
// WHY READING AND WRITING ARE DERIVED, NOT STORED. He asked for three types -
// Reading, Writing, Math - but questions.section only holds 'math' | 'rw',
// because the digital SAT really does test Reading and Writing as one scored
// section. The split is real all the same: College Board divides R&W into four
// domains, two of which are reading work and two of which are writing work.
// Verified against the live bank:
//   Reading  Information and Ideas (478), Craft and Structure (412)
//   Writing  Expression of Ideas (343), Standard English Conventions (357)
// Deriving it from domain rather than inventing a column keeps one source of
// truth, and it stays correct if a question is ever re-domained.
const WRITING_DOMAINS = new Set(["Expression of Ideas", "Standard English Conventions"]);

type TypeKey = "all" | "reading" | "writing" | "math";

const TYPE_LABELS: Record<TypeKey, string> = {
  all: "All types",
  reading: "Reading",
  writing: "Writing",
  math: "Math",
};

function typeOf(item: QuestionListItem): Exclude<TypeKey, "all"> {
  if (item.section === "math") return "math";
  return WRITING_DOMAINS.has(item.domain) ? "writing" : "reading";
}

// Anything in R&W that is not a known writing domain counts as reading, so a
// domain this file has never heard of still appears under some type rather
// than vanishing. A filter that silently hides a student's own saved question
// would be worse than a slightly wrong label.
function matchesType(item: QuestionListItem, type: TypeKey): boolean {
  if (type === "all") return true;
  return typeOf(item) === type;
}

// Native select on purpose, styled to match. On a phone - which is most of
// this audience - it opens the OS picker, which is faster than a custom
// popover, is keyboard operable for free, and announces itself correctly to a
// screen reader. The chevron is drawn separately so the control still reads as
// the "unfolds downwards" affordance that was asked for.
//
// text-base (16px) at every width, not text-sm: iOS Safari zooms the whole
// page when a select under 16px takes focus, and leaves Mistakes and Saved
// pushed past the edge of a 375px screen. An iPad is iOS Safari too. The
// select stays 44px tall (min-h-11 holds it there either way), so the bar's
// arithmetic in tests/ui-polish-phone-details.test.ts is unchanged.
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
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-11 w-full appearance-none rounded-[2px] border border-divider bg-canvas py-2 pr-9 pl-3 text-base text-text"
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

type Entry = { item: QuestionListItem };
type DomainGroup = { domain: string; entries: Entry[] };

// Grouped by domain, largest group first - "12 of these are Algebra" is
// something a student can act on; a flat list of 30 is not.
function groupByDomain(entries: Entry[]): DomainGroup[] {
  const byDomain = new Map<string, Entry[]>();
  for (const entry of entries) {
    const list = byDomain.get(entry.item.domain) ?? [];
    list.push(entry);
    byDomain.set(entry.item.domain, list);
  }
  return [...byDomain.entries()]
    .map(([domain, list]) => ({ domain, entries: list }))
    .sort((a, b) => b.entries.length - a.entries.length || a.domain.localeCompare(b.domain));
}

export function SortedQuestionList({
  items,
  hrefBase,
  pill = false,
  showMissedCount = false,
  reviewWording = false,
}: {
  items: QuestionListItem[];
  // Practice link stem, e.g. "/app/practice?source=saved". Each card adds
  // "&q=" and its own question's id.
  hrefBase: string;
  // Mistakes wants the bar in a rounded container (a full pill from sm up, a
  // 24px curve on a phone - see the bar below); Saved keeps the 2px radius
  // every other control on the site uses.
  pill?: boolean;
  // Mistakes shows how many times each question has been missed.
  showMissedCount?: boolean;
  // Mistakes counts "3 to review"; Saved counts "3 questions". Two words, but
  // getting it wrong makes one screen read as if it belongs to the other.
  reviewWording?: boolean;
}) {
  const [type, setType] = useState<TypeKey>("all");
  const [skill, setSkill] = useState<string>("all");

  // A card names its QUESTION, never its position. It used to link by position
  // ("start=3"), counted from the top of this list, while /app/practice counts
  // "start=" from the other end - so every card opened somebody else's
  // question. tests/question-cards-open-themselves.test.ts runs the two
  // together.
  const entries = useMemo<Entry[]>(() => items.map((item) => ({ item })), [items]);

  const typeOptions = useMemo(() => {
    const present = new Set(entries.map((e) => typeOf(e.item)));
    // Only offer a type the student actually has something in - a Reading
    // option that yields an empty list is a dead end, not a filter.
    return [
      { value: "all", label: TYPE_LABELS.all },
      ...(["reading", "writing", "math"] as const)
        .filter((t) => present.has(t))
        .map((t) => ({ value: t, label: TYPE_LABELS[t] })),
    ];
  }, [entries]);

  const skillOptions = useMemo(() => {
    const inType = entries.filter((e) => matchesType(e.item, type));
    const skills = [...new Set(inType.map((e) => e.item.skill))].sort((a, b) => a.localeCompare(b));
    return [{ value: "all", label: "All skills" }, ...skills.map((s) => ({ value: s, label: s }))];
  }, [entries, type]);

  const visible = useMemo(
    () => entries.filter((e) => matchesType(e.item, type) && (skill === "all" || e.item.skill === skill)),
    [entries, type, skill]
  );

  const groups = useMemo(() => groupByDomain(visible), [visible]);
  const filtered = type !== "all" || skill !== "all";

  return (
    <div>
      {/* ROUNDED ON A PHONE, A TRUE PILL FROM sm UP. Below sm the bar is a
          column - label, then two 44px selects - about 150px tall, and
          rounded-full on that is a 75px curve that cut through "Sort by:"
          and the bottom corners of the Skill select. 24px keeps the corners
          plainly round, as the owner asked for this screen, while everything
          inset by p-3 stays inside the curve (anything up to ~40px would).
          From sm up the bar is one 70px row, where rounded-full is a 35px
          curve and sm:px-5 keeps the selects clear of it.
          tests/ui-polish-phone-details.test.ts does this arithmetic. */}
      <div
        className={`flex flex-col gap-2 border border-divider bg-surface p-3 sm:flex-row sm:items-center ${
          pill ? "rounded-[24px] sm:rounded-full sm:px-5" : "rounded-[2px]"
        }`}
      >
        <span className="shrink-0 text-sm text-text-2">Sort by:</span>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
          <SortSelect
            label="Question type"
            value={type}
            options={typeOptions}
            onChange={(v) => {
              setType(v as TypeKey);
              // The chosen skill almost certainly does not exist inside the new
              // type, and leaving it set would show an empty list with no
              // obvious cause.
              setSkill("all");
            }}
          />
          <SortSelect label="Skill" value={skill} options={skillOptions} onChange={setSkill} />
        </div>
      </div>

      {filtered && (
        <p className="mt-2 text-xs text-text-3" aria-live="polite">
          Showing {visible.length} of {items.length}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="mt-6 rounded-[2px] border border-divider bg-surface px-4 py-6 text-center text-sm text-text-2">
          Nothing here with those filters.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.domain}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <h2 className="text-sm font-medium text-text">{group.domain}</h2>
                <span className="text-xs text-text-3">
                  {reviewWording
                    ? `${group.entries.length} to review`
                    : `${group.entries.length} question${group.entries.length === 1 ? "" : "s"}`}
                </span>
              </div>
              <ul className="flex flex-col gap-3">
                {group.entries.map(({ item }) => (
                  <li key={item.id}>
                    <QuestionListCard
                      item={item}
                      href={`${hrefBase}&q=${encodeURIComponent(item.id)}`}
                      showMissedCount={showMissedCount}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

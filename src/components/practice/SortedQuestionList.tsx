"use client";

import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n/client";
import Link from "next/link";
import type { QuestionListItem } from "@/lib/practice-session";
import { FilterSelect } from "@/components/app/FilterControls";
import { QuestionListCard } from "@/components/practice/QuestionListCard";

// The two filters the owner asked for on Saved and Mistakes: pick a type, then
// narrow by skill within it. Shared by both screens so the two can never drift
// apart. The first word on the bar was "Sort by:", but nothing here is sorted.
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

// How many cards there are at first, and how many more each tap adds. A student
// with 184 mistakes had a page of 39,600 pixels, and every formula on it.
const PAGE = 60;

export function SortedQuestionList({
  items,
  hrefBase,
  showMissedCount = false,
  reviewWording = false,
}: {
  items: QuestionListItem[];
  // Practice link stem, e.g. "/app/practice?source=saved". Each card adds
  // "&q=" and its own question's id.
  hrefBase: string;
  // Mistakes shows how many times each question has been missed.
  showMissedCount?: boolean;
  // Mistakes counts "3 to review"; Saved counts "3 questions". Two words, but
  // getting it wrong makes one screen read as if it belongs to the other.
  reviewWording?: boolean;
}) {
  const t = useT();
  const [type, setType] = useState<TypeKey>("all");
  const [skill, setSkill] = useState<string>("all");
  const [limit, setLimit] = useState(PAGE);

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
      { value: "all", label: t(TYPE_LABELS.all) },
      ...(["reading", "writing", "math"] as const)
        .filter((key) => present.has(key))
        .map((key) => ({ value: key, label: t(TYPE_LABELS[key]) })),
    ];
  }, [entries, t]);

  const skillOptions = useMemo(() => {
    const inType = entries.filter((e) => matchesType(e.item, type));
    const skills = [...new Set(inType.map((e) => e.item.skill))].sort((a, b) => a.localeCompare(b));
    // Skill names are College Board's and stay in English.
    return [{ value: "all", label: t("All skills") }, ...skills.map((s) => ({ value: s, label: s }))];
  }, [entries, type, t]);

  const visible = useMemo(
    () => entries.filter((e) => matchesType(e.item, type) && (skill === "all" || e.item.skill === skill)),
    [entries, type, skill]
  );

  const groups = useMemo(() => groupByDomain(visible), [visible]);
  const practiceTheseHref =
    hrefBase +
    "&start=0&only=" +
    visible
      .slice(0, 50)
      .map((e) => encodeURIComponent(e.item.id))
      .join(",");
  const filtered = type !== "all" || skill !== "all";
  const left = visible.length - limit;

  // The first `limit` cards, in the order of the page. Each heading still says
  // how many there are in all, so nothing looks smaller than it is.
  const shown = groups
    .map((group, i) => ({
      ...group,
      total: group.entries.length,
      entries: group.entries.slice(
        0,
        Math.max(0, limit - groups.slice(0, i).reduce((sum, g) => sum + g.entries.length, 0))
      ),
    }))
    .filter((group) => group.entries.length > 0);

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <span className="shrink-0 text-sm text-text-2">{t("Filter by")}</span>
        <div className="flex min-w-0 flex-1 gap-2">
          <FilterSelect
            label={t("Question type")}
            value={type}
            options={typeOptions}
            onChange={(v) => {
              setType(v as TypeKey);
              // The chosen skill almost certainly does not exist inside the new
              // type, and leaving it set would show an empty list with no
              // obvious cause.
              setSkill("all");
              setLimit(PAGE);
            }}
          />
          <FilterSelect
            label={t("Skill")}
            value={skill}
            options={skillOptions}
            onChange={(v) => {
              setSkill(v);
              setLimit(PAGE);
            }}
          />
        </div>
      </div>

      {filtered && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-2" aria-live="polite">
            {t("{shown} of {total} match", { shown: visible.length, total: items.length })}
          </p>
          {/* The set follows the filter (Dec 26 audit, F-057). One sitting is
              50 at most, as on the practice route. */}
          {visible.length > 0 && (
            <Link
              href={practiceTheseHref}
              className="flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-blue-on-wash underline underline-offset-4"
            >
              {visible.length > 50
                ? t("Practice 50 of these {n}", { n: visible.length })
                : t("Practice these {n}", { n: visible.length })}
            </Link>
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="mt-6 rounded-card bg-surface px-4 py-6 text-center text-text-2">
          {t("Nothing here with those filters.")}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-8">
          {shown.map((group) => (
            <section key={group.domain}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <h2 className="font-heading text-lg font-semibold text-text">{group.domain}</h2>
                <span className="text-sm text-text-2">
                  {reviewWording
                    ? t("{n} to review", { n: group.total })
                    : group.total === 1
                      ? t("1 question")
                      : t("{n} questions", { n: group.total })}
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
          {left > 0 && (
            <button
              type="button"
              onClick={() => setLimit(limit + PAGE)}
              className="flex min-h-12 items-center justify-center rounded-control border border-input-border px-5 text-text hover:bg-surface"
            >
              {t("Show {n} more ({left} left)", { n: Math.min(PAGE, left), left })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import Link from "next/link";
import { getSavedQuestions, type QuestionListItem } from "@/lib/practice-session";
import { QuestionListCard } from "@/components/practice/QuestionListCard";
import { SavedIcon } from "@/components/app/icons";

type DomainGroup = { domain: string; entries: { item: QuestionListItem; index: number }[] };

// Grouped by domain rather than one long flat list: a student who has
// bookmarked 30 questions across the whole bank has no way to scan that for
// a pattern, but "12 of these are Algebra" is something they can act on.
// Sorted by group size so the topic they lean on most sits at the top - same
// ordering rule as the Mistakes screen, for the same reason.
//
// `index` is each item's position in the original (unGrouped) list, which is
// the same order /app/practice re-fetches server-side for source=saved. The
// card link below has to point at that index, not a position within the
// group, or "start=" would land on the wrong question.
function groupByDomain(items: QuestionListItem[]): DomainGroup[] {
  const byDomain = new Map<string, DomainGroup["entries"]>();
  items.forEach((item, index) => {
    const entries = byDomain.get(item.domain) ?? [];
    entries.push({ item, index });
    byDomain.set(item.domain, entries);
  });
  return [...byDomain.entries()]
    .map(([domain, entries]) => ({ domain, entries }))
    .sort((a, b) => b.entries.length - a.entries.length || a.domain.localeCompare(b.domain));
}

export default async function SavedPage() {
  const items = await getSavedQuestions();
  const groups = groupByDomain(items);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <Link
        href="/app"
        className="inline-flex min-h-11 items-center text-sm text-text-2 transition-colors hover:text-text"
      >
        ← Back
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl text-text">Saved</h1>
          <p className="mt-1 text-text-2">
            {items.length === 0
              ? "Questions you bookmark while practicing land here."
              : `${items.length} question${items.length === 1 ? "" : "s"} saved, across ${groups.length} topic${groups.length === 1 ? "" : "s"}.`}
          </p>
        </div>
        {items.length > 0 && (
          <Link
            href="/app/practice?source=saved&start=0"
            className="flex min-h-11 shrink-0 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent"
          >
            Practice them all ({items.length})
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <div className="animate-rise mt-10 flex flex-col items-center gap-3 rounded-[2px] border border-divider bg-surface px-6 py-10 text-center">
          <SavedIcon className="text-text-3" />
          <p className="text-text">Nothing saved yet</p>
          <p className="max-w-xs text-sm text-text-2">
            Tap the bookmark icon on any question while practicing to add it here, so you can find it again fast.
          </p>
          <Link
            href="/app/question-bank"
            className="mt-2 flex min-h-11 items-center rounded-[2px] border border-divider px-5 text-sm text-text transition-colors hover:border-blue"
          >
            Browse the question bank
          </Link>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.domain}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <h2 className="text-sm font-medium text-text">{group.domain}</h2>
                <span className="text-xs text-text-3">
                  {group.entries.length} question{group.entries.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="flex flex-col gap-3">
                {group.entries.map(({ item, index }) => (
                  <QuestionListCard key={item.id} item={item} href={`/app/practice?source=saved&start=${index}`} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

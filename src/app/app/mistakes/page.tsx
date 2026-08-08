import Link from "next/link";
import { getMistakeQuestions, type QuestionListItem } from "@/lib/practice-session";
import { QuestionListCard } from "@/components/practice/QuestionListCard";
import { MistakesIcon, TargetIcon } from "@/components/app/icons";

type DomainGroup = { domain: string; entries: { item: QuestionListItem; index: number }[] };

// Grouped by domain instead of one flat "here is everything you got wrong"
// list - that reads as a scoreboard of failure. "3 to review in Algebra, 1 in
// Geometry" reads as a map. Sorted by group size so the topic that needs the
// most attention surfaces first, which is also what drives the callout below.
//
// `index` is each item's position in the original (unGrouped) list, which is
// the same order /app/practice re-fetches server-side for source=mistakes.
// The card link below has to point at that index, not a position within the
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

export default async function MistakesPage() {
  const items = await getMistakeQuestions();
  const groups = groupByDomain(items);
  const topGroup = groups[0];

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
          <h1 className="font-heading text-2xl text-text">Mistakes</h1>
          <p className="mt-1 text-text-2">
            {items.length === 0
              ? "Questions you answer incorrectly land here, grouped by topic."
              : "Grouped by topic, so you know exactly where to focus next."}
          </p>
        </div>
        {items.length > 0 && (
          <Link
            href="/app/practice?source=mistakes&start=0"
            className="flex min-h-11 shrink-0 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent"
          >
            Practice them all ({items.length})
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <div className="animate-rise mt-10 flex flex-col items-center gap-3 rounded-[2px] border border-divider bg-surface px-6 py-10 text-center">
          <MistakesIcon className="text-green" />
          <p className="text-text">Nothing to review right now</p>
          <p className="max-w-xs text-sm text-text-2">
            Every question you get wrong will land here automatically, so you can come back and turn it into a
            strength.
          </p>
          <Link
            href="/app/question-bank"
            className="mt-2 flex min-h-11 items-center rounded-[2px] border border-divider px-5 text-sm text-text transition-colors hover:border-blue"
          >
            Start practicing
          </Link>
        </div>
      ) : (
        <>
          {topGroup && groups.length > 1 && (
            <div className="animate-rise mt-4 flex items-center gap-3 rounded-[2px] border border-orange/40 bg-orange/10 px-4 py-3">
              <TargetIcon className="shrink-0 text-orange" />
              <p className="flex-1 text-sm text-text">
                Your biggest opportunity right now: <span className="font-medium">{topGroup.domain}</span> —{" "}
                {topGroup.entries.length} question{topGroup.entries.length === 1 ? "" : "s"} to review.
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-6">
            {groups.map((group) => (
              <section key={group.domain}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <h2 className="text-sm font-medium text-text">{group.domain}</h2>
                  <span className="text-xs text-text-3">{group.entries.length} to review</span>
                </div>
                <div className="flex flex-col gap-3">
                  {group.entries.map(({ item, index }) => (
                    <QuestionListCard
                      key={item.id}
                      item={item}
                      href={`/app/practice?source=mistakes&start=${index}`}
                      showMissedCount
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

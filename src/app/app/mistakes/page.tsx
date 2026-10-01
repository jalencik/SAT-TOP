import Link from "next/link";
import { getMistakeQuestions, type QuestionListItem } from "@/lib/practice-session";
import { SortedQuestionList } from "@/components/practice/SortedQuestionList";
import { MistakesIcon, TargetIcon } from "@/components/app/icons";
import { BackLink } from "@/components/app/BackLink";

// Only the callout below needs grouping on the server now - the list itself,
// and the Sort by bar above it, live in SortedQuestionList so this screen and
// Saved stay identical. Deliberately computed from the UNFILTERED set: "your
// biggest opportunity" is a fact about everything the student got wrong, and
// it would be misleading if it changed every time they narrowed the filter.
function biggestGroup(items: QuestionListItem[]): { domain: string; count: number; total: number } | null {
  const byDomain = new Map<string, number>();
  for (const item of items) byDomain.set(item.domain, (byDomain.get(item.domain) ?? 0) + 1);
  const sorted = [...byDomain.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (sorted.length === 0) return null;
  return { domain: sorted[0][0], count: sorted[0][1], total: sorted.length };
}

export default async function MistakesPage() {
  const items = await getMistakeQuestions();
  const top = biggestGroup(items);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app" />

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
            Start practising
          </Link>
        </div>
      ) : (
        <>
          {top && top.total > 1 && (
            <div className="animate-rise mt-4 flex items-center gap-3 rounded-[2px] border border-orange/40 bg-orange/10 px-4 py-3">
              <TargetIcon className="shrink-0 text-orange" />
              <p className="flex-1 text-sm text-text">
                Your biggest opportunity right now: <span className="font-medium">{top.domain}</span> — {top.count}{" "}
                question{top.count === 1 ? "" : "s"} to review.
              </p>
            </div>
          )}

          {/* pill: the owner asked for this screen's sort bar to sit in a
              rectangular container with fully rounded corners rather than the
              sharp 2px radius used everywhere else. Fully round from sm up; on
              a phone it is a 24px curve, so the stacked selects stay inside
              it (see the bar's comment in SortedQuestionList). */}
          <div className="mt-6">
            <SortedQuestionList
              items={items}
              hrefBase="/app/practice?source=mistakes"
              pill
              showMissedCount
              reviewWording
            />
          </div>
        </>
      )}
    </div>
  );
}

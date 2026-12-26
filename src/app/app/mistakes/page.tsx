import Link from "next/link";
import { getMistakeQuestions, type QuestionListItem } from "@/lib/practice-session";
import { SortedQuestionList } from "@/components/practice/SortedQuestionList";
import { MistakesIcon, TargetIcon } from "@/components/app/icons";
import { BackLink } from "@/components/app/BackLink";
import { MAIN_BUTTON } from "@/components/practice/QuestionBar";

export const metadata = { title: "Mistakes" };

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
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app" />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-text">Mistakes</h1>
          <p className="mt-1 text-text-2">
            {items.length === 0
              ? "Questions you answer incorrectly land here, grouped by topic."
              : "Grouped by topic, so you know exactly where to focus next."}
          </p>
        </div>
        {items.length > 0 && (
          <Link
            href="/app/practice?source=mistakes&start=0"
            className={`${MAIN_BUTTON} w-full px-6 sm:w-auto`}
          >
            {/* One sitting is 50 (see the practice route). The button says so
                rather than promising every one (Dec 26 audit, F-057). */}
            {items.length > 50 ? `Practice 50 of ${items.length}` : `Practice them all (${items.length})`}
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <MistakesIcon width={28} height={28} className="text-green" />
          <h2 className="font-heading text-lg font-semibold text-text">Nothing to review right now</h2>
          <p className="max-w-xs text-text-2">
            Every question you get wrong lands here by itself, so you can come back and turn it into a strength.
          </p>
          <Link
            href="/app/question-bank"
            className={`${MAIN_BUTTON} mt-2 px-6`}
          >
            Start practicing
          </Link>
        </div>
      ) : (
        <>
          {top && top.total > 1 && (
            <p className="mt-5 flex items-center gap-3 rounded-control bg-surface px-4 py-3 text-text">
              <TargetIcon className="shrink-0 text-orange" />
              <span>
                Your biggest opportunity right now: <span className="font-semibold">{top.domain}</span>, {top.count}{" "}
                question{top.count === 1 ? "" : "s"} to review.
              </span>
            </p>
          )}

          <div className="mt-6">
            <SortedQuestionList
              items={items}
              hrefBase="/app/practice?source=mistakes"
              showMissedCount
              reviewWording
            />
          </div>
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import { getSavedQuestions } from "@/lib/practice-session";
import { SortedQuestionList } from "@/components/practice/SortedQuestionList";
import { SavedIcon } from "@/components/app/icons";
import { BackLink } from "@/components/app/BackLink";

export default async function SavedPage() {
  const items = await getSavedQuestions();
  const topicCount = new Set(items.map((i) => i.domain)).size;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app" />

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl text-text">Saved</h1>
          <p className="mt-1 text-text-2">
            {items.length === 0
              ? "Questions you bookmark while practicing land here."
              : `${items.length} question${items.length === 1 ? "" : "s"} saved, across ${topicCount} topic${topicCount === 1 ? "" : "s"}.`}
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
        // Grouping AND the Sort by bar both live in SortedQuestionList now, so
        // Saved and Mistakes cannot drift apart - the owner asked for the same
        // control on both. Note the practice link keeps its index from the
        // UNFILTERED list; see that component for why that matters.
        <div className="mt-6">
          <SortedQuestionList items={items} hrefBase="/app/practice?source=saved" />
        </div>
      )}
    </div>
  );
}

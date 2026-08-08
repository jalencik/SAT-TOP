import Link from "next/link";
import { getMistakeQuestions } from "@/lib/practice-session";
import { QuestionListCard } from "@/components/practice/QuestionListCard";
import { MistakesIcon } from "@/components/app/icons";

export default async function MistakesPage() {
  const items = await getMistakeQuestions();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <Link
        href="/app"
        className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text"
      >
        ← Back
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl text-text">Mistakes</h1>
          <p className="mt-1 text-text-2">
            Questions you last answered incorrectly. Practice them again to clear them.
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
        <div className="mt-10 flex flex-col items-center gap-2 text-center">
          <MistakesIcon className="text-text-3" />
          <p className="text-text">No mistakes on record.</p>
          <p className="text-sm text-text-2">Questions you get wrong will show up here for review.</p>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          {items.map((item, i) => (
            <QuestionListCard
              key={item.id}
              item={item}
              href={`/app/practice?source=mistakes&start=${i}`}
              showMissedCount
            />
          ))}
        </div>
      )}
    </div>
  );
}

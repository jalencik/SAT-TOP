import Link from "next/link";
import { getPracticeQueue } from "@/lib/vocabulary";
import { ActivateSession } from "@/components/vocabulary/ActivateSession";

export default async function VocabularyActivatePage() {
  const cards = await getPracticeQueue();

  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">Activate</h1>
      <p className="mt-1 text-sm text-text-2">
        Write the definition from memory. You&apos;ll get an honest percentage
        match, then rate how well you knew it.
      </p>

      {cards.length === 0 ? (
        <div className="mt-6 rounded-control border border-divider bg-surface p-6 text-center">
          <p className="text-text">Nothing due for practice right now.</p>
          <p className="mt-1 text-sm text-text-2">
            Add more words in the Vocab bank, or come back later - rated words
            return on their own schedule.
          </p>
          {/* The way out, which this state did not have. Every other empty
              state in the app offers the action it is describing; this one
              named two places and linked to neither, so a student who reached
              it had nothing to press - the tab nav in ./layout.tsx is the only
              other route away, and on a 375px phone it is above the fold but
              easy to read as page furniture rather than as an answer to
              "nothing due". Column-first: two 44px targets side by side do not
              fit a 375px screen with their labels intact. */}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              href="/app/vocabulary/bank"
              className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110"
            >
              Add words in the Vocab bank
            </Link>
            <Link
              href="/app/vocabulary/my-words"
              className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text hover:border-blue"
            >
              See my library
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <ActivateSession initialCards={cards} />
        </div>
      )}
    </div>
  );
}

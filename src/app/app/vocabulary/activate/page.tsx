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
        </div>
      ) : (
        <div className="mt-4">
          <ActivateSession initialCards={cards} />
        </div>
      )}
    </div>
  );
}

import Link from "next/link";
import { listWords } from "@/lib/vocabulary";
import { FlashcardSession } from "@/components/vocabulary/FlashcardSession";

export default async function VocabularyFlashcardsPage() {
  const words = await listWords();
  // A word collected mid-question with no definition yet makes a useless
  // flashcard - send the student to fill it in rather than showing a blank.
  const flashcardable = words.filter((w) => w.definition.trim() !== "");

  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">Flashcards</h1>
      <p className="mt-1 text-sm text-text-2">
        Flip through your saved words to review them. Grading and spaced repetition
        happen in Activate.
      </p>

      {flashcardable.length === 0 ? (
        <div className="mt-6 rounded-control border border-divider bg-surface p-6 text-center">
          <p className="text-text">
            {words.length === 0
              ? "No words saved yet."
              : "Your saved words still need definitions."}
          </p>
          <p className="mt-1 text-sm text-text-2">
            {words.length === 0
              ? "Look one up in the Vocab bank to get started."
              : "Add one in My library, or look the word up in the Vocab bank."}
          </p>
          <Link
            href={words.length === 0 ? "/app/vocabulary/bank" : "/app/vocabulary/my-words"}
            className="mt-3 inline-flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent"
          >
            {words.length === 0 ? "Go to Vocab bank" : "Go to My library"}
          </Link>
        </div>
      ) : (
        <div className="mt-4">
          <FlashcardSession words={flashcardable} />
        </div>
      )}
    </div>
  );
}

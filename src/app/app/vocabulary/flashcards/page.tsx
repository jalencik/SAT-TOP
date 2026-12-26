import Link from "next/link";
import { listWords } from "@/lib/vocabulary";
import { FlashcardSession } from "@/components/vocabulary/FlashcardSession";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Flashcards") };
}

export default async function VocabularyFlashcardsPage() {
  const [words, t] = await Promise.all([listWords(), getT()]);
  // A word collected mid-question with no definition yet makes a useless
  // flashcard - send the student to fill it in rather than showing a blank.
  const flashcardable = words.filter((w) => w.definition.trim() !== "");

  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">{t("Flashcards")}</h1>
      <p className="mt-1 text-text-2">
        {t("Flip through your saved words to review them. Grading and spaced repetition happen in Activate.")}
      </p>

      {flashcardable.length === 0 ? (
        <div className="mt-6 rounded-card bg-surface p-6 text-center">
          <p className="font-heading text-lg font-semibold text-text">
            {words.length === 0
              ? t("No words saved yet.")
              : t("Your saved words still need definitions.")}
          </p>
          <p className="mt-2 text-text-2">
            {words.length === 0
              ? t("Look one up in the Word bank to get started.")
              : t("Add one in My library, or look the word up in the Word bank.")}
          </p>
          <Link
            href={words.length === 0 ? "/app/vocabulary/bank" : "/app/vocabulary/my-words"}
            className="mt-4 inline-flex min-h-11 items-center rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110"
          >
            {words.length === 0 ? t("Go to Word bank") : t("Go to My library")}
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

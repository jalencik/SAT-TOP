import Link from "next/link";
import { getPracticeQueue } from "@/lib/vocabulary";
import PracticeSession from "./PracticeSession";

export default async function VocabularyPracticePage() {
  const cards = await getPracticeQueue();

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <Link href="/vocabulary" className="text-sm text-text-2">
        ← Vocabulary
      </Link>
      <h1 className="font-heading mt-3 text-2xl text-text">Practice</h1>

      {cards.length === 0 ? (
        <div className="mt-6 rounded-control border border-divider bg-surface p-6 text-center">
          <p className="text-text">Nothing due for practice right now.</p>
          <p className="mt-1 text-sm text-text-2">
            Add more words in the Library, or come back later - rated words
            return on their own schedule.
          </p>
        </div>
      ) : (
        <div className="mt-4">
          <PracticeSession initialCards={cards} />
        </div>
      )}
    </main>
  );
}

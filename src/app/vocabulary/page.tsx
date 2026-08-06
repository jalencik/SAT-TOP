import Link from "next/link";
import { addWord, countWords, listWords } from "@/lib/vocabulary";
import { WordCard } from "@/components/vocabulary/WordCard";

export default async function VocabularyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const [words, totalCount] = await Promise.all([listWords(q), countWords()]);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">Vocabulary</h1>

      <section className="mt-6 rounded-control border border-divider bg-surface p-4">
        <h2 className="font-heading text-lg text-text">Activate</h2>
        <p className="mt-1 text-sm text-text-2">
          Add a word you ran into while practising.
        </p>

        {/* Every field carries a real <label>, not just a placeholder. A
            placeholder disappears the moment you type, so a student writing in
            their second language loses the only clue about what the box was
            for - worst on the definition field, where they are mid-sentence. */}
        <form action={addWord} className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="vocab-word" className="text-sm text-text-2">
              Word
            </label>
            <input
              id="vocab-word"
              name="word"
              required
              className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="vocab-definition" className="text-sm text-text-2">
              Definition
            </label>
            <input
              id="vocab-definition"
              name="definition"
              required
              className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="vocab-example" className="text-sm text-text-2">
              Example sentence <span className="text-text-3">(optional)</span>
            </label>
            <input
              id="vocab-example"
              name="example"
              className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
            />
          </div>
          <button
            type="submit"
            className="min-h-11 rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent"
          >
            Add word
          </button>
        </form>
      </section>

      <section className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-lg text-text">Library</h2>
          <Link
            href="/vocabulary/practice"
            className="flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent"
          >
            Start Practice
          </Link>
        </div>
        <p className="mt-1 text-sm text-text-2">
          {totalCount} word{totalCount === 1 ? "" : "s"} saved
        </p>

        <form className="mt-3 flex flex-col gap-1">
          <label htmlFor="vocab-search" className="text-sm text-text-2">
            Search your words
          </label>
          <input
            id="vocab-search"
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Type part of a word"
            className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
        </form>

        <ul className="mt-3 flex flex-col gap-2">
          {words.map((word) => (
            <WordCard key={word.id} word={word} />
          ))}
          {words.length === 0 && (
            <li className="rounded-control border border-divider bg-surface p-4 text-sm text-text-2">
              {q ? (
                `No saved words match "${q}".`
              ) : (
                <>
                  No words saved yet. Add one above, or tap the vocabulary button while
                  practising a Reading &amp; Writing question to collect a word you didn&apos;t
                  know.
                </>
              )}
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}

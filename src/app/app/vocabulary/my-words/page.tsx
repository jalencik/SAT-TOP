import Link from "next/link";
import { addWord, countWords, listWords } from "@/lib/vocabulary";
import { WordCard } from "@/components/vocabulary/WordCard";

export default async function VocabularyMyWordsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const [words, totalCount] = await Promise.all([listWords(q), countWords()]);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">My Words</h1>
      <p className="mt-1 text-sm text-text-2">
        {totalCount} word{totalCount === 1 ? "" : "s"} saved
      </p>

      <form className="mt-4 flex flex-col gap-1">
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

      <ul className="mt-4 flex flex-col gap-2">
        {words.map((word) => (
          <WordCard key={word.id} word={word} />
        ))}
        {words.length === 0 && (
          <li className="rounded-control border border-divider bg-surface p-4 text-sm text-text-2">
            {q ? (
              `No saved words match "${q}".`
            ) : (
              <>
                No words saved yet. Look one up in the{" "}
                <Link href="/app/vocabulary/bank" className="text-blue underline">
                  Bank
                </Link>
                , or tap the vocabulary button while practising a Reading &amp;
                Writing question to collect a word you didn&apos;t know.
              </>
            )}
          </li>
        )}
      </ul>

      {/* native details/summary - focusable and togglable with Enter/Space
          without another client component just to hold open/closed state */}
      <details className="mt-6 rounded-control border border-divider bg-surface">
        <summary className="min-h-11 cursor-pointer list-none px-4 py-3 text-sm font-medium text-text">
          Add a word manually
        </summary>
        <form action={addWord} className="flex flex-col gap-3 px-4 pb-4">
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
      </details>
    </main>
  );
}

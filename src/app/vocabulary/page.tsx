import Link from "next/link";
import { addWord, countWords, listWords } from "@/lib/vocabulary";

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

        {/* TODO(phase2): also expose this from the question screen once it
            merges - this form is the standalone stand-in until then. */}
        <form action={addWord} className="mt-3 flex flex-col gap-3">
          <input
            name="word"
            required
            placeholder="Word"
            className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
          <input
            name="definition"
            required
            placeholder="Definition"
            className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
          <input
            name="example"
            placeholder="Example sentence (optional)"
            className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
          <button
            type="submit"
            className="min-h-11 rounded-control bg-blue-button px-4 text-sm font-medium text-text"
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
            className="flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-text"
          >
            Start Practice
          </Link>
        </div>
        <p className="mt-1 text-sm text-text-2">
          {totalCount} word{totalCount === 1 ? "" : "s"} saved
        </p>

        <form className="mt-3">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search your words"
            className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
        </form>

        <ul className="mt-3 flex flex-col gap-2">
          {words.map((word) => (
            <li
              key={word.id}
              className="rounded-control border border-divider bg-surface p-3"
            >
              <p className="font-heading text-text">{word.word}</p>
              <p className="mt-1 text-sm text-text-2">{word.definition}</p>
            </li>
          ))}
          {words.length === 0 && (
            <li className="rounded-control border border-divider bg-surface p-3 text-sm text-text-2">
              {q ? `No saved words match "${q}".` : "No words saved yet."}
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}

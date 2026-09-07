import Link from "next/link";
import { addWord, countWords, listWords, type DifficultyFilter } from "@/lib/vocabulary";
import { WordCard } from "@/components/vocabulary/WordCard";
import { AddWordButton } from "@/components/vocabulary/AddWordButton";

const DIFFICULTY_OPTIONS: { value: DifficultyFilter; label: string; className: string }[] = [
  { value: "easy", label: "Easy", className: "has-[:checked]:border-green has-[:checked]:bg-green/15 has-[:checked]:text-green" },
  { value: "medium", label: "Medium", className: "has-[:checked]:border-orange has-[:checked]:bg-orange/15 has-[:checked]:text-orange" },
  { value: "hard", label: "Hard", className: "has-[:checked]:border-red has-[:checked]:bg-red/15 has-[:checked]:text-red" },
  // text-blue-on-wash for the same reason as the Math chip: blue on blue/15 is
  // the one accent pairing in this palette that misses AA. Its three siblings
  // above are all 5.2-8.1:1 on their own washes and need nothing.
  { value: "unrated", label: "Unrated", className: "has-[:checked]:border-blue has-[:checked]:bg-blue/15 has-[:checked]:text-blue-on-wash" },
];

export default async function VocabularyMyWordsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; difficulty?: string | string[] }>;
}) {
  const { q: rawQ, difficulty } = await searchParams;
  // A repeated query key (e.g. a duplicated share-link param) parses to a
  // string[] here despite the narrower type above - listWords() calls
  // .trim() on this, which throws on an array. Same hazard the difficulty
  // guard right below already handles; q just needs the single-value half
  // of that same normalisation.
  const q = Array.isArray(rawQ) ? rawQ[0] : rawQ;
  // A single checked box arrives as a string, several as an array - normalise
  // to the array listWords() already knows how to filter by (its own rating,
  // set in Flashcards/Activate - there is no editorial difficulty here).
  const selected = (Array.isArray(difficulty) ? difficulty : difficulty ? [difficulty] : []).filter(
    (d): d is DifficultyFilter => DIFFICULTY_OPTIONS.some((opt) => opt.value === d)
  );
  const [words, totalCount] = await Promise.all([
    listWords(q, selected.length > 0 ? selected : undefined),
    countWords(),
  ]);

  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">My library</h1>
      <p className="mt-1 text-sm text-text-2">
        {totalCount} word{totalCount === 1 ? "" : "s"} saved
      </p>

      {/* The only visible way to add a word on this page. Before this, the
          add form was the collapsed <details> at the BOTTOM, below the whole
          word list - which on a phone with thirty words is thousands of
          pixels down, so from a student's side there was no add button here
          at all. This one uses the dictionary-backed path, so the word
          arrives with a definition and is immediately practisable in
          Flashcards and Activate. */}
      <div className="mt-4">
        <AddWordButton />
      </div>

      <form className="mt-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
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
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-sm text-text-2">Filter by difficulty</span>
          <div className="flex flex-wrap gap-2">
            {/* has-[:focus-visible] is the whole point of this line, not a
                flourish. The real control here is the checkbox below, and it
                is sr-only - clipped to a 1x1 box - so when a keyboard student
                Tabs onto it the app-wide :focus-visible outline in globals.css
                is drawn around a pixel nobody can see. These four filters were
                the only controls in the product with NO visible focus state at
                all: a student could Tab into the difficulty row and have no
                way of knowing which of the four they were about to toggle.
                The parent label wears the ring on the input's behalf, in the
                same 2px blue at the same 2px offset as every other control, so
                the box that lights up is the box that reacts to Space. */}
            {DIFFICULTY_OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={`flex min-h-11 cursor-pointer items-center justify-center rounded-[2px] border border-divider px-3 text-sm text-text-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue ${opt.className}`}
              >
                <input
                  type="checkbox"
                  name="difficulty"
                  value={opt.value}
                  defaultChecked={selected.includes(opt.value)}
                  className="sr-only"
                />
                {opt.label}
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="min-h-11 self-start rounded-[2px] border border-divider px-4 text-sm text-text hover:border-blue"
        >
          Apply filters
        </button>
      </form>

      <ul className="mt-4 flex flex-col gap-2">
        {words.map((word) => (
          <WordCard key={word.id} word={word} />
        ))}
        {words.length === 0 && (
          <li className="rounded-control border border-divider bg-surface p-4 text-sm text-text-2">
            {/* A FILTER FINDING NOTHING IS NOT AN EMPTY LIBRARY.
                This branched on the search box alone, so ticking a difficulty
                chip and matching nothing printed "No words saved yet" directly
                underneath a heading that said "25 words saved" - the screen
                contradicting itself, and telling the student to go and look a
                word up when the fix was to untick the chip.

                It is not an edge case: listWords treats an ungraded word as
                "unrated", and a word has no rating until it is graded in
                Flashcards or Activate. So on a student's FIRST visit after
                saving words, three of the four chips match nothing at all. */}
            {q || selected.length > 0 ? (
              q
                ? `No saved words match "${q}".`
                : "No saved words have that difficulty yet. A word gets one the first time you grade it in Flashcards."
            ) : (
              <>
                No words saved yet. Look one up in the{" "}
                <Link href="/app/vocabulary/bank" className="text-blue underline">
                  Word bank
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
          Add one with my own definition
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
    </div>
  );
}

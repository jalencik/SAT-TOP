import Link from "next/link";
import { countWords, listWords } from "@/lib/vocabulary";
import { WordCard } from "@/components/vocabulary/WordCard";
import { AddWordButton } from "@/components/vocabulary/AddWordButton";
import { LibrarySearchForm, OwnDefinitionForm } from "@/components/vocabulary/BankSearch";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("My library") };
}

// NO EASY / MEDIUM / HARD FILTER (the owner, Jan 2 2027). It filtered by the
// grade a student gave themselves in Activate, and Activate asks for no grade
// any more, so it would only ever have matched old words.

export default async function VocabularyMyWordsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q: rawQ } = await searchParams;
  // A repeated query key (e.g. a duplicated share-link param) parses to a
  // string[] here despite the narrower type above - listWords() calls
  // .trim() on this, which throws on an array. Same hazard the difficulty
  // guard right below already handles; q just needs the single-value half
  // of that same normalisation.
  const q = Array.isArray(rawQ) ? rawQ[0] : rawQ;
  const [words, totalCount, t] = await Promise.all([
    listWords(q),
    countWords(),
    getT(),
  ]);

  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">{t("My library")}</h1>
      <p className="mt-1 text-text-2">
        {totalCount === 1
          ? t("{n} word saved", { n: totalCount })
          : t("{n} words saved", { n: totalCount })}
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

      {/* A client navigation with a "Searching…" button, not the document
          reload a bare GET <form> was - see LibrarySearchForm for why. The
          fields below are unchanged and still post the same q.

          KEYED BY THE URL'S FILTERS. A soft navigation keeps this page
          mounted when only the query changes (Next keys a page without its
          search params), and these inputs are uncontrolled, so Back to an
          earlier search - or the My library tab, which clears it - would
          leave the box showing the old search over a list that
          no longer matches. A new key makes them re-read the URL. */}
      <LibrarySearchForm
        key={q ?? ""}
        action="/app/vocabulary/my-words"
        className="mt-4 flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="vocab-search" className="text-sm text-text-2">
            {t("Search your words")}
          </label>
          <input
            id="vocab-search"
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder={t("Type part of a word")}
            className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
        </div>
      </LibrarySearchForm>

      <ul className="mt-4 flex flex-col gap-2">
        {words.map((word) => (
          <WordCard key={word.id} word={word} />
        ))}
        {words.length === 0 && (
          <li className="rounded-card bg-surface p-4 text-text-2">
            {/* A search finding nothing is not an empty library. */}
            {q ? (
              t('No saved words match "{q}".', { q })
            ) : (
              <>
                {t("No words saved yet. Look one up in the")}{" "}
                <Link href="/app/vocabulary/bank" className="text-blue underline">
                  {t("Word bank")}
                </Link>
                {t(
                  ", or tap the vocabulary button while practicing a Reading & Writing question to collect a word you didn't know."
                )}
              </>
            )}
          </li>
        )}
      </ul>

      {/* native details/summary - focusable and togglable with Enter/Space
          without another client component just to hold open/closed state.
          The form inside IS a client component now: it has to say "Adding…",
          refuse a second tap and say when the word was already saved, and a
          server-action form here could do none of the three. */}
      <details className="mt-6 rounded-card bg-surface">
        <summary className="min-h-11 cursor-pointer list-none px-4 py-3 font-medium text-text">
          {t("Add one with my own definition")}
        </summary>
        <OwnDefinitionForm />
      </details>
    </div>
  );
}

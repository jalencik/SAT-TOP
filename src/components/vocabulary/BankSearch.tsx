"use client";

import { Suspense, use, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addWordFromBank, searchDictionary, type BankResult } from "@/lib/vocabulary";
import type { DailyWord } from "@/lib/daily-words";
import { takeLibraryChangedElsewhere } from "@/lib/vocab-library-mark";
import { CheckIcon, ChevronRightIcon } from "@/components/app/icons";
import { SpeakButton } from "./SpeakButton";
import { useT } from "@/lib/i18n/client";

// NOT THE THROWN MESSAGE, FOR THE REASON WordCard.tsx WRITES OUT BESIDE ITS
// OWN SAVE. addWordFromBank is a Server Action, and Next strips the message
// off anything thrown out of one in a production build. What reaches the
// browser is React's masked "an error occurred in the Server Components
// render" paragraph, or "Failed to fetch" on the dropped mobile connection
// that is the ordinary case for this audience.
//
// The function this replaces returned that message to the screen whenever it
// did not match /unexpected response/i - and the masked paragraph does not
// match it, so the filter caught nothing and framework text was printed to a
// student under the card.
//
// The one message addWordFromBank throws on purpose ("A word and definition
// are required.") cannot arrive here: every caller below refuses to submit
// without both fields, so there is nothing left worth showing.
const SAVE_FAILED = "Could not save that word. Check your connection and try again.";

export function BankSearch({ daily }: { daily: Promise<DailyWord[]> }) {
  const t = useT();
  const [input, setInput] = useState("");
  const [result, setResult] = useState<BankResult | null>(null);
  const [savedDefinitions, setSavedDefinitions] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  // Retry has to re-run the search that failed, not whatever is in the box
  // now: the input stays editable while the error card is up, so reading it
  // back would silently look up a different word than the one that broke.
  const [lastQuery, setLastQuery] = useState("");
  // Two different failures land on the same error card and they need
  // different words. The server answering with status "error" means the
  // request reached us fine and the lookup did not happen; a thrown action
  // means the request never completed at all, which really can be their
  // connection. Telling every student to check their connection was wrong
  // for the common case and sent them chasing a fault that was not theirs.
  //
  // WHAT THE FIRST BRANCH MAY NOT SAY IS *WHY*. It used to blame the
  // dictionary service. searchDictionary now also returns status "error" when
  // it refuses a rate limit of its own (kind dictionary_lookup, 40 a minute -
  // see src/lib/vocabulary.ts), and the two arrive here as the identical bare
  // { status: "error" }: nothing in BankResult carries the difference. So the
  // card says what is true of both - the lookup did not happen, it was not
  // your connection, wait a moment - which is also the one action that fixes
  // either. If BankResult ever grows a reason, tests/error-messages-are-human
  // fails on purpose and the wording can be split in two.
  const [reachedServer, setReachedServer] = useState(true);
  const [isSearching, startSearch] = useTransition();
  const [isSaving, startSave] = useTransition();
  // Which definition's button was pressed, so THAT button says "Adding…"
  // while the rest only stand aside. All of them used to just dim, which on a
  // slow phone looks like the page has frozen, not like a save under way.
  const [savingDefinition, setSavingDefinition] = useState<string | null>(null);
  const router = useRouter();

  // Both navigations enter the vocabulary section here, so this is where a
  // word collected on the practice screen gets the tabs refreshed - once, and
  // only if one was. AddVocabWordModal.tsx explains why it is a mark and not
  // a revalidation; the mark comes from its own small module so that this
  // page does not download the modal to read it.
  useEffect(() => {
    if (takeLibraryChangedElsewhere()) router.refresh();
  }, [router]);

  function runSearch(word: string) {
    const trimmed = word.trim();
    if (!trimmed) return;
    setMessage(null);
    setSavedDefinitions(new Set());
    setShowManual(false);
    setLastQuery(trimmed);
    setReachedServer(true);
    startSearch(async () => {
      try {
        const outcome = await searchDictionary(trimmed);
        setResult(outcome);
      } catch {
        // A dropped connection or a stale session (e.g. the tab was
        // backgrounded on a phone long enough for it to lapse) throws
        // here instead of returning a result - fall into the same
        // "unavailable" UI a real dictionary outage uses, never a crash.
        setReachedServer(false);
        setResult({ status: "error" });
      }
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch(input);
  }

  // "ADDED" THE MOMENT IT IS PRESSED (Jan 2 2027). The button used to say
  // "Adding..." for the whole round trip. It now says Added at once and the
  // save carries on behind it; a failed save takes the mark back and says so.
  function handleAdd(word: string, definition: string, example: string | null) {
    setSavingDefinition(definition);
    setSavedDefinitions((prev) => new Set(prev).add(definition));
    setMessage(t('Added "{word}" to My library.', { word }));
    startSave(async () => {
      try {
        const { outcome } = await addWordFromBank({ word, definition, example });
        if (outcome === "duplicate") setMessage(t('"{word}" is already in My library.', { word }));
      } catch {
        setSavedDefinitions((prev) => {
          const next = new Set(prev);
          next.delete(definition);
          return next;
        });
        setMessage(t(SAVE_FAILED));
      }
    });
  }

  return (
    <section className="mt-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-1">
        <label htmlFor="bank-search" className="text-sm text-text-2">
          {t("Word to look up")}
        </label>
        <div className="flex gap-2">
          <input
            id="bank-search"
            name="word"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t("e.g. ubiquitous")}
            className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSearching}
            className="min-h-11 flex-none rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-40"
          >
            {isSearching ? t("Searching…") : t("Search")}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-4">
        {isSearching && <p className="text-text-2">{t("Looking up “{word}”…", { word: lastQuery })}</p>}

        {!isSearching && result?.status === "error" && (
          <div className="rounded-card bg-surface p-4">
            <p className="text-text">
              {reachedServer
                ? t("Could not look that word up just now. Nothing is wrong with your connection - wait a moment and try again.")
                : t("Could not reach the server. Try again in a moment.")}
            </p>
            <ManualFallback
              defaultWord={input}
              onAdd={handleAdd}
              open={showManual}
              onOpen={() => setShowManual(true)}
              pending={isSaving}
              // Whichever of the two it was, waiting a few seconds and running
              // the same search again is the fix far more often than typing
              // the whole definition by hand - an outage is usually short, and
              // a rate-limit window is a minute at most. Only this card offers
              // it: re-running a search that came back "no entry" would just
              // not find it again.
              retryAction={
                <button
                  type="button"
                  onClick={() => runSearch(lastQuery)}
                  className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-text hover:bg-lift"
                >
                  {t("Try again")}
                </button>
              }
            />
          </div>
        )}

        {!isSearching && result?.status === "not-found" && (
          <div className="rounded-card bg-surface p-4">
            <p className="text-text">{t("No dictionary entry for “{word}”.", { word: lastQuery })}</p>
            {result.suggestions.length > 0 && (
              <div className="mt-3">
                <p className="text-text-2">{t("Did you mean:")}</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {result.suggestions.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => {
                          setInput(s);
                          runSearch(s);
                        }}
                        className="min-h-11 rounded-control border border-input-border px-4 text-text hover:bg-lift"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ManualFallback
              defaultWord={input}
              onAdd={handleAdd}
              open={showManual}
              onOpen={() => setShowManual(true)}
              pending={isSaving}
            />
          </div>
        )}

        {!isSearching && result?.status === "found" && (
          <div className="rounded-card bg-surface p-4 sm:p-5">
            <div className="flex min-h-11 items-center gap-2">
              <h2 className="min-w-0 font-heading text-xl font-semibold break-words text-text">{result.entry.word}</h2>
              {result.entry.phonetic && <span className="text-text-2">{result.entry.phonetic}</span>}
              <SpeakButton label={t("Pronounce {word}", { word: result.entry.word })} text={result.entry.word} />
            </div>
            {result.alreadySaved && <Saved>{t("Already in My library")}</Saved>}

            <ul className="mt-3 flex flex-col gap-4">
              {result.entry.definitions.slice(0, 5).map((def, i) => {
                const key = def.definition;
                const isSaved = result.alreadySaved || savedDefinitions.has(key);
                const isAddingThis = isSaving && savingDefinition === key;
                return (
                  <li key={i} className="border-t border-divider pt-4 first:border-t-0 first:pt-0">
                    {def.partOfSpeech && <p className="text-text-3">{def.partOfSpeech}</p>}
                    <p className="text-text">{def.definition}</p>
                    {def.example && <p className="mt-1 text-text-2 italic">&ldquo;{def.example}&rdquo;</p>}
                    {/* The first meaning is the usual one, so its button is the
                        filled one. */}
                    <button
                      type="button"
                      disabled={isSaved || isSaving}
                      aria-busy={isAddingThis}
                      onClick={() => handleAdd(result.entry.word, def.definition, def.example)}
                      className={`mt-3 min-h-11 rounded-control px-4 font-medium ${
                        i === 0
                          ? "bg-blue-button text-on-accent hover:brightness-110"
                          : "border border-input-border text-text hover:bg-lift"
                      } ${isAddingThis ? "disabled:cursor-wait disabled:opacity-60" : "disabled:opacity-40"}`}
                    >
                      {isSaved ? t("Added") : isAddingThis ? t("Adding…") : t("Add to My library")}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {message && <p className="mt-3 text-text-2">{message}</p>}
      </div>

      <Suspense fallback={<TodaysFrame />}>
        <TodaysWords
          words={daily}
          disabled={isSearching}
          onPick={(word) => {
            setInput(word);
            runSearch(word);
          }}
        />
      </Suspense>
    </section>
  );
}

function Saved({ children }: { children: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-sm text-green">
      <CheckIcon className="h-4 w-4" />
      {children}
    </span>
  );
}

// THE FIRST TAB USED TO BE AN EMPTY SEARCH BOX, which asks a student to already
// have a word. Five a day from the bank's own vocabulary questions give a reason
// to open it. Each one runs the search above, so there is one place that shows a
// meaning and one button that saves it.
function TodaysWords({
  words,
  disabled,
  onPick,
}: {
  words: Promise<DailyWord[]>;
  disabled: boolean;
  onPick: (word: string) => void;
}) {
  const t = useT();
  const list = use(words);
  if (list.length === 0) return null;

  return (
    <TodaysFrame>
      {list.map(({ word, saved }) => (
        <li key={word} className="border-t border-divider first:border-t-0">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(word)}
            className="flex min-h-13 w-full items-center justify-between gap-3 px-4 text-left text-text hover:bg-lift"
          >
            <span className="min-w-0 truncate text-lg">{word}</span>
            {saved ? <Saved>{t("In My library")}</Saved> : <ChevronRightIcon className="h-5 w-5 shrink-0 text-text-3" />}
          </button>
        </li>
      ))}
    </TodaysFrame>
  );
}

// While the words are on their way the box already has the height of five rows.
function TodaysFrame({ children }: { children?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="mt-8">
      <h2 className="font-heading text-lg font-semibold text-text">{t("Today's words")}</h2>
      <p className="mt-1 text-text-2">{t("Five words that SAT questions use. Tap one to see what it means.")}</p>
      <ul className="mt-3 min-h-[16.5rem] overflow-hidden rounded-card bg-surface">{children}</ul>
    </div>
  );
}

// Covers three cases with one form: the dictionary is down, the word genuinely
// isn't a headword (proper noun, SAT-specific coinage), or the student just
// wants to write the definition themselves.
function ManualFallback({
  defaultWord,
  onAdd,
  open,
  onOpen,
  pending,
  retryAction,
}: {
  defaultWord: string;
  onAdd: (word: string, definition: string, example: string | null) => void;
  open: boolean;
  // Optional because My library's OwnDefinitionForm holds this form open for
  // good, so it has nothing to open.
  onOpen?: () => void;
  pending: boolean;
  // A node rather than a flag, so the caller that has no sensible retry
  // (the "no entry for that word" card) simply passes nothing.
  retryAction?: React.ReactNode;
}) {
  const t = useT();
  const [word, setWord] = useState(defaultWord);
  const [definition, setDefinition] = useState("");
  const [example, setExample] = useState("");

  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap gap-2">
        {retryAction}
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-text hover:bg-lift"
        >
          {t("Add it yourself instead")}
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!word.trim() || !definition.trim()) return;
        onAdd(word.trim(), definition.trim(), example.trim() || null);
      }}
      className="mt-3 flex flex-col gap-2 border-t border-divider pt-3"
    >
      <label htmlFor="manual-word" className="text-sm text-text-2">
        {t("Word")}
      </label>
      <input
        id="manual-word"
        value={word}
        onChange={(e) => setWord(e.target.value)}
        required
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
      />
      <label htmlFor="manual-definition" className="text-sm text-text-2">
        {t("Definition")}
      </label>
      <input
        id="manual-definition"
        value={definition}
        onChange={(e) => setDefinition(e.target.value)}
        required
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
      />
      <label htmlFor="manual-example" className="text-sm text-text-2">
        {t("Example sentence")} <span className="text-text-3">{t("(optional)")}</span>
      </label>
      <input
        id="manual-example"
        value={example}
        onChange={(e) => setExample(e.target.value)}
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
      />
      {/* Disabled while saving is what refuses a second tap; the label is
          what tells the student the first one was heard. */}
      <button
        type="submit"
        disabled={pending || !word.trim() || !definition.trim()}
        aria-busy={pending}
        className="mt-1 min-h-11 rounded-control bg-blue-button px-4 font-medium text-on-accent hover:brightness-110 disabled:opacity-40"
      >
        {pending ? t("Adding…") : t("Add to My library")}
      </button>
    </form>
  );
}

// ------------------------------------------------------------ My library
//
// The two client forms on My library live here, beside the Word bank's own
// search and its add-it-yourself form, because they are the same two jobs one
// tab over - and because my-words/page.tsx is a server component, which can
// render a pending state but cannot hold one.

// MY LIBRARY'S SEARCH AND FILTERS, AS A NAVIGATION RATHER THAN A RELOAD.
//
// It was a plain <form> with no action, so every "Apply filters" and every
// Enter in the search box was a full document GET: the sidebar, the bottom bar
// and Clerk all blanked and booted again on a cheap phone, for a filter over
// the student's own list. This builds the URL the browser would have built -
// every field in form order, q and each ticked difficulty, exactly as before -
// and hands it to the router, so only the list is read again and the app
// around it stays on screen.
//
// The navigation runs inside a transition, and that is what makes the wait
// visible: isPending holds until the new list has rendered, so the button
// says "Searching…" instead of sitting there. (next/form would also do the
// soft navigation, but it gives a server-rendered page no pending state at
// all - and the old list just sat unchanged until the new one replaced it.)
//
// The fields stay in the page as children, untouched, and the native action
// stays on the element, so with no JavaScript it still works exactly as it
// always did.
export function LibrarySearchForm({
  action,
  className,
  children,
}: {
  action: string;
  className: string;
  children: React.ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const [isSearching, startSearch] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(e.currentTarget)) {
      if (typeof value === "string") params.append(name, value);
    }
    startSearch(() => router.push(`${action}?${params.toString()}`));
  }

  return (
    <form action={action} onSubmit={handleSubmit} aria-busy={isSearching} className={className}>
      {children}
      <button
        type="submit"
        disabled={isSearching}
        className="min-h-11 self-start rounded-control border border-input-border px-4 text-text hover:bg-lift disabled:cursor-wait disabled:opacity-60"
      >
        {isSearching ? t("Searching…") : t("Apply filters")}
      </button>
    </form>
  );
}

// MY LIBRARY'S "ADD ONE WITH MY OWN DEFINITION". The same three fields as the
// Word bank's add-it-yourself form, so it IS that form, held open.
//
// It used to be a server-action <form action={addWord}> with a plain submit
// button, and on a phone that had three faults: nothing on screen changed
// until the page had re-rendered, a second tap sent the word again, and
// addWord threw away insertWord's "duplicate" - so a word the student already
// had emptied the form and printed nothing at all. Now the button reads
// "Adding…" and takes no second press, and the outcome is said in the same
// sentences the Word bank uses. addWordFromBank refreshes the list itself
// (its page is this tab), so the new word appears below with no extra request.
export function OwnDefinitionForm() {
  const t = useT();
  const [isSaving, startSave] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  // Bumped after a successful add so the fields remount empty, ready for the
  // next word. A duplicate keeps what was typed: the student may only need to
  // fix the spelling.
  const [formKey, setFormKey] = useState(0);

  function handleAdd(word: string, definition: string, example: string | null) {
    setMessage(null);
    startSave(async () => {
      try {
        const { outcome } = await addWordFromBank({ word, definition, example });
        if (outcome === "duplicate") {
          setMessage(t('"{word}" is already in My library.', { word }));
        } else {
          setMessage(t('Added "{word}" to My library.', { word }));
          setFormKey((k) => k + 1);
        }
      } catch {
        setMessage(t(SAVE_FAILED));
      }
    });
  }

  return (
    <div className="px-4 pb-4">
      <ManualFallback key={formKey} defaultWord="" onAdd={handleAdd} open pending={isSaving} />
      {/* Always mounted, so the sentence that appears in it is read out. */}
      <div aria-live="polite">
        {message && <p className="mt-3 text-text-2">{message}</p>}
      </div>
    </div>
  );
}

"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { addWordFromBank, searchDictionary, type BankResult } from "@/lib/vocabulary";
import { isSpeechSupported, speak } from "@/lib/speech";

function noopSubscribe() {
  return () => {};
}

function useSpeechSupported(): boolean {
  return useSyncExternalStore(noopSubscribe, isSpeechSupported, () => false);
}

// addWordFromBank throws two different kinds of Error: a deliberate
// validation message ("A word and definition are required.") meant to be
// shown as-is, and a transport-level failure (dropped connection, a
// session that lapsed while the tab sat backgrounded) whose message is a
// framework-internal string that means nothing to a student.
function friendlySaveError(e: unknown): string {
  if (e instanceof Error && !/unexpected response/i.test(e.message)) {
    return e.message;
  }
  return "Could not save that word. Check your connection and try again.";
}

export function BankSearch() {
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
  // different words. The server answering with status "error" means it
  // reached us fine and its own dictionary lookup failed upstream - a
  // third-party outage the student can do nothing about. A thrown action
  // means the request never completed at all, which really can be their
  // connection. Telling every student to check their connection was wrong
  // for the common case and sent them chasing a fault that was not theirs.
  const [reachedServer, setReachedServer] = useState(true);
  const [isSearching, startSearch] = useTransition();
  const [isSaving, startSave] = useTransition();
  const speechSupported = useSpeechSupported();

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

  function handleAdd(word: string, definition: string, example: string | null) {
    startSave(async () => {
      try {
        const { outcome } = await addWordFromBank({ word, definition, example });
        setSavedDefinitions((prev) => new Set(prev).add(definition));
        setMessage(
          outcome === "duplicate" ? `"${word}" is already in My library.` : `Added "${word}" to My library.`
        );
      } catch (e) {
        setMessage(friendlySaveError(e));
      }
    });
  }

  return (
    <section className="mt-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-1">
        <label htmlFor="bank-search" className="text-sm text-text-2">
          Word to look up
        </label>
        <div className="flex gap-2">
          <input
            id="bank-search"
            name="word"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. ubiquitous"
            className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSearching}
            className="min-h-11 flex-none rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-40"
          >
            {isSearching ? "Searching…" : "Search"}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-4">
        {isSearching && <p className="text-sm text-text-2">Looking it up…</p>}

        {!isSearching && result?.status === "error" && (
          <div className="rounded-control border border-divider bg-surface p-4">
            <p className="text-text">
              {reachedServer
                ? "The dictionary service is not responding right now. The problem is on the dictionary's side, not your connection."
                : "Could not reach the server. Try again in a moment."}
            </p>
            <ManualFallback
              defaultWord={input}
              onAdd={handleAdd}
              open={showManual}
              onOpen={() => setShowManual(true)}
              pending={isSaving}
              // The outage is usually a few seconds long, so the same search
              // run again is the fix far more often than typing the whole
              // definition by hand. Only this card offers it: re-running a
              // search that came back "no entry" would just not find it again.
              retryAction={
                <button
                  type="button"
                  onClick={() => runSearch(lastQuery)}
                  className="flex min-h-11 items-center rounded-control border border-divider px-4 text-sm text-text-2 hover:text-text"
                >
                  Try again
                </button>
              }
            />
          </div>
        )}

        {!isSearching && result?.status === "not-found" && (
          <div className="rounded-control border border-divider bg-surface p-4">
            <p className="text-text">No dictionary entry for &ldquo;{input.trim()}&rdquo;.</p>
            {result.suggestions.length > 0 && (
              <div className="mt-3">
                <p className="text-sm text-text-2">Did you mean:</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {result.suggestions.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => {
                          setInput(s);
                          runSearch(s);
                        }}
                        className="min-h-11 rounded-control border border-divider px-3 text-sm text-text hover:border-blue"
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
          <div className="rounded-control border border-divider bg-surface p-4">
            <div className="flex items-center gap-2">
              <p className="font-heading text-xl text-text">{result.entry.word}</p>
              {result.entry.phonetic && (
                <span className="text-sm text-text-3">{result.entry.phonetic}</span>
              )}
              {speechSupported && (
                <button
                  type="button"
                  aria-label={`Pronounce ${result.entry.word}`}
                  onClick={() => speak(result.entry.word)}
                  className="flex h-11 w-11 items-center justify-center rounded-control border border-divider text-text"
                >
                  🔊
                </button>
              )}
            </div>
            {result.alreadySaved && (
              <p className="mt-1 text-sm text-green">Already in My library</p>
            )}

            <ul className="mt-3 flex flex-col gap-3">
              {result.entry.definitions.slice(0, 5).map((def, i) => {
                const key = def.definition;
                const isSaved = result.alreadySaved || savedDefinitions.has(key);
                return (
                  <li key={i} className="border-t border-divider pt-3 first:border-t-0 first:pt-0">
                    {def.partOfSpeech && (
                      <p className="text-xs uppercase tracking-wide text-text-3">
                        {def.partOfSpeech}
                      </p>
                    )}
                    <p className="mt-1 text-text">{def.definition}</p>
                    {def.example && (
                      <p className="mt-1 text-sm italic text-text-3">&ldquo;{def.example}&rdquo;</p>
                    )}
                    <button
                      type="button"
                      disabled={isSaved || isSaving}
                      onClick={() => handleAdd(result.entry.word, def.definition, def.example)}
                      className="mt-2 min-h-11 rounded-control bg-blue-button px-3 text-sm font-medium text-on-accent disabled:opacity-40"
                    >
                      {isSaved ? "Added" : "Add to My library"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {message && <p className="mt-3 text-sm text-text-2">{message}</p>}
      </div>
    </section>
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
  onOpen: () => void;
  pending: boolean;
  // A node rather than a flag, so the caller that has no sensible retry
  // (the "no entry for that word" card) simply passes nothing.
  retryAction?: React.ReactNode;
}) {
  const [word, setWord] = useState(defaultWord);
  const [definition, setDefinition] = useState("");
  const [example, setExample] = useState("");

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        {retryAction}
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-11 items-center rounded-control border border-divider px-3 text-sm text-text-2 hover:text-text"
        >
          Add it yourself instead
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
        Word
      </label>
      <input
        id="manual-word"
        value={word}
        onChange={(e) => setWord(e.target.value)}
        required
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
      />
      <label htmlFor="manual-definition" className="text-sm text-text-2">
        Definition
      </label>
      <input
        id="manual-definition"
        value={definition}
        onChange={(e) => setDefinition(e.target.value)}
        required
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
      />
      <label htmlFor="manual-example" className="text-sm text-text-2">
        Example sentence <span className="text-text-3">(optional)</span>
      </label>
      <input
        id="manual-example"
        value={example}
        onChange={(e) => setExample(e.target.value)}
        className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
      />
      <button
        type="submit"
        disabled={pending || !word.trim() || !definition.trim()}
        className="min-h-11 rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-40"
      >
        Add to My library
      </button>
    </form>
  );
}

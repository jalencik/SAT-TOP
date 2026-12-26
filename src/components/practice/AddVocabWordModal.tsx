"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { quickAddWord } from "@/lib/vocabulary";
import { markLibraryChangedElsewhere, takeLibraryChangedElsewhere } from "@/lib/vocab-library-mark";
import { useDialog } from "@/components/app/useDialog";
import { CheckIcon } from "@/components/app/icons";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

type Invalid = { word: string; suggestions: string[] };

// KEEPING THE VOCABULARY TABS FRESH WITHOUT RE-RENDERING THE QUESTION PAGE.
//
// quickAddWord used to revalidate the five vocabulary paths. On Next 16.3 that
// made the save's reply carry a fresh render of the page the student was on -
// the practice screen - so "Adding…" waited on the question page's own reads
// and every answer save behind it queued too. It no longer revalidates (see
// src/lib/vocabulary.ts), and the job that revalidation did is done here, from
// the browser, only where it is needed:
//
//   * Added from a vocabulary tab (My library's "Add a word" button): one
//     router.refresh() once the save has answered. That re-reads the list the
//     student is looking at and drops every cached copy of the other tabs.
//   * Added from anywhere else: nothing now, just a mark. The tab strip
//     prefetches all four tabs in full and Next reuses that for up to five
//     minutes, and Back restores a tab from memory - so without the mark a
//     student who opened My library, went to practise, collected a word and
//     came back would be shown the list from before the word existed. The
//     Word bank or My library, whichever mounts first afterwards, spends the
//     mark on one refresh. The Word bank is where both navigations enter the
//     section, so it is normally the one that pays (BankSearch.tsx); this
//     modal checks too, because Back can land on My library directly.
//     Flashcards and Activate do not check, so Back onto a cached copy of
//     either still shows it without the word until the student opens the
//     Word bank or My library.
//
// The mark itself lives in src/lib/vocab-library-mark.ts, not here, so that
// the Word bank can read it without downloading this modal.

export function AddVocabWordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [word, setWord] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [invalid, setInvalid] = useState<Invalid | null>(null);
  // The modal had no error state at all, and neither call to quickAddWord was
  // wrapped. A dropped connection - the normal case on Uzbek mobile data -
  // left the button reading "Adding…" for ever, disabled, with the word
  // unsaved and nothing on screen to say so. The student's only way out was
  // to close the modal and lose what they had typed.
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addedWord, setAddedWord] = useState<string | null>(null);
  const [addedOutcome, setAddedOutcome] = useState<"defined" | "undefined" | "duplicate">("defined");
  // THE AUTO-CLOSE TIMER HAS TO BE CANCELLABLE.
  //
  // Both call sites mount this component unconditionally - `open` only gates
  // what it RENDERS (the early return below), so the instance itself never
  // unmounts and a setTimeout started by finishAdded outlives any close. A
  // student who added a word, saw "Added", and tapped the close button before
  // the 1.4s (or 4.2s) elapsed would reopen the modal to the STALE success
  // screen instead of a fresh input - and then the leftover timer fired and
  // shut the sheet again underneath them, mid-typing, calling onClose a second
  // time. Adding one word after another is the normal case on the question
  // screen, so this is a fast student's bug, not an edge case.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Every way out of this sheet goes through here - the close button, Escape
  // and the backdrop (both via useDialog), and the auto-close itself. Doing
  // the reset on the way OUT rather than in an effect watching `open` keeps it
  // one path instead of two, and avoids a state update during render.
  function closeAndReset() {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setWord("");
    setAddedWord(null);
    setErrorMsg(null);
    setInvalid(null);
    setState("idle");
    onClose();
  }

  const { ref: dialogRef, dialogProps } = useDialog({
    open,
    onClose: closeAndReset,
    labelledBy: "add-word-title",
  });

  const router = useRouter();
  const pathname = usePathname();
  const onVocabularyTab = pathname.startsWith("/app/vocabulary");

  // Spends a mark left by the practice screen - see the top of this file. The
  // pathname check comes FIRST: this modal also mounts on every practice
  // question, and spending the mark there would refresh the question page,
  // the one cost this whole arrangement exists to avoid.
  useEffect(() => {
    if (onVocabularyTab && takeLibraryChangedElsewhere()) router.refresh();
  }, [onVocabularyTab, router]);

  // A duplicate changed nothing, so only a real add calls this.
  function libraryChanged() {
    if (onVocabularyTab) router.refresh();
    else markLibraryChangedElsewhere();
  }

  if (!open) return null;

  // WHAT ACTUALLY HAPPENED, not one message for every outcome.
  //
  // This used to print "Added 'X' - defining it now..." for every non-invalid
  // result. Two of the three were lies: a duplicate added nothing, and a word
  // stored without a definition has none on its way either - the lookup had
  // already finished by the time this ran. So a student was told to expect a
  // meaning that would never appear, and had no idea they needed to write one.
  //
  // AND THE REPLACEMENT NAMED A CULPRIT IT COULD NOT KNOW. It said "we could
  // not reach the dictionary", which is only one of the three ways a word
  // lands here with no meaning. The others are "add it anyway" (no lookup was
  // ever attempted) and, since the rate limit went in, quickAddWord refusing a
  // student who is collecting words very fast (kind dictionary_quick_add, 25 a
  // minute - see src/lib/vocabulary.ts). All three come back as the same
  // definition-less "added": nothing in QuickAddResult says which, so this
  // says only what is certain - the word is saved, it has no meaning, write
  // one. Blaming the dictionary for a student's own pace is the version of
  // this sentence that sends them off checking a fault that is not there.
  function finishAdded(savedWord: string, outcome: "defined" | "undefined" | "duplicate") {
    setAddedWord(savedWord);
    setAddedOutcome(outcome);
    setState("done");
    // After the confirmation is on screen, never before it: the refresh is a
    // second round trip, and "Added" does not wait for it.
    if (outcome !== "duplicate") libraryChanged();
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      closeAndReset();
      // 1.4s is right for "Added X" - long enough to register, short enough
      // not to interrupt a student mid-question. It is not long enough to read
      // and act on "write the meaning yourself in My library", which is an
      // instruction rather than a confirmation, so that one gets time to be
      // read before the sheet closes itself.
    }, outcome === "undefined" ? 4200 : 1400);
  }

  // Skips the dictionary check entirely - used both when the API is down
  // (quickAddWord already falls back to a blind insert in that case) and
  // when the student insists a flagged word is real (a proper noun or an
  // SAT-specific coinage a general dictionary won't have).
  async function addAnyway(rawWord: string) {
    setInvalid(null);
    setState("saving");
    setErrorMsg(null);
    let result: Awaited<ReturnType<typeof quickAddWord>>;
    try {
      result = await quickAddWord(rawWord, true);
    } catch {
      setState("idle");
      setErrorMsg("Could not add that word - check your connection and try again.");
      return;
    }
    if (result.status === "invalid") {
      // Unreachable now that quickAddWord genuinely skips the lookup, and
      // deliberately NOT treated as success any more. It used to call
      // finishAdded() here, which is what made this button report "Added"
      // while writing nothing: the bypass did not exist, so every press
      // landed in this branch. If it is ever reached again something in
      // quickAddWord has changed and the student must be told, not thanked.
      setState("idle");
      setInvalid({ word: rawWord, suggestions: [] });
      return;
    }
    finishAdded(
      result.status === "empty" ? rawWord : result.word,
      result.status === "duplicate" ? "duplicate" : result.status === "added" && result.defined ? "defined" : "undefined"
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = word.trim();
    if (!trimmed) return;
    setInvalid(null);
    setState("saving");
    setErrorMsg(null);
    let result: Awaited<ReturnType<typeof quickAddWord>>;
    try {
      result = await quickAddWord(trimmed);
    } catch {
      setState("idle");
      setErrorMsg("Could not add that word - check your connection and try again.");
      return;
    }
    if (result.status === "invalid") {
      setState("idle");
      setInvalid({ word: result.word, suggestions: result.suggestions });
      return;
    }
    finishAdded(
      result.status === "empty" ? trimmed : result.word,
      result.status === "duplicate" ? "duplicate" : result.status === "added" && result.defined ? "defined" : "undefined"
    );
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={closeAndReset}
    >
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="animate-scale-in w-full max-w-sm rounded-card bg-surface p-6"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="add-word-title" className="font-heading text-lg font-semibold text-text">
            {t("Add a word")}
          </h2>
          <button
            type="button"
            onClick={closeAndReset}
            // Pulled right by the space around the cross, so the cross itself
            // lines up with the edge of the field below.
            className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
            aria-label={t("Close")}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        </div>
        {state === "done" ? (
          <div role="status" className="animate-rise flex items-start gap-2">
            <CheckIcon className="mt-0.5 shrink-0 text-green" />
            <p className="min-w-0 break-words text-text">
              {addedOutcome === "duplicate"
                ? t("\"{word}\" is already in My library.", { word: addedWord ?? "" })
                : addedOutcome === "defined"
                  ? t("Added \"{word}\" to My library.", { word: addedWord ?? "" })
                  : t("Added \"{word}\" - but we could not fill in the meaning, so write it yourself in My library.", {
                      word: addedWord ?? "",
                    })}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <label htmlFor="add-vocab-word" className="text-sm text-text-2">
              {t("The word you didn't understand")}
            </label>
            <input
              id="add-vocab-word"
              // Not autoFocus: that moves the focus before useDialog has noted
              // where it came from, so the cross took it away from the field
              // again and closing did not give it back to "Add a word".
              data-dialog-autofocus
              value={word}
              onChange={(e) => {
                setWord(e.target.value);
                if (invalid) setInvalid(null);
              }}
              className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
            />

            {errorMsg && (
              // Distinct from the "not a real word" message below: that one is a
              // judgement about the word, this one is the network. Telling a
              // student their word looks fake when the request simply never
              // left the phone would be a lie, and would send them off editing
              // a spelling that was right.
              <p role="alert" className="text-sm text-red">
                {t(errorMsg)}
              </p>
            )}
            {invalid && (
              <div role="alert">
                <p className="flex items-start gap-2 text-red">
                  <CloseIcon aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span className="min-w-0 break-words">
                    {invalid.suggestions.length > 0
                      ? t("“{word}” doesn't look like a real word. Did you mean:", { word: invalid.word })
                      : t("“{word}” doesn't look like a real word.", { word: invalid.word })}
                  </span>
                </p>
                {invalid.suggestions.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {invalid.suggestions.map((s) => (
                      <li key={s}>
                        <button
                          type="button"
                          onClick={() => {
                            setWord(s);
                            setInvalid(null);
                          }}
                          className="min-h-11 rounded-control border border-input-border px-4 text-text hover:bg-lift"
                        >
                          {s}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => addAnyway(invalid.word)}
                  className="mt-1 min-h-11 text-text-2 underline hover:text-text"
                >
                  {t("It's a real word - add it anyway")}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={state === "saving" || !word.trim()}
              className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
            >
              {state === "saving" ? t("Adding…") : t("Add")}
            </button>
            <p className="text-sm text-text-2">
              {t("We'll check it against a dictionary and fill in the definition for you.")}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

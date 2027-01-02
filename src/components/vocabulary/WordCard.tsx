"use client";

import { useState, useTransition } from "react";
import { updateWord, deleteWordForever, type VocabularyWord } from "@/lib/vocabulary";
import { TrashIcon } from "@/components/app/icons";
import { useT } from "@/lib/i18n/client";

// A word collected from the question screen arrives with no definition. Until
// this existed there was no way to fill one in, and no way to delete a typo -
// deleteWordForever was implemented but had no control anywhere in the UI.
export function WordCard({ word }: { word: VocabularyWord }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // GONE THE MOMENT DELETE IS CONFIRMED (Jan 2 2027). The card used to sit
  // on "Deleting..." until the server had deleted the word AND drawn the
  // whole list again. It now leaves at once and the delete carries on
  // behind it; if the delete fails, the card comes back with the error.
  const [removed, setRemoved] = useState(false);

  const needsDefinition = word.definition.trim() === "";

  function handleDelete() {
    setError(null);
    setRemoved(true);
    startTransition(async () => {
      try {
        await deleteWordForever(word.id);
      } catch {
        setRemoved(false);
        // Deliberately not the thrown message, for the reason spelled out on
        // the save handler below: deleteWordForever is a server action, and
        // Next strips the message off anything thrown out of one in a
        // production build. `e.message` here was never a sentence - it was
        // "Minified React error #441; visit https://react.dev/errors/441 ..."
        // on a server fault and "Failed to fetch" on the dropped mobile
        // connection that is the ordinary case for this audience. The honest
        // fallback beside it was the branch that could never run, because
        // everything arriving here is an Error.
        setError(t("Could not delete this word. Check your connection and try again."));
        setConfirmingDelete(false);
      }
    });
  }

  if (editing) {
    return (
      <li className="rounded-card border border-blue bg-surface p-4">
        <form
          // onSubmit and not <form action={fn}>: React empties such a form
          // when the action ends, also after a failed save. The student's
          // meaning was gone, and a second Save stored the old one in its
          // place and closed the editor as if all was well.
          onSubmit={(e) => {
            e.preventDefault();
            const formData = new FormData(e.currentTarget);
            startTransition(async () => {
              setError(null);
              try {
                const result = await updateWord(formData);
                // Renaming a word onto one the student already has is refused
                // by the database (the partial unique index added in
                // 20260906230000), not by this form. Say so in a sentence and
                // keep the editor open with their text still in it, rather
                // than closing on a failure or throwing.
                if (result.status === "duplicate") {
                  setError(t("You already have \"{word}\" in your words.", { word: result.word }));
                  return;
                }
                setEditing(false);
              } catch {
                // Deliberately not the thrown message: a server action that
                // throws reaches the browser as React's masked digest, so
                // e.message here is framework noise, never a sentence.
                setError(t("Could not save this word. Check your connection and try again."));
              }
            });
          }}
          className="flex flex-col gap-2"
        >
          <input type="hidden" name="id" value={word.id} />
          <label className="text-sm text-text-2" htmlFor={`word-${word.id}`}>
            {t("Word")}
          </label>
          <input
            id={`word-${word.id}`}
            name="word"
            required
            defaultValue={word.word}
            className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
          />
          <label className="text-sm text-text-2" htmlFor={`definition-${word.id}`}>
            {t("What it means")}
          </label>
          <input
            id={`definition-${word.id}`}
            name="definition"
            autoFocus={needsDefinition}
            defaultValue={word.definition}
            placeholder={t("Write it in your own words")}
            className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
          />
          <label className="text-sm text-text-2" htmlFor={`example-${word.id}`}>
            {t("Example sentence (optional)")}
          </label>
          <input
            id={`example-${word.id}`}
            name="example"
            defaultValue={word.example ?? ""}
            className="min-h-11 rounded-control border border-input-border bg-canvas px-3 text-text"
          />
          {error && (
            <p role="alert" className="text-sm text-red">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
            >
              {pending ? t("Saving…") : t("Save")}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
              className="min-h-11 rounded-control px-4 text-text-2 hover:bg-lift hover:text-text"
            >
              {t("Cancel")}
            </button>
          </div>
        </form>
      </li>
    );
  }

  if (removed) return null;

  return (
    <li className="rounded-card bg-surface p-4">
      {/* The word and its buttons share this row and the meaning has the whole
          width under it: beside the buttons, a phone left it half a line. */}
      <div className="-mt-2 flex items-center justify-between gap-3">
        <p className="min-w-0 flex-1 font-heading font-semibold break-words text-text">{word.word}</p>
        <div className="-mr-2 flex shrink-0 gap-1">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-11 rounded-control px-3 text-blue hover:bg-lift"
          >
            {t("Edit")}
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            aria-label={t("Delete the word {word}", { word: word.word })}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-red"
          >
            <TrashIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
      {needsDefinition ? (
        <p className="text-text-2 italic">{t("No meaning yet — add one so you can practice it.")}</p>
      ) : (
        // break-words on both: the student typed these, and one long unbroken
        // token would otherwise stretch the card past 375px.
        <p className="break-words text-text">{word.definition}</p>
      )}
      {word.example && <p className="mt-1 break-words text-text-2 italic">&ldquo;{word.example}&rdquo;</p>}

      {confirmingDelete && (
        // Deleting is permanent and takes the practice history with it, so it
        // asks first rather than vanishing the word on a mis-tap.
        <div className="mt-3 rounded-control bg-red/12 px-4 py-3">
          <p className="text-text">{t("Delete “{word}” for good?", { word: word.word })}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={handleDelete}
              disabled={pending}
              className="min-h-11 rounded-control bg-red px-5 font-medium text-canvas disabled:opacity-60"
            >
              {pending ? t("Deleting…") : t("Delete")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="min-h-11 rounded-control px-4 text-text-2 hover:bg-lift hover:text-text"
            >
              {t("Keep it")}
            </button>
          </div>
        </div>
      )}

      {error && !confirmingDelete && (
        <p role="alert" className="mt-2 text-sm text-red">
          {error}
        </p>
      )}
    </li>
  );
}

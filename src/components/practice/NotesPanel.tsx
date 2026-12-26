"use client";

import { useEffect, useRef, useState } from "react";
import type { Annotation } from "@/lib/annotations";
import { useT } from "@/lib/i18n/client";

// Bluebook item 28: the notes panel, to the right of the passage.
//
// It renders inside the right-hand pane, above the question, so on a desktop
// split it literally sits to the right of the passage and on a 375px phone -
// where the two panes stack - it lands directly under it. Same element, same
// order, no second layout to keep in step.
//
// A card exists for every highlight that has a note, plus the one the student
// just pressed the note button on, which has no note yet. Nothing renders at
// all when there are no notes: an empty panel on a phone would cost a third
// of the screen to say nothing.

// Long enough that the student stops typing first, short enough that the
// save has landed before they reach for Next.
const SAVE_DEBOUNCE_MS = 700;
const MAX_NOTE_CHARS = 500;
const QUOTE_PREVIEW_CHARS = 90;

export function NotesPanel({
  annotations,
  focusId,
  focusKey,
  onChangeNote,
  onRemoveNote,
  renamedIds,
}: {
  annotations: Annotation[];
  // The highlight whose note should be focused - set when the student presses
  // the note button on the selection toolbar, so the caret is already in the
  // right card and they can just type.
  focusId: string | null;
  // Changes on every press even when focusId does not, which is what makes
  // pressing the note button twice on the same highlight focus it twice.
  focusKey: number;
  onChangeNote: (annotationId: string, note: string) => void;
  onRemoveNote: (annotationId: string) => void;
  // Which temporary highlight id became which stored one (old -> new), for a
  // screen that draws a mark before the server has minted its row. The mock
  // exam (ExamScreen), bank practice (QuestionScreen) and Past Papers
  // (PastPaperRunner) all pass it. Without it, a card opened on a fresh mark
  // is keyed by the temporary id, so when the stored row takes its place the
  // card comes back empty (the note has not saved yet), the textarea is
  // remounted out from under the caret, and anything typed into the new card
  // then overwrites what was typed into the old one. With it, the card keeps
  // its FIRST id as its identity - draft, pending save and React key - and
  // nothing typed is lost. Optional: a screen that passes nothing keeps every
  // card keyed by its own id.
  renamedIds?: ReadonlyMap<string, string>;
}) {
  const t = useT();
  // Keyed by each card's first id - see renamedIds and cardKey.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // One pending save per card, keyed the same way, so typing in a second note
  // never cancels the first one's save, and a card whose highlight changed id
  // mid-word still has exactly one save pending, not one under each id.
  const timers = useRef<Map<string, number>>(new Map());
  const firstIdOf = originalIds(renamedIds);
  const cardKey = (a: Annotation) => firstIdOf.get(a.id) ?? a.id;

  useEffect(() => {
    const pending = timers.current;
    return () => {
      // CLAUDE.md non-negotiable #5, read the way it is written: nothing is
      // written to the server from an unmount. Unmount here means the student
      // left the question, and a stray write firing after that can land on a
      // screen they are no longer looking at - or, worse, race the next
      // question's own reads. Anything still pending is dropped.
      //
      // In practice nothing is lost, because every way out of this panel goes
      // through a click, and a click blurs the textarea first - and blur
      // flushes. This only drops a note the student never stopped typing.
      for (const timer of pending.values()) window.clearTimeout(timer);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    if (!focusId) return;
    const field = document.getElementById(`note-${focusId}`) as HTMLTextAreaElement | null;
    field?.focus();
    field?.scrollIntoView({ block: "nearest" });
    // focusKey is a dependency on purpose - see its prop comment.
  }, [focusId, focusKey]);

  // A card the student is mid-way through typing stays on screen even before
  // its first save, which is why drafts count towards visibility.
  const cards = annotations
    .filter((a) => a.note !== null || a.id === focusId || cardKey(a) in drafts)
    .sort((a, b) => a.startOffset - b.startOffset);

  if (cards.length === 0) return null;

  // `key` is the card's first id (where its draft and timer live); the
  // annotation id is what the screen is told about, which may be the same id
  // or the stored one it became. A save scheduled under the temporary id and
  // fired after the swap still names the temporary id - each screen resolves
  // that to the stored row itself: realAnnotationId and rowMatcher in the
  // mock, storedIdOf and sameAnnotation in bank practice, currentAnnotationId
  // in Past Papers.
  function schedule(key: string, annotationId: string, value: string) {
    setDrafts((previous) => ({ ...previous, [key]: value }));
    const running = timers.current.get(key);
    if (running) window.clearTimeout(running);
    // The value is captured here rather than read back from state inside the
    // timeout, which would be whatever `drafts` was when this render closed
    // over it - one keystroke behind.
    timers.current.set(
      key,
      window.setTimeout(() => {
        timers.current.delete(key);
        onChangeNote(annotationId, value);
      }, SAVE_DEBOUNCE_MS)
    );
  }

  // Leaving the field is the student saying they are done with it, so it
  // saves now instead of waiting out the debounce. Only when something is
  // actually pending - otherwise tabbing across a panel of untouched notes
  // would rewrite every one of them.
  function flush(key: string, annotationId: string, value: string) {
    const running = timers.current.get(key);
    if (!running) return;
    window.clearTimeout(running);
    timers.current.delete(key);
    onChangeNote(annotationId, value);
  }

  function discard(key: string, annotationId: string) {
    const running = timers.current.get(key);
    if (running) {
      window.clearTimeout(running);
      timers.current.delete(key);
    }
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
    onRemoveNote(annotationId);
  }

  return (
    <section
      aria-label={t("Your notes")}
      className="mb-6"
    >
      <h2 className="mb-2 font-semibold text-text">{t("Your notes")}</h2>

      <ul className="flex flex-col gap-2">
        {cards.map((annotation) => {
          const key = cardKey(annotation);
          const value = drafts[key] ?? annotation.note ?? "";
          return (
            // Keyed by the first id, so a highlight that changes id keeps the
            // same <li> and the same textarea - focus and caret included.
            // The textarea's DOM id follows the CURRENT id, which is what the
            // focus effect above looks up.
            <li key={key} className="rounded-control bg-surface p-3">
              {/* The quoted text is what makes a note findable later. Without
                  it a card reads "check the tense here" against nothing.
                  break-words because a highlight can land on a long unbroken
                  token in the passage (a URL, a chemical formula) and the
                  panel is a third of a 375px screen; the note itself is a
                  textarea below, which wraps on its own. */}
              <div className="mb-2 flex items-start justify-between gap-2">
                {/* A dot of the pen the words were marked with, so the note and
                    its place in the passage can be matched at a glance. */}
                <span
                  aria-hidden="true"
                  className={`swatch-${annotation.colour} mt-1 h-3 w-3 shrink-0 rounded-full`}
                />
                <p className="min-w-0 flex-1 break-words text-sm text-text-2">
                  “{preview(annotation.quotedText)}”
                </p>
                <button
                  onClick={() => discard(key, annotation.id)}
                  aria-label={t("Delete this note")}
                  title={t("Delete this note")}
                  className="-mt-2 -mr-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-text-2 hover:text-red"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <path d="M4 7h16M10 7V5h4v2M6 7l1 13h10l1-13" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              <label htmlFor={`note-${annotation.id}`} className="sr-only">
                {t("Note on “{quote}”", { quote: preview(annotation.quotedText) })}
              </label>
              {/* text-base (16px), not text-sm, at every width. iPhone Safari
                  zooms the whole page when a field under 16px takes focus,
                  and this panel sits inside .exam-surface, where pinch-zoom
                  is withdrawn - so the student could not zoom back out until
                  they left the question. An iPad is iOS Safari too, which is
                  why there is no smaller size from sm up. */}
              <textarea
                id={`note-${annotation.id}`}
                value={value}
                onChange={(event) => schedule(key, annotation.id, event.target.value)}
                onBlur={(event) => flush(key, annotation.id, event.target.value)}
                maxLength={MAX_NOTE_CHARS}
                rows={2}
                placeholder={t("Why does this matter?")}
                className="min-h-11 w-full rounded-control border border-input-border bg-canvas p-2 text-base text-text placeholder:text-text-3"
              />
            </li>
          );
        })}
      </ul>

      {/* The owner asked for this line, in these words. It is the whole reason
          the panel has no Save button. It shows on EVERY screen, Past Papers
          included: a 2026-09-30 declutter briefly hid it there, and was put
          back because hiding a line the owner asked for needs his say-so, not
          an audit's. */}
      <p className="mt-2 text-xs text-text-3">{t("Notes are saved automatically.")}</p>
    </section>
  );
}

// The renamedIds map turned round: for each id a card has NOW, the id it was
// first drawn under. A mark is renamed at most once (temporary -> stored), so
// one flip is the whole answer. Rebuilt on each render; it holds one entry per
// highlight made on this screen, which is a handful.
function originalIds(renamed: ReadonlyMap<string, string> | undefined): ReadonlyMap<string, string> {
  const first = new Map<string, string>();
  if (!renamed) return first;
  for (const [from, to] of renamed) first.set(to, from);
  return first;
}

// Passage HTML is full of newlines and runs of spaces from its source markup,
// which in a small italic quote read as holes in the sentence.
function preview(quoted: string): string {
  const flat = quoted.replace(/\s+/g, " ").trim();
  return flat.length > QUOTE_PREVIEW_CHARS ? `${flat.slice(0, QUOTE_PREVIEW_CHARS)}…` : flat;
}

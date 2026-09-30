"use client";

import { useEffect, useRef, useState } from "react";
import type { Annotation } from "@/lib/annotations";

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
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // One pending save per card, keyed by highlight id, so typing in a second
  // note never cancels the first one's save.
  const timers = useRef<Map<string, number>>(new Map());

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
    .filter((a) => a.note !== null || a.id === focusId || a.id in drafts)
    .sort((a, b) => a.startOffset - b.startOffset);

  if (cards.length === 0) return null;

  function schedule(annotationId: string, value: string) {
    setDrafts((previous) => ({ ...previous, [annotationId]: value }));
    const running = timers.current.get(annotationId);
    if (running) window.clearTimeout(running);
    // The value is captured here rather than read back from state inside the
    // timeout, which would be whatever `drafts` was when this render closed
    // over it - one keystroke behind.
    timers.current.set(
      annotationId,
      window.setTimeout(() => {
        timers.current.delete(annotationId);
        onChangeNote(annotationId, value);
      }, SAVE_DEBOUNCE_MS)
    );
  }

  // Leaving the field is the student saying they are done with it, so it
  // saves now instead of waiting out the debounce. Only when something is
  // actually pending - otherwise tabbing across a panel of untouched notes
  // would rewrite every one of them.
  function flush(annotationId: string, value: string) {
    const running = timers.current.get(annotationId);
    if (!running) return;
    window.clearTimeout(running);
    timers.current.delete(annotationId);
    onChangeNote(annotationId, value);
  }

  function discard(annotationId: string) {
    const running = timers.current.get(annotationId);
    if (running) {
      window.clearTimeout(running);
      timers.current.delete(annotationId);
    }
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[annotationId];
      return next;
    });
    onRemoveNote(annotationId);
  }

  return (
    <section
      aria-label="Your notes"
      className="mb-5 rounded-[2px] border border-divider bg-surface p-3"
    >
      <h2 className="mb-2 text-xs font-medium tracking-wide text-text-2 uppercase">Notes</h2>

      <ul className="flex flex-col gap-2">
        {cards.map((annotation) => {
          const value = drafts[annotation.id] ?? annotation.note ?? "";
          return (
            <li key={annotation.id} className="rounded-[2px] border border-divider bg-canvas p-2">
              {/* The quoted text is what makes a note findable later. Without
                  it a card reads "check the tense here" against nothing.
                  break-words because a highlight can land on a long unbroken
                  token in the passage (a URL, a chemical formula) and the
                  panel is a third of a 375px screen; the note itself is a
                  textarea below, which wraps on its own. */}
              <div className="mb-2 flex items-start justify-between gap-2">
                <p
                  className="min-w-0 flex-1 break-words border-l-2 pl-2 text-xs text-text-2 italic"
                  style={{ borderColor: `var(--color-${annotation.colour})` }}
                >
                  {preview(annotation.quotedText)}
                </p>
                <button
                  onClick={() => discard(annotation.id)}
                  aria-label="Delete this note"
                  title="Delete this note"
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] text-text-3 hover:text-red"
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
                Note on “{preview(annotation.quotedText)}”
              </label>
              <textarea
                id={`note-${annotation.id}`}
                value={value}
                onChange={(event) => schedule(annotation.id, event.target.value)}
                onBlur={(event) => flush(annotation.id, event.target.value)}
                maxLength={MAX_NOTE_CHARS}
                rows={2}
                placeholder="Why does this matter?"
                className="min-h-11 w-full rounded-[2px] border border-input-border bg-canvas p-2 text-sm text-text placeholder:text-text-3"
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
      <p className="mt-2 text-xs text-text-3">Notes are saved automatically.</p>
    </section>
  );
}

// Passage HTML is full of newlines and runs of spaces from its source markup,
// which in a small italic quote read as holes in the sentence.
function preview(quoted: string): string {
  const flat = quoted.replace(/\s+/g, " ").trim();
  return flat.length > QUOTE_PREVIEW_CHARS ? `${flat.slice(0, QUOTE_PREVIEW_CHARS)}…` : flat;
}

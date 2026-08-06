"use client";

import { useState } from "react";
import { quickAddWord } from "@/lib/vocabulary";
import { useDialog } from "@/components/app/useDialog";

export function AddVocabWordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [word, setWord] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const { ref: dialogRef, dialogProps } = useDialog({
    open,
    onClose,
    labelledBy: "add-word-title",
  });

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!word.trim()) return;
    setState("saving");
    await quickAddWord(word);
    setState("done");
    setTimeout(() => {
      setWord("");
      setState("idle");
      onClose();
    }, 900);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={onClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-[2px] border border-divider bg-surface p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="add-word-title" className="font-heading text-lg text-text">
            Add a word
          </h2>
          <button onClick={onClose} className="min-h-11 min-w-11 text-text-2 hover:text-text" aria-label="Close">
            ✕
          </button>
        </div>
        {state === "done" ? (
          <p className="py-4 text-center text-text">Added to your vocabulary.</p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <label htmlFor="add-vocab-word" className="text-sm text-text-2">
              The word you didn&apos;t understand
            </label>
            <input
              id="add-vocab-word"
              autoFocus
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className="min-h-11 w-full rounded-[2px] border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
            />
            <button
              type="submit"
              disabled={state === "saving" || !word.trim()}
              className="flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-4 font-medium text-on-accent disabled:opacity-60"
            >
              {state === "saving" ? "Adding…" : "Add"}
            </button>
            <p className="text-xs text-text-3">
              You&apos;ll fill in the definition later from your Vocabulary page.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

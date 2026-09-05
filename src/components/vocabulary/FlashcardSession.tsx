"use client";

import { useState, useSyncExternalStore } from "react";
import type { VocabularyWord } from "@/lib/vocabulary";
import { isSpeechSupported, speak } from "@/lib/speech";

// Speech support differs between server (always "no") and client, so it's
// read through useSyncExternalStore rather than an effect + setState -
// keeps the first client render consistent with the server's HTML.
function noopSubscribe() {
  return () => {};
}

function useSpeechSupported(): boolean {
  return useSyncExternalStore(noopSubscribe, isSpeechSupported, () => false);
}

export function FlashcardSession({ words }: { words: VocabularyWord[] }) {
  const [index, setIndex] = useState(0);
  const speechSupported = useSpeechSupported();
  const word = words[index] as VocabularyWord | undefined;

  if (!word) return null;

  function goNext() {
    setIndex((i) => Math.min(i + 1, words.length - 1));
  }
  function goPrev() {
    setIndex((i) => Math.max(i - 1, 0));
  }

  return (
    <div>
      <p className="text-sm text-text-2">
        Card {index + 1} of {words.length}
      </p>

      {/* keyed by word id so flip state resets cleanly on a new card */}
      <Flip key={word.id} word={word} speechSupported={speechSupported} />

      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          aria-label="Previous card"
          onClick={goPrev}
          disabled={index === 0}
          className="flex h-11 w-11 items-center justify-center rounded-control border border-divider text-text disabled:opacity-40"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="Next card"
          onClick={goNext}
          disabled={index === words.length - 1}
          className="flex h-11 w-11 items-center justify-center rounded-control border border-divider text-text disabled:opacity-40"
        >
          ›
        </button>
      </div>
    </div>
  );
}

function Flip({
  word,
  speechSupported,
}: {
  word: VocabularyWord;
  speechSupported: boolean;
}) {
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="mt-4 [perspective:1000px]">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setFlipped((f) => !f)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setFlipped((f) => !f);
          }
        }}
        aria-pressed={flipped}
        aria-label={
          flipped
            ? "Showing definition. Tap to show word."
            : "Showing word. Tap to reveal definition."
        }
        // The 500ms flip is switched off under prefers-reduced-motion by the
        // .transition-transform rule in globals.css; the rotateY below is an
        // inline style, not part of the transition, so a reduced-motion
        // student still gets the other side of the card - instantly.
        className="relative h-64 w-full cursor-pointer [transform-style:preserve-3d] transition-transform duration-500"
        style={{ transform: flipped ? "rotateY(180deg)" : undefined }}
      >
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-control border border-divider bg-surface p-6 [backface-visibility:hidden]">
          {word.imageUrl && (
            // vocab images are pre-compressed .webp in Supabase Storage, not
            // something to run through next/image optimization.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={word.imageUrl}
              alt=""
              className="max-h-28 max-w-full rounded-control object-contain"
            />
          )}
          <p className="font-heading text-3xl text-text">{word.word}</p>
          {speechSupported && (
            <button
              type="button"
              aria-label="Pronounce word"
              onClick={(e) => {
                e.stopPropagation();
                speak(word.word);
              }}
              className="flex h-11 w-11 items-center justify-center rounded-control border border-divider text-text"
            >
              🔊
            </button>
          )}
          <p className="text-xs text-text-3">Tap to flip</p>
        </div>

        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto rounded-control border border-divider bg-surface p-6 text-center [backface-visibility:hidden]"
          style={{ transform: "rotateY(180deg)" }}
        >
          {/* break-words: the definition and example are the student's own
              typing (or pasted from a dictionary), and one long unbroken
              token - a URL, a run of hyphen-less characters - would otherwise
              push the back of a 375px card wider than the card. */}
          <p className="break-words text-text">{word.definition}</p>
          {word.example && <p className="break-words text-sm italic text-text-2">{word.example}</p>}
          {speechSupported && (
            <button
              type="button"
              aria-label="Pronounce definition"
              onClick={(e) => {
                e.stopPropagation();
                speak([word.definition, word.example].filter(Boolean).join(". "));
              }}
              className="flex h-11 w-11 items-center justify-center rounded-control border border-divider text-text"
            >
              🔊
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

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
      {/* A live region, because nothing else tells a screen reader the card
          changed. Previous/Next only swap the contents of the card below -
          focus never moves, so the student pressed Next and heard "Next card,
          button" and nothing more; the new word was silently on screen. This
          paragraph is the one element that changes on every card, so making
          it the announcement costs no extra markup.

          The word itself is added sr-only rather than shown twice: the count
          alone ("Card 3 of 12") says a card arrived without saying which one,
          which is the half a blind student actually needs. Reading it here
          also gives the front of the card away to nobody - the front IS the
          word; the definition on the back is the part that must stay hidden
          until they flip. */}
      <p className="text-sm text-text-2" role="status" aria-live="polite">
        Card {index + 1} of {words.length}
        <span className="sr-only">: {word.word}</span>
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
      {/* NOT role="button" any more. This wrapper contained two real buttons
          (Pronounce, on each face), and a button inside a button is invalid:
          browsers and screen readers resolve the nesting differently, so the
          card announced itself as one control on some and as three on others,
          and the pronounce buttons only worked at all because they stop the
          click from reaching the wrapper.

          Tapping anywhere on the card still flips it - that gesture is what a
          phone expects - but it is now a plain pointer affordance on a plain
          div, which is allowed precisely because the same action also has a
          real <button> on whichever face is showing. */}
      <div
        onClick={() => setFlipped((f) => !f)}
        // The 500ms flip is switched off under prefers-reduced-motion by the
        // .transition-transform rule in globals.css; the rotateY below is an
        // inline style, not part of the transition, so a reduced-motion
        // student still gets the other side of the card - instantly.
        className="relative h-64 w-full cursor-pointer [transform-style:preserve-3d] transition-transform duration-500"
        style={{ transform: flipped ? "rotateY(180deg)" : undefined }}
      >
        {/* inert, not just backface-visibility. The face turned away from the
            student is invisible but was still in the tab order and still in
            the accessibility tree, so tabbing through a flashcard session hit
            a pronounce button for a definition nobody could see, and a screen
            reader read both sides of the card as one run of text - which is
            the whole answer given away. inert takes the hidden face out of
            both at once.

            overflow-y-auto is the back face's, which this one never had. A
            card with an image was already taller than the 256px it is drawn
            in - 112px of picture, the word, the pronounce button and the
            padding come to about 300 - and the "Tap to flip" line growing
            from a 16px <p> into a 44px button (the minimum every control on
            this site owes a finger) adds 28 more. Without a scroller the
            surplus paints outside the card. */}
        <div
          inert={flipped}
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto rounded-control border border-divider bg-surface p-6 [backface-visibility:hidden]"
        >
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
          {/* Was a <p>. It is the only thing on this face that described the
              flip, so it becomes the real control that performs it - which is
              what gives a keyboard student a way to turn the card now that
              the wrapper is not a button. stopPropagation for the same reason
              the pronounce buttons do it: without it the click would also
              reach the wrapper above and flip the card straight back. */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFlipped(true);
            }}
            className="flex min-h-11 items-center px-3 text-xs text-text-3 hover:text-text"
          >
            Tap to flip
          </button>
        </div>

        <div
          inert={!flipped}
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
          {/* The back face's own flip control. Worded differently from the
              front's so the two are distinguishable in a screen reader's list
              of controls, and worded to CONTAIN its visible text so voice
              control ("click tap to flip back") still hits it. */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFlipped(false);
            }}
            className="flex min-h-11 items-center px-3 text-xs text-text-3 hover:text-text"
          >
            Tap to flip back
          </button>
        </div>
      </div>
    </div>
  );
}

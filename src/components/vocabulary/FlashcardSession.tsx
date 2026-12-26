"use client";

import { useState } from "react";
import type { VocabularyWord } from "@/lib/vocabulary";
import { ChevronRightIcon } from "@/components/app/icons";
import { SpeakButton } from "./SpeakButton";
import { useT } from "@/lib/i18n/client";

export function FlashcardSession({ words }: { words: VocabularyWord[] }) {
  const t = useT();
  const [index, setIndex] = useState(0);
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
        {t("Card {n} of {total}", { n: index + 1, total: words.length })}
        <span className="sr-only">: {word.word}</span>
      </p>

      {/* keyed by word id so flip state resets cleanly on a new card */}
      <Flip key={word.id} word={word} />

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          aria-label={t("Previous card")}
          onClick={goPrev}
          disabled={index === 0}
          className="flex min-h-12 items-center justify-center gap-1.5 rounded-control border border-input-border text-text enabled:hover:bg-lift disabled:opacity-40"
        >
          <ChevronRightIcon className="h-5 w-5 rotate-180" />
          {t("Previous")}
        </button>
        <button
          type="button"
          aria-label={t("Next card")}
          onClick={goNext}
          disabled={index === words.length - 1}
          className="flex min-h-12 items-center justify-center gap-1.5 rounded-control bg-blue-button font-medium text-on-accent enabled:hover:brightness-110 disabled:opacity-40"
        >
          {t("Next")}
          <ChevronRightIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

function Flip({ word }: { word: VocabularyWord }) {
  const t = useT();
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
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto rounded-card bg-surface p-6 [backface-visibility:hidden]"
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
          <p className="max-w-full font-heading text-3xl font-semibold break-words text-text">{word.word}</p>
          <SpeakButton label={t("Pronounce word")} text={word.word} />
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
            className="flex min-h-11 items-center px-3 text-text-2 hover:text-text"
          >
            {t("Tap to flip")}
          </button>
        </div>

        <div
          inert={!flipped}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto rounded-card bg-lift p-6 text-center [backface-visibility:hidden]"
          style={{ transform: "rotateY(180deg)" }}
        >
          {/* break-words: the definition and example are the student's own
              typing (or pasted from a dictionary), and one long unbroken
              token - a URL, a run of hyphen-less characters - would otherwise
              push the back of a 375px card wider than the card. */}
          <p className="max-w-full text-lg break-words text-text">{word.definition}</p>
          {word.example && <p className="max-w-full text-text-2 italic break-words">{word.example}</p>}
          <SpeakButton
            label={t("Pronounce definition")}
            text={[word.definition, word.example].filter(Boolean).join(". ")}
          />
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
            className="flex min-h-11 items-center px-3 text-text-2 hover:text-text"
          >
            {t("Tap to flip back")}
          </button>
        </div>
      </div>
    </div>
  );
}

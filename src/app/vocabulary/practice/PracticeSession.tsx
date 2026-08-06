"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import {
  deleteWordForever,
  rateWord,
  type PracticeCard,
  type Rating,
} from "@/lib/vocabulary";
import { isSpeechSupported, speak } from "@/lib/speech";
import { similarityBand, similarityScore, type SimilarityBand } from "@/lib/similarity";

type Mode = "word" | "picture" | "writing";

const BAND_STYLES: Record<SimilarityBand, string> = {
  red: "bg-red text-canvas",
  yellow: "bg-yellow text-canvas",
  green: "bg-green text-canvas",
};

// Speech support differs between server (always "no") and client, so it's
// read through useSyncExternalStore rather than an effect + setState -
// that keeps the first client render consistent with the server's HTML
// and avoids a hydration mismatch.
function noopSubscribe() {
  return () => {};
}

function useSpeechSupported(): boolean {
  return useSyncExternalStore(noopSubscribe, isSpeechSupported, () => false);
}

export default function PracticeSession({
  initialCards,
}: {
  initialCards: PracticeCard[];
}) {
  const [cards, setCards] = useState(initialCards);
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<Mode>("word");
  const [isPending, startTransition] = useTransition();
  const speechSupported = useSpeechSupported();

  const card = cards[index] as PracticeCard | undefined;

  if (!card) {
    return (
      <div className="rounded-control border border-divider bg-surface p-6 text-center">
        <p className="text-text">Session complete.</p>
        <Link
          href="/vocabulary"
          className="mt-3 inline-flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent"
        >
          Back to Library
        </Link>
      </div>
    );
  }

  // Picture mode only exists for words that have an image - fall back to
  // word mode as a derived value rather than correcting state in an effect.
  const showPictureTab = Boolean(card.imageUrl);
  const effectiveMode: Mode = mode === "picture" && !showPictureTab ? "word" : mode;
  const availableModes: Mode[] = showPictureTab
    ? ["word", "picture", "writing"]
    : ["word", "writing"];

  function goNext() {
    setIndex((i) => Math.min(i + 1, cards.length - 1));
  }
  function goPrev() {
    setIndex((i) => Math.max(i - 1, 0));
  }

  function handleRate(rating: Rating) {
    const wordId = card!.id;
    startTransition(async () => {
      await rateWord(wordId, rating);
      setIndex((i) => i + 1);
    });
  }

  function handleNeverShowAgain() {
    const wordId = card!.id;
    const newLength = cards.length - 1;
    const newIndex = Math.min(index, Math.max(newLength - 1, 0));
    startTransition(async () => {
      await deleteWordForever(wordId);
      setCards((prev) => prev.filter((c) => c.id !== wordId));
      setIndex(newIndex);
    });
  }

  return (
    <div>
      <p className="text-sm text-text-2">
        Card {index + 1} of {cards.length}
      </p>

      <div className="mt-3 flex gap-2 border-b border-divider">
        {availableModes.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`flex min-h-11 items-center border-b-2 px-3 text-sm font-medium capitalize ${
              effectiveMode === m ? "border-blue text-text" : "border-transparent text-text-2"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* keyed by word id so flip/writing state resets cleanly on a new card
          without an effect correcting it after the fact */}
      <CardFace key={card.id} card={card} mode={effectiveMode} speechSupported={speechSupported} />

      <div className="mt-4 flex items-start gap-2">
        <button
          type="button"
          aria-label="Previous"
          onClick={goPrev}
          disabled={index === 0 || isPending}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-control border border-divider text-text disabled:opacity-40"
        >
          ‹
        </button>

        <div className="flex flex-1 flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => handleRate("hard")}
            disabled={isPending}
            className="min-h-11 flex-1 basis-[45%] rounded-control bg-red px-2 text-sm font-medium text-canvas disabled:opacity-40"
          >
            Hard
          </button>
          <button
            type="button"
            onClick={() => handleRate("medium")}
            disabled={isPending}
            className="min-h-11 flex-1 basis-[45%] rounded-control bg-yellow px-2 text-sm font-medium text-canvas disabled:opacity-40"
          >
            Medium
          </button>
          <button
            type="button"
            onClick={() => handleRate("easy")}
            disabled={isPending}
            className="min-h-11 flex-1 basis-[45%] rounded-control bg-green px-2 text-sm font-medium text-canvas disabled:opacity-40"
          >
            Easy
          </button>
          <button
            type="button"
            onClick={handleNeverShowAgain}
            disabled={isPending}
            className="min-h-11 flex-1 basis-[45%] rounded-control border border-divider text-sm text-text-2 disabled:opacity-40"
          >
            Never show again
          </button>
        </div>

        <button
          type="button"
          aria-label="Next"
          onClick={goNext}
          disabled={index === cards.length - 1 || isPending}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-control border border-divider text-text disabled:opacity-40"
        >
          ›
        </button>
      </div>
    </div>
  );
}

function CardFace({
  card,
  mode,
  speechSupported,
}: {
  card: PracticeCard;
  mode: Mode;
  speechSupported: boolean;
}) {
  const [flipped, setFlipped] = useState(false);
  const [writingInput, setWritingInput] = useState("");
  const [writingChecked, setWritingChecked] = useState<{
    score: number;
    band: SimilarityBand;
  } | null>(null);

  if (mode === "writing") {
    return (
      <div className="mt-4 rounded-control border border-divider bg-surface p-6">
        <div className="flex items-center justify-center gap-2">
          <p className="font-heading text-2xl text-text">{card.word}</p>
          {speechSupported && (
            <button
              type="button"
              aria-label="Pronounce word"
              onClick={() => speak(card.word)}
              className="flex h-11 w-11 items-center justify-center rounded-control border border-divider text-text"
            >
              🔊
            </button>
          )}
        </div>

        <label className="mt-4 block text-sm text-text-2" htmlFor="writing-input">
          Type the definition
        </label>
        <textarea
          id="writing-input"
          value={writingInput}
          onChange={(e) => setWritingInput(e.target.value)}
          rows={3}
          className="mt-1 w-full rounded-control border border-input-border bg-canvas p-3 text-text"
        />
        <button
          type="button"
          disabled={!writingInput.trim()}
          onClick={() => {
            const score = similarityScore(writingInput, card.definition);
            setWritingChecked({ score, band: similarityBand(score) });
          }}
          className="mt-3 min-h-11 rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-40"
        >
          Check
        </button>

        {writingChecked && (
          <div className="mt-4">
            <span
              className={`inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium ${BAND_STYLES[writingChecked.band]}`}
            >
              {writingChecked.score}% match
            </span>
            <p className="mt-3 text-sm text-text-2">Definition</p>
            <p className="text-text">{card.definition}</p>
            {card.example && (
              <>
                <p className="mt-2 text-sm text-text-2">Example</p>
                <p className="text-text">{card.example}</p>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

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
        className="relative h-64 w-full cursor-pointer [transform-style:preserve-3d] transition-transform duration-500"
        style={{ transform: flipped ? "rotateY(180deg)" : undefined }}
      >
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-control border border-divider bg-surface p-6 [backface-visibility:hidden]">
          {mode === "picture" && card.imageUrl ? (
            // vocab images are pre-compressed .webp in Supabase Storage,
            // not something to run through next/image optimization.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.imageUrl}
              alt=""
              className="max-h-40 max-w-full rounded-control object-contain"
            />
          ) : (
            <p className="font-heading text-3xl text-text">{card.word}</p>
          )}
          {speechSupported && (
            <button
              type="button"
              aria-label="Pronounce word"
              onClick={(e) => {
                e.stopPropagation();
                speak(card.word);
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
          <p className="text-text">{card.definition}</p>
          {card.example && <p className="text-sm italic text-text-2">{card.example}</p>}
          {speechSupported && (
            <button
              type="button"
              aria-label="Pronounce definition"
              onClick={(e) => {
                e.stopPropagation();
                speak([card.definition, card.example].filter(Boolean).join(". "));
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

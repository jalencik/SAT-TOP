"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import {
  checkDefinitionMatch,
  archiveWord,
  rateWord,
  type MatchBand,
  type MatchResult,
  type PracticeCard,
  type Rating,
} from "@/lib/vocabulary";
import { isSpeechSupported, speak } from "@/lib/speech";

const BAND_STYLES: Record<MatchBand, string> = {
  red: "bg-red text-canvas",
  yellow: "bg-yellow text-canvas",
  green: "bg-green text-canvas",
};

function noopSubscribe() {
  return () => {};
}

function useSpeechSupported(): boolean {
  return useSyncExternalStore(noopSubscribe, isSpeechSupported, () => false);
}

export function ActivateSession({ initialCards }: { initialCards: PracticeCard[] }) {
  const [cards, setCards] = useState(initialCards);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const speechSupported = useSpeechSupported();

  const card = cards[index] as PracticeCard | undefined;

  if (!card) {
    return (
      <div className="rounded-control border border-divider bg-surface p-6 text-center">
        <p className="text-text">Session complete.</p>
        <Link
          href="/app/vocabulary/my-words"
          className="mt-3 inline-flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent"
        >
          Back to My library
        </Link>
      </div>
    );
  }

  function goNext() {
    setIndex((i) => Math.min(i + 1, cards.length - 1));
  }
  function goPrev() {
    setIndex((i) => Math.max(i - 1, 0));
  }

  function handleRate(rating: Rating) {
    const wordId = card!.id;
    setError(null);
    startTransition(async () => {
      try {
        await rateWord(wordId, rating);
        setIndex((i) => i + 1);
      } catch {
        // A dropped connection or a lapsed session (tab backgrounded on a
        // phone) throws here - stay on the card and say so, rather than
        // crashing the whole session and losing where the student was.
        setError("Couldn't save that rating. Check your connection and try again.");
      }
    });
  }

  function handleNeverShowAgain() {
    const wordId = card!.id;
    const newLength = cards.length - 1;
    const newIndex = Math.min(index, Math.max(newLength - 1, 0));
    setError(null);
    startTransition(async () => {
      try {
        await archiveWord(wordId);
        setCards((prev) => prev.filter((c) => c.id !== wordId));
        setIndex(newIndex);
      } catch {
        setError("Couldn't delete that word. Check your connection and try again.");
      }
    });
  }

  return (
    <div>
      {/* Announced, and it names the word - the same shape FlashcardSession
          already uses in this feature. Without it a screen-reader user got
          no signal at all when the card changed: the counter is the only
          thing on screen that says a new card has arrived. */}
      <p className="text-sm text-text-2" role="status" aria-live="polite">
        Card {index + 1} of {cards.length}
        <span className="sr-only">: {cards[index]?.word}</span>
      </p>

      {/* keyed by word id so the writing box resets cleanly on a new card */}
      <ActivateCard key={card.id} card={card} speechSupported={speechSupported} />

      {error && (
        <p role="alert" className="mt-3 text-sm text-red">
          {error}
        </p>
      )}

      <p className="mt-4 text-sm text-text-2">How do you rate this word?</p>
      <div className="mt-2 flex items-start gap-2">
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

function ActivateCard({
  card,
  speechSupported,
}: {
  card: PracticeCard;
  speechSupported: boolean;
}) {
  const [writingInput, setWritingInput] = useState("");
  const [checkState, setCheckState] = useState<
    { status: "idle" } | { status: "checking" } | { status: "done"; result: MatchResult }
  >({ status: "idle" });

  async function handleCheck() {
    setCheckState({ status: "checking" });
    try {
      const result = await checkDefinitionMatch(card.id, writingInput);
      setCheckState({ status: "done", result });
    } catch {
      // A dropped connection while the check was in flight - the real
      // definition/example are already on the client (getPracticeQueue), so
      // this still reveals them below. Only the percentage is missing.
      setCheckState({
        status: "done",
        result: {
          status: "unavailable",
          message: "Couldn't check that. Check your connection and try again.",
        },
      });
    }
  }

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

      <label className="mt-4 block text-sm text-text-2" htmlFor="activate-input">
        Type the definition
      </label>
      <textarea
        id="activate-input"
        value={writingInput}
        onChange={(e) => setWritingInput(e.target.value)}
        rows={3}
        className="mt-1 w-full rounded-control border border-input-border bg-canvas p-3 text-text"
      />
      <button
        type="button"
        disabled={!writingInput.trim() || checkState.status === "checking"}
        onClick={handleCheck}
        className="mt-3 min-h-11 rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-40"
      >
        {checkState.status === "checking" ? "Checking..." : "Check"}
      </button>

      {checkState.status === "done" && (
        <div className="mt-4">
          {checkState.result.status === "ok" ? (
            <span
              className={`inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium ${BAND_STYLES[checkState.result.band]}`}
            >
              {checkState.result.percent}% match
            </span>
          ) : (
            <p className="text-sm text-text-3">{checkState.result.message}</p>
          )}
          <p className="mt-3 text-sm text-text-2">Definition</p>
          {/* break-words: these came from the student's own word list. */}
          <p className="break-words text-text">{card.definition}</p>
          {card.example && (
            <>
              <p className="mt-2 text-sm text-text-2">Example</p>
              <p className="break-words text-text">{card.example}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

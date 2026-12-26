"use client";

import { useRef, useState } from "react";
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
import { ChevronRightIcon } from "@/components/app/icons";
import { SpeakButton } from "./SpeakButton";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/translate";
import { AI_HELP_FOR_STUDENTS } from "@/lib/ai-switch";

const BAND_STYLES: Record<MatchBand, string> = {
  red: "text-red",
  yellow: "text-orange",
  green: "text-green",
};

// RATINGS THIS TAB HAS ALREADY SAVED: word id -> that card's next review time,
// in ms, as it stood when the student rated it.
//
// rateWord no longer revalidates (src/lib/vocabulary.ts says why), so nothing
// tells the browser that its copy of this page is out of date - and two copies
// outlive a rating. The tab strip prefetches Activate in full and Next reuses
// that for up to five minutes without asking the server, and Back restores the
// last render from memory. Either would deal the student the cards they have
// just rated, exactly as if the ratings had never saved.
//
// A rating always moves next_review_at forward. So a card whose next review is
// no later than the one it was rated from comes from a render older than the
// rating, and is dropped; a card the server sends AFTER the rating carries the
// new, later time (a "hard" word due again ten minutes on) and is kept. Both
// times are the server's own, so a phone with a wrong clock can neither hide
// nor resurrect a card.
//
// Module scope, so it outlives this component and lives exactly as long as the
// tab's JavaScript: a reload starts empty, and a reload is served fresh. It is
// only written from a save's success callback, which runs in the browser, so
// the server's copy of this module stays empty and hydration always matches.
const savedRatings = new Map<string, number>();

function rememberSavedRating(card: PracticeCard): void {
  savedRatings.set(card.id, Date.parse(card.nextReviewAt));
}

function notRatedSinceThisCopy(card: PracticeCard): boolean {
  const ratedFrom = savedRatings.get(card.id);
  return ratedFrom === undefined || Date.parse(card.nextReviewAt) > ratedFrom;
}

// A SECOND TAP ON THE SAME SPOT WOULD RATE THE NEXT WORD.
//
// The card now changes the instant a rating is pressed, so a frame later the
// button under the finger belongs to a different word. The old row's
// disabled-while-saving is what used to absorb a double tap; this does the same
// job without making every press wait for the network. Counted from the press
// that changed the card, and short enough that nobody has read the new word in
// time to mean a rating for it.
const DOUBLE_TAP_MS = 400;

type UnsavedRating = { card: PracticeCard; rating: Rating };

// Names the word, because with the deck moving on at once the failure arrives
// while the student is looking at a DIFFERENT card.
function unsavedSentence(unsaved: UnsavedRating[], t: T): string {
  const word = unsaved[0].card.word;
  const others = unsaved.length - 1;
  if (others === 0) {
    return t('Your rating for "{word}" did not save. Check your connection and try again.', { word });
  }
  return others === 1
    ? t('Your ratings for "{word}" and {n} more word did not save. Check your connection and try again.', { word, n: others })
    : t('Your ratings for "{word}" and {n} more words did not save. Check your connection and try again.', { word, n: others });
}

export function ActivateSession({ initialCards }: { initialCards: PracticeCard[] }) {
  const t = useT();
  const [cards, setCards] = useState(() => initialCards.filter(notRatedSinceThisCopy));
  const [index, setIndex] = useState(0);
  const [unsaved, setUnsaved] = useState<UnsavedRating[]>([]);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  // Saves still on the wire. Only shown on the "Session complete" screen,
  // where a student might otherwise close the app on a rating still leaving.
  const [saving, setSaving] = useState(0);
  const lastCardChange = useRef(-Infinity);
  // THE CARD WHOSE MEANING IS ON SCREEN. A rating is about how well the student
  // knew the word, so it has nothing to say before they have seen the meaning:
  // the three buttons come with it. It is a card's id and not a yes or no, so
  // that the next card starts closed by itself.
  const [answeredId, setAnsweredId] = useState<string | null>(null);

  const card = cards[index] as PracticeCard | undefined;
  const savingAfterDeck = !card && saving > 0;

  // The deck and the "Session complete" screen share the one return at the
  // bottom: the last card's rating now fails after that screen is already up,
  // so the screen needs the failure and its Try again too, and the
  // "Saving your ratings…" live region has to be the same element on both.

  // Going back to a card closes it again: its writing box starts empty too.
  function goNext() {
    setAnsweredId(null);
    setIndex((i) => Math.min(i + 1, cards.length - 1));
  }
  function goPrev() {
    setAnsweredId(null);
    setIndex((i) => Math.max(i - 1, 0));
  }

  function tooSoonAfterLastPress(): boolean {
    const now = performance.now();
    if (now - lastCardChange.current < DOUBLE_TAP_MS) return true;
    lastCardChange.current = now;
    return false;
  }

  // Sent the moment it is given (CLAUDE.md #5) - never deferred, never on
  // unmount. The handlers call this WITHOUT awaiting it, which is the whole
  // change: the deck moves first and the save runs behind it. Next queues
  // server actions one at a time, so a fast student's ratings leave in order,
  // and a navigation does not cancel the ones still queued.
  async function sendRating(rated: PracticeCard, rating: Rating) {
    setSaving((n) => n + 1);
    try {
      await rateWord(rated.id, rating);
      rememberSavedRating(rated);
      // A re-rate that saved clears an earlier failure for the same word.
      setUnsaved((prev) => prev.filter((u) => u.card.id !== rated.id));
    } catch {
      // A dropped connection or a lapsed session (tab backgrounded on a phone)
      // lands here. The deck has already moved on, so the failure is kept -
      // with the word and the rating - until it is sent again, rather than
      // lost silently. Nothing is remembered, so the card stays due.
      setUnsaved((prev) => [...prev.filter((u) => u.card.id !== rated.id), { card: rated, rating }]);
    } finally {
      setSaving((n) => n - 1);
    }
  }

  // If it fails, the card comes back at the END rather than where it was:
  // putting it back in place would swap out the card the student is reading
  // at that moment.
  async function sendArchive(removed: PracticeCard) {
    const wordId = removed.id;
    setSaving((n) => n + 1);
    try {
      await archiveWord(wordId);
    } catch {
      setCards((prev) => (prev.some((c) => c.id === wordId) ? prev : [...prev, removed]));
      setArchiveError(
        t('Couldn\'t remove "{word}" - it is back at the end of these cards. Check your connection and try again.', {
          word: removed.word,
        })
      );
    } finally {
      setSaving((n) => n - 1);
    }
  }

  function retryUnsaved() {
    const again = unsaved;
    setUnsaved([]);
    for (const u of again) void sendRating(u.card, u.rating);
  }

  // THE PRESS IS ANSWERED IN THIS FRAME. It used to await rateWord inside a
  // transition and only then move on, with all six controls disabled and faded
  // to 40% for the whole round trip (plus, until rateWord stopped
  // revalidating, a full re-render of this page). Twenty ratings were twenty
  // of those pauses. Now the next card is on screen before the save has left
  // the phone, and a failure is reported instead of being waited for.
  function handleRate(rating: Rating) {
    if (!card || tooSoonAfterLastPress()) return;
    const rated = card;
    setArchiveError(null);
    setIndex((i) => i + 1);
    void sendRating(rated, rating);
  }

  // Same shape: the card leaves at once and the archive goes in the
  // background (sendArchive puts it back if that fails).
  function handleNeverShowAgain() {
    if (!card || tooSoonAfterLastPress()) return;
    const removed = card;
    const newLength = cards.length - 1;
    const newIndex = Math.min(index, Math.max(newLength - 1, 0));
    setArchiveError(null);
    setCards((prev) => prev.filter((c) => c.id !== removed.id));
    setIndex(newIndex);
    void sendArchive(removed);
  }

  // role="alert" on the sentences themselves: they mount with their text
  // already in them, and a status region would not be read out on mount.
  const saveProblems = (
    <>
      {unsaved.length > 0 && (
        <div className="mt-3">
          <p role="alert" className="text-sm text-red">
            {unsavedSentence(unsaved, t)}
          </p>
          <button
            type="button"
            onClick={retryUnsaved}
            className="mt-2 min-h-11 min-w-11 rounded-control border border-input-border px-4 text-text hover:bg-lift"
          >
            {t("Try again")}
          </button>
        </div>
      )}
      {archiveError && (
        <p role="alert" className="mt-3 text-sm text-red">
          {archiveError}
        </p>
      )}
    </>
  );

  // ONE RETURN FOR THE DECK AND THE "SESSION COMPLETE" SCREEN. The root is the
  // same div on both, so React keeps its children in place - in particular
  // the "Saving your ratings…" region, which is why there is no early return.
  return (
    <div className={card ? undefined : "rounded-card bg-surface p-6 text-center"}>
      {card ? (
        <>
          {/* Announced, and it names the word - the same shape FlashcardSession
              already uses in this feature. Without it a screen-reader user got
              no signal at all when the card changed: the counter is the only
              thing on screen that says a new card has arrived. */}
          <p className="text-sm text-text-2" role="status" aria-live="polite">
            {t("Card {n} of {total}", { n: index + 1, total: cards.length })}
            <span className="sr-only">: {cards[index]?.word}</span>
          </p>

          {/* keyed by word id so the writing box resets cleanly on a new card */}
          <ActivateCard
            key={card.id}
            card={card}
            onAnswered={() => {
              // The buttons that just appeared may be under a finger that is
              // still tapping.
              lastCardChange.current = performance.now();
              setAnsweredId(card.id);
            }}
          />

          {answeredId === card.id && (
            <>
              <h2 className="mt-6 text-center text-text">{t("How well did you know it?")}</h2>
              {/* Never disabled by a save in flight - see handleRate. */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleRate("hard")}
                  className="min-h-13 rounded-control border border-red bg-red/10 px-2 font-medium text-text hover:bg-red/20"
                >
                  {t("Hard")}
                </button>
                <button
                  type="button"
                  onClick={() => handleRate("medium")}
                  className="min-h-13 rounded-control border border-orange bg-orange/10 px-2 font-medium text-text hover:bg-orange/20"
                >
                  {t("Medium")}
                </button>
                <button
                  type="button"
                  onClick={() => handleRate("easy")}
                  className="min-h-13 rounded-control border border-green bg-green/10 px-2 font-medium text-text hover:bg-green/20"
                >
                  {t("Easy")}
                </button>
              </div>
            </>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label={t("Previous")}
              onClick={goPrev}
              disabled={index === 0}
              className="flex h-11 w-11 flex-none items-center justify-center rounded-control border border-input-border text-text enabled:hover:bg-lift disabled:opacity-40"
            >
              <ChevronRightIcon className="h-5 w-5 rotate-180" />
            </button>

            <button
              type="button"
              onClick={handleNeverShowAgain}
              className="min-h-11 rounded-control px-3 text-text-2 hover:bg-lift hover:text-text"
            >
              {t("Never show again")}
            </button>

            <button
              type="button"
              aria-label={t("Next")}
              onClick={goNext}
              disabled={index === cards.length - 1}
              className="flex h-11 w-11 flex-none items-center justify-center rounded-control border border-input-border text-text enabled:hover:bg-lift disabled:opacity-40"
            >
              <ChevronRightIcon className="h-5 w-5" />
            </button>
          </div>
        </>
      ) : (
        <h2 className="font-heading text-lg font-semibold text-text">{t("Session complete.")}</h2>
      )}

      {/* On the page from the first card, empty, and given its words only
          when the deck runs out with a save still leaving. A status region is
          read out when its text CHANGES, not when it mounts already holding
          it - and the last rating swaps the deck for the complete screen and
          starts its save in the same press, so a region that only the
          complete screen draws would mount already saying this, and a screen
          reader would never read it. No margin while empty, so it takes no
          room under the rating row. */}
      <p role="status" className={savingAfterDeck ? "mt-2 text-sm text-text-2" : undefined}>
        {savingAfterDeck ? t("Saving your ratings…") : null}
      </p>

      {/* BELOW the rating row, never above it. A failed save arrives at a
          moment nobody chose, often while the student is reaching for the
          next card's rating; drawn above the row, it would push Hard, Medium
          and Easy down under that finger. */}
      {saveProblems}

      {!card && (
        <Link
          href="/app/vocabulary/my-words"
          className="mt-4 inline-flex min-h-11 items-center rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110"
        >
          {t("Back to My library")}
        </Link>
      )}
    </div>
  );
}

function ActivateCard({ card, onAnswered }: { card: PracticeCard; onAnswered: () => void }) {
  const t = useT();
  const [writingInput, setWritingInput] = useState("");
  // "done" without a result is a student who asked to see the meaning. "wait"
  // is a check that will go through in a moment: the meaning stays closed until
  // then, because a score given after reading it says nothing about memory.
  const [checkState, setCheckState] = useState<
    | { status: "idle" }
    | { status: "checking" }
    | { status: "wait"; message: string }
    | { status: "done"; result: MatchResult | null }
  >({ status: "idle" });
  const result = checkState.status === "done" ? checkState.result : null;
  const canCheck = checkState.status !== "done";

  // The student may have pressed "Show the answer" while the check was out.
  // What is open stays open.
  function waitAMoment(message: string) {
    setCheckState((prev) => (prev.status === "done" ? prev : { status: "wait", message }));
  }

  async function handleCheck() {
    setCheckState({ status: "checking" });
    try {
      const result = await checkDefinitionMatch(card.id, writingInput);
      if (result.status === "unavailable" && result.again) {
        waitAMoment(t(result.message));
        return;
      }
      setCheckState({ status: "done", result });
    } catch {
      waitAMoment(t("Couldn't check that. Check your connection and try again."));
      return;
    }
    onAnswered();
  }

  function handleShow() {
    setCheckState({ status: "done", result: null });
    onAnswered();
  }

  return (
    <div className="mt-3 rounded-card bg-surface p-4 sm:p-6">
      <div className="flex min-h-11 items-center gap-2">
        <h2 className="min-w-0 font-heading text-2xl font-semibold break-words text-text">{card.word}</h2>
        <SpeakButton label={t("Pronounce word")} text={card.word} />
      </div>

      <label className="mt-3 block text-text-2" htmlFor="activate-input">
        {t("What does it mean?")}
      </label>
      <textarea
        id="activate-input"
        value={writingInput}
        onChange={(e) => setWritingInput(e.target.value)}
        rows={3}
        className="mt-1 w-full rounded-control border border-input-border bg-canvas p-3 text-text"
      />
      {canCheck && (
        <div className="mt-3 flex flex-wrap gap-2">
          {/* The AI match score is hidden from students for now (see
              ai-switch.ts). Without it, the student writes the meaning and
              compares it with the real one. */}
          {AI_HELP_FOR_STUDENTS && (
            <button
              type="button"
              disabled={!writingInput.trim() || checkState.status === "checking"}
              onClick={handleCheck}
              className="min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent enabled:hover:brightness-110 disabled:opacity-40"
            >
              {checkState.status === "checking" ? t("Checking…") : t("Check")}
            </button>
          )}
          <button
            type="button"
            onClick={handleShow}
            className={
              AI_HELP_FOR_STUDENTS
                ? "min-h-11 rounded-control border border-input-border px-4 text-text hover:bg-lift"
                : "min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110"
            }
          >
            {t("Show the answer")}
          </button>
        </div>
      )}

      {/* On the page from the start, so that what appears in it is read out. */}
      <div aria-live="polite">
        {checkState.status === "wait" && <p className="mt-3 text-text-2">{checkState.message}</p>}
        {checkState.status === "done" && (
          <div className="mt-4 border-t border-divider pt-4">
            {result?.status === "ok" && (
              <p className={`mb-3 font-heading text-lg font-semibold ${BAND_STYLES[result.band]}`}>
                {t("{percent}% match", { percent: result.percent })}
              </p>
            )}
            {result?.status === "unavailable" && <p className="mb-3 text-text-2">{t(result.message)}</p>}
            {/* break-words: these came from the student's own word list. */}
            <p className="break-words text-text">{card.definition}</p>
            {card.example && <p className="mt-2 text-text-2 italic break-words">{card.example}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRightIcon } from "@/components/app/icons";
import { SpeakButton } from "@/components/vocabulary/SpeakButton";
import type { BookWord, StoryPiece } from "@/lib/book-words";

// ONE STOP OF THE VOCABOOK: the story, the 25 words, then the test.
//
// The three are the order the printed chapter teaches in, and the tabs keep
// each one a single screen on a phone. The story's words are buttons: a tap
// opens the word's Uzbek meaning in a sheet at the bottom, so the student never
// loses their place in the story. The words are cards that turn over. The test
// is the book's ten questions on the question screen every book uses.
//
// The words are the book's, so they are in Uzbek like the printed page.

type Tab = "story" | "words" | "test";

export type ChapterTest = {
  total: number;
  done: number;
  right: number;
  href: string;
};

export function WordChapter({
  words,
  story,
  test,
}: {
  words: BookWord[];
  story: StoryPiece[][];
  test: ChapterTest;
}) {
  const [tab, setTab] = useState<Tab>(test.done > 0 ? "test" : "story");
  const tabs: { id: Tab; label: string }[] = [
    { id: "story", label: "Hikoya" },
    { id: "words", label: `${words.length} ta so‘z` },
    { id: "test", label: `Test · ${test.total}` },
  ];

  return (
    <div lang="uz" className="mt-6">
      <div role="tablist" aria-label="Bob qismlari" className="grid grid-cols-3 gap-1 rounded-control bg-book-ink p-1">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`stop-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`stop-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`flex min-h-12 items-center justify-center gap-1.5 rounded-[9px] px-2 text-sm font-semibold transition-colors ${
              tab === t.id ? "bg-book text-book-bar-ink" : "text-white/80 hover:bg-white/10"
            }`}
          >
            <span aria-hidden="true" className="font-mono text-xs opacity-70">
              {i + 1}
            </span>
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`stop-panel-${tab}`} aria-labelledby={`stop-tab-${tab}`} className="mt-5">
        {tab === "story" && <Story story={story} words={words} onDone={() => setTab("words")} />}
        {tab === "words" && <Deck words={words} onDone={() => setTab("test")} />}
        {tab === "test" && <Test test={test} />}
      </div>
    </div>
  );
}

function Story({ story, words, onDone }: { story: StoryPiece[][]; words: BookWord[]; onDone: () => void }) {
  const [open, setOpen] = useState<BookWord | null>(null);
  const byNumber = new Map(words.map((w) => [w.n, w]));

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <>
      <p className="text-sm text-text-2">Belgilangan so‘zga bosing: ma’nosi pastda ochiladi.</p>
      <article lang="en" className="mt-3 rounded-card bg-surface px-5 py-5 text-[17px] leading-[1.85] text-text sm:px-7">
        {story.map((paragraph, p) => (
          <p key={p} className={p > 0 ? "mt-4" : undefined}>
            {paragraph.map((piece, k) => {
              if (typeof piece === "string") return <span key={k}>{piece}</span>;
              const word = byNumber.get(piece[1]);
              if (!word) return <span key={k}>{piece[0]}</span>;
              const active = open?.n === word.n;
              return (
                <button
                  key={k}
                  type="button"
                  aria-expanded={active}
                  onClick={() => setOpen(active ? null : word)}
                  className={`rounded-[5px] px-0.5 font-semibold underline decoration-book decoration-2 underline-offset-[5px] transition-colors ${
                    active ? "bg-book text-book-bar-ink" : "bg-book/15 text-text hover:bg-book/30"
                  }`}
                >
                  {piece[0]}
                </button>
              );
            })}
          </p>
        ))}
      </article>
      <button
        type="button"
        onClick={onDone}
        className="mt-5 flex min-h-13 w-full items-center justify-center gap-2 rounded-control bg-book-ink px-5 font-semibold text-white hover:brightness-125"
      >
        So‘zlarni o‘rganish
        <ChevronRightIcon className="h-5 w-5" />
      </button>

      {/* The word's sheet: at the bottom, above the phone's menu bar. */}
      <div aria-live="polite">
        {open && (
          <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-lg rounded-card bg-book-ink p-5 text-white shadow-[0_24px_48px_-16px_rgba(0,0,0,0.7)] md:bottom-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[12px] tracking-[0.14em] text-book uppercase">{open.pos}</p>
                <p lang="en" className="mt-1 font-heading text-2xl font-bold break-words">
                  {open.word}
                </p>
              </div>
              <SpeakButton label="So‘zni tinglash" text={open.word} />
              <button
                type="button"
                onClick={() => setOpen(null)}
                aria-label="Yopish"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-2xl text-white/80 hover:bg-white/10"
              >
                ×
              </button>
            </div>
            <p className="mt-3 text-xl font-semibold text-book-cream">{open.uz}</p>
            <p className="mt-1 text-white/85">{open.meaning}</p>
            <p lang="en" className="mt-3 border-l-2 border-book pl-3 text-white/80 italic">
              {open.example}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function Deck({ words, onDone }: { words: BookWord[]; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [turned, setTurned] = useState(false);
  const word = words[index];
  const last = index === words.length - 1;

  const go = (to: number) => {
    setTurned(false);
    setIndex(Math.max(0, Math.min(words.length - 1, to)));
  };

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea")) return;
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  if (!word) return null;
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="font-mono text-sm text-text-2 tabular-nums">
          {index + 1} / {words.length}
          <span className="sr-only">: {word.word}</span>
        </p>
        <div aria-hidden="true" className="flex flex-1 justify-end gap-[3px]">
          {words.map((w, i) => (
            <span key={w.n} className={`h-1.5 max-w-3 flex-1 rounded-full ${i <= index ? "bg-book" : "bg-divider"}`} />
          ))}
        </div>
      </div>

      {/* Both faces are in the page: the back is hidden from the eye, not
          from the code, so turning over is instant. */}
      <div className="mt-3 [perspective:1200px]">
        <div
          className={`relative min-h-[20rem] [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-500 ${
            turned ? "[transform:rotateY(180deg)]" : ""
          }`}
        >
          <Face hidden={turned}>
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <p className="font-mono text-[12px] tracking-[0.16em] text-book-deep uppercase">{word.pos}</p>
              <p lang="en" className="mt-2 font-heading text-4xl leading-tight font-bold break-words text-text">
                {word.word}
              </p>
              <div className="mt-3">
                <SpeakButton label="So‘zni tinglash" text={word.word} />
              </div>
            </div>
            <TurnButton onClick={() => setTurned(true)} label="Ma’nosini ko‘rish" />
          </Face>
          <Face hidden={!turned} back>
            <div className="flex flex-1 flex-col justify-center">
              <p lang="en" className="font-heading text-lg font-bold text-text-2">
                {word.word}
              </p>
              <p className="mt-1 font-heading text-2xl leading-tight font-bold break-words text-book-deep sm:text-3xl">{word.uz}</p>
              <p className="mt-2 text-text">{word.meaning}</p>
              <p lang="en" className="mt-4 border-l-4 border-book bg-book-note px-3 py-2 text-book-brown italic">
                {word.example}
              </p>
              {(word.synonym || word.antonym) && (
                <p lang="en" className="mt-3 flex flex-wrap gap-2 text-sm">
                  {word.synonym && (
                    <span className="rounded-[6px] bg-green/15 px-2.5 py-1 text-text">= {word.synonym}</span>
                  )}
                  {word.antonym && (
                    <span className="rounded-[6px] bg-red/12 px-2.5 py-1 text-text">≠ {word.antonym}</span>
                  )}
                </p>
              )}
            </div>
            <TurnButton onClick={() => setTurned(false)} label="So‘zga qaytish" />
          </Face>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[3rem_1fr] gap-3">
        <button
          type="button"
          aria-label="Oldingi so‘z"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          className="flex min-h-13 items-center justify-center rounded-control border border-divider text-text enabled:hover:bg-lift disabled:opacity-40"
        >
          <ChevronRightIcon className="h-5 w-5 rotate-180" />
        </button>
        {last ? (
          <button
            type="button"
            onClick={onDone}
            className="flex min-h-13 items-center justify-center gap-2 rounded-control bg-book-ink px-5 font-semibold text-white hover:brightness-125"
          >
            Testga o‘tish
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go(index + 1)}
            className="flex min-h-13 items-center justify-center gap-2 rounded-control bg-book-ink px-5 font-semibold text-white hover:brightness-125"
          >
            Keyingi so‘z
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      <details className="mt-6 rounded-card bg-surface">
        <summary className="min-h-12 cursor-pointer list-none px-4 py-3 font-semibold text-text">
          Barcha {words.length} ta so‘z
        </summary>
        <ol className="divide-y divide-divider border-t border-divider">
          {words.map((w, i) => (
            <li key={w.n}>
              <button
                type="button"
                onClick={() => go(i)}
                className="flex min-h-12 w-full items-baseline gap-3 px-4 py-2 text-left hover:bg-book/10"
              >
                <span className="w-6 shrink-0 font-mono text-sm text-book-deep tabular-nums">{w.n}</span>
                <span lang="en" className="font-semibold text-text">
                  {w.word}
                </span>
                <span className="min-w-0 flex-1 truncate text-right text-text-2">{w.uz}</span>
              </button>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

function Face({ hidden, back = false, children }: { hidden: boolean; back?: boolean; children: React.ReactNode }) {
  return (
    <div
      aria-hidden={hidden}
      inert={hidden}
      className={`absolute inset-0 flex flex-col rounded-card border border-divider bg-surface p-5 shadow-[0_14px_30px_-18px_rgba(27,26,34,0.45)] [backface-visibility:hidden] ${
        back ? "[transform:rotateY(180deg)]" : ""
      }`}
    >
      {children}
    </div>
  );
}

function TurnButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-4 flex min-h-12 w-full items-center justify-center rounded-control border border-book text-sm font-semibold text-book-deep hover:bg-book/10"
    >
      {label}
    </button>
  );
}

function Test({ test }: { test: ChapterTest }) {
  const finished = test.total > 0 && test.done >= test.total;
  return (
    <div className="rounded-card bg-book-ink p-5 text-white">
      <p className="font-mono text-[12px] tracking-[0.16em] text-book uppercase">Bekat testi</p>
      <h2 className="mt-2 font-heading text-2xl leading-tight font-bold">
        {finished ? `${test.total} tadan ${test.right} tasi to‘g‘ri` : `${test.total} ta savol, hikoya asosida`}
      </h2>
      <p className="mt-2 text-white/80">
        {finished
          ? "Bu bekat bosib o‘tildi. Xohlasangiz, testni qayta ishlab ko‘ring."
          : "Har bir javob darhol tekshiriladi. Hamma savolga javob bersangiz, keyingi bekat ochiladi."}
      </p>
      {test.done > 0 && !finished && (
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-book" style={{ width: `${(test.done / test.total) * 100}%` }} />
        </div>
      )}
      <Link
        href={test.href}
        className="mt-5 flex min-h-13 items-center justify-center gap-2 rounded-control bg-book px-5 font-semibold text-book-bar-ink hover:brightness-110"
      >
        {finished ? "Testni qayta ishlash" : test.done > 0 ? `${test.done + 1}-savoldan davom etish` : "Testni boshlash"}
        <ChevronRightIcon className="h-5 w-5" />
      </Link>
    </div>
  );
}

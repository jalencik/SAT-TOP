"use client";

import { useState } from "react";
import { ClimbScene } from "@/components/climb/ClimbScene";
import { ClimberFigure } from "@/components/climb/ClimberFigure";
import { Section, SectionTitle } from "@/components/landing/Section";
import { StartLink } from "@/components/landing/StartLink";
import { LEVEL_QUESTIONS, levelCookieString, levelLine, levelResult } from "@/lib/level-check";
import { tashkentToday } from "@/lib/study-plan";
import { uzNumber } from "@/lib/uz-words";

// Every word on the card, in English for / and in Uzbek for /uz. The five
// questions stay English in both, as the SAT is (lib/i18n/GLOSSARY.md).
const WORDS = {
  en: {
    titleA: "Where are you on the ",
    titleB: "mountain",
    titleC: "?",
    intro: "Five questions, about a minute, no sign-up. We made these five ourselves for this page.",
    question: (n: number, total: number) => `Question ${n} of ${total}`,
    right: "Right. ",
    wrong: "Not this time. ",
    next: "Next",
    see: "See where I am",
    count: (c: number, t: number) => `${c} of ${t} right`,
    about: "About ",
    note: "A rough first guess from five questions. A full mock test gives you a real estimate, with both sections.",
    start: "Take a free mock test",
    again: "Try again",
    num: (n: number) => n.toLocaleString("en-US"),
  },
  uz: {
    titleA: "Darajangizni ",
    titleB: "1 daqiqada",
    titleC: " bilib oling",
    intro: "5 ta savol, ro'yxatdan o'tmasdan. Bu savollarni shu sahifa uchun o'zimiz tuzdik.",
    question: (n: number, total: number) => `Savol ${n}/${total}`,
    right: "To'g'ri. ",
    wrong: "Xato. ",
    next: "Keyingi",
    see: "Natijani ko'rish",
    count: (c: number, t: number) => `${c}/${t} to'g'ri`,
    about: "Taxminan ",
    note: "Bu 5 ta savol bo'yicha taxminiy ball. Aniq natijani to'liq mock test ko'rsatadi.",
    start: "Bepul mock testni boshlash",
    again: "Qayta urinish",
    num: uzNumber,
  },
};

// THE ONE-MINUTE LEVEL CHECK (the owner, Jan 2 2027): five questions right on
// the landing page, no sign-up, and at the end the student sees where they
// stand as a place on the mountain. The questions, the scoring and why the
// result is only a rough guess are in lib/level-check.ts.
//
// The climber reacts: a step up on a right answer, a hold on the rope on a
// wrong one, a cheer at the end if they reached the ridge or higher.

export function LevelCheck({ lang = "en" }: { lang?: "en" | "uz" }) {
  const w = WORDS[lang];
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<(number | null)[]>(() => LEVEL_QUESTIONS.map(() => null));
  const [done, setDone] = useState(false);

  const q = LEVEL_QUESTIONS[index];
  const picked = picks[index];
  const answered = picked !== null;
  const right = answered && picked === q.answer;
  const last = index === LEVEL_QUESTIONS.length - 1;

  function pick(choice: number) {
    if (answered) return;
    setPicks((p) => p.map((v, i) => (i === index ? choice : v)));
  }

  function next() {
    if (last) {
      // Kept for the personal plan inside the app (see LEVEL_COOKIE).
      document.cookie = levelCookieString(levelResult(picks).score, tashkentToday());
      setDone(true);
    } else setIndex((i) => i + 1);
  }

  function again() {
    setPicks(LEVEL_QUESTIONS.map(() => null));
    setIndex(0);
    setDone(false);
  }

  const result = levelResult(picks);

  return (
    <Section id="level-check">
      <div data-reveal-item="">
        <SectionTitle>
          {w.titleA}
          <span className="text-blue">{w.titleB}</span>
          {w.titleC}
        </SectionTitle>
        <p className="mt-3 max-w-2xl text-base text-text-2 sm:text-lg">
          {w.intro}
        </p>
      </div>

      <div data-reveal-item="80" className="mt-8 overflow-hidden rounded-card bg-surface">
        {done ? (
          <div className="grid md:grid-cols-[1.1fr_1fr]">
            <div className="relative aspect-[4/3] md:aspect-auto md:min-h-[22rem]">
              <ClimbScene
                stage={result.stage}
                height={result.height}
                alive
                pose={result.stage === "ridge" || result.stage === "summit" ? "cheer" : "wave"}
                viewBox="470 0 900 720"
                fit="xMidYMax slice"
                className="absolute inset-0 h-full w-full"
              />
            </div>
            <div className="flex flex-col justify-center gap-4 p-5 sm:p-8" aria-live="polite">
              <p className="text-sm font-medium text-text-2">
                {w.count(result.correct, result.total)}
              </p>
              <p className="font-heading text-3xl leading-tight font-semibold text-text sm:text-4xl">
                {w.about}
                <span className="whitespace-nowrap">
                  {w.num(result.low)}–{w.num(result.high)}
                </span>
              </p>
              <p className="text-base text-text-2 sm:text-lg">{levelLine(result, lang)}</p>
              <p className="text-sm text-text-3">{w.note}</p>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
                <StartLink>{w.start}</StartLink>
                <button
                  type="button"
                  onClick={again}
                  className="min-h-12 rounded-control px-5 font-semibold whitespace-nowrap text-blue transition-colors hover:bg-lift"
                >
                  {w.again}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-8">
            <div className="flex items-center gap-4">
              <ClimberFigure
                pose={!answered ? "stand" : right ? "step" : "hold"}
                className="h-20 w-20 shrink-0 sm:h-24 sm:w-24"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-text-2">
                  {w.question(index + 1, LEVEL_QUESTIONS.length)} ·{" "}
                  <span className={q.subject === "Math" ? "text-math" : "text-rw"}>{q.subject}</span>
                </p>
                <ol className="mt-2 flex gap-1.5" aria-hidden="true">
                  {LEVEL_QUESTIONS.map((item, i) => (
                    <li
                      key={item.id}
                      className={`h-1.5 flex-1 rounded-full ${
                        i < index || (i === index && answered)
                          ? picks[i] === item.answer
                            ? "bg-green"
                            : "bg-red"
                          : i === index
                            ? "bg-blue"
                            : "bg-lift"
                      }`}
                    />
                  ))}
                </ol>
              </div>
            </div>

            <p className="mt-6 max-w-3xl text-lg leading-relaxed text-text">{q.prompt}</p>

            <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
              {q.choices.map((choice, i) => {
                const look = !answered
                  ? "border-transparent bg-choice hover:bg-lift"
                  : i === q.answer
                    ? "border-green bg-green/15"
                    : i === picked
                      ? "border-red bg-red/15"
                      : "border-transparent bg-choice opacity-60";
                return (
                  <li key={choice}>
                    <button
                      type="button"
                      onClick={() => pick(i)}
                      disabled={answered}
                      aria-pressed={picked === i}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-choice border px-3 py-2.5 text-left text-text transition-colors ${look}`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-canvas font-semibold text-blue">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="min-w-0 flex-1">{choice}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {answered && (
              <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
                <p className="text-base text-text-2">
                  <span className={`font-semibold ${right ? "text-green" : "text-red"}`}>
                    {right ? w.right : w.wrong}
                  </span>
                  {lang === "uz" ? q.whyUz : q.why}
                </p>
                <button
                  type="button"
                  onClick={next}
                  className="min-h-12 shrink-0 rounded-control bg-blue-button px-6 font-semibold text-on-accent hover:brightness-110"
                >
                  {last ? w.see : w.next}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Section>
  );
}

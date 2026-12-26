"use client";

import { useMemo, useState } from "react";
import { needsWholeRationale, parseRationale, startsMidSentence } from "@/lib/rationale-parse";
import type { QuestionData } from "@/lib/practice-session";
import { useT } from "@/lib/i18n/client";

// THE OFFICIAL EXPLANATION OF ONE QUESTION, LAID OUT.
//
// Practice shows it in a panel beside the question (ExplanationPanel.tsx), the
// mock review under it. Every word is College Board's own: parseRationale only
// cuts the text into the method and one reason per choice, and where it cannot,
// the text is printed whole.

// The parser hands over slices of sentences, so a reason can begin in the
// middle of one. The capital is only drawn; the words stay letter for letter.
export const capital = (html: string) => (startsMidSentence(html) ? "first-letter:uppercase" : "");

export function OfficialExplanation({
  question,
  selectedChoice,
  communityStats,
}: {
  question: Pick<QuestionData, "rationaleHtml" | "correctAnswer" | "choices" | "stemHtml">;
  selectedChoice: string | null;
  // How many of every hundred students chose each answer. Null until about 30
  // of them have, because a share of six people says nothing.
  communityStats?: { choice: string; percent: number }[] | null;
}) {
  const t = useT();
  // Opens on the choice the student actually picked - the one they want
  // explained - and on the correct answer when they got it right or skipped.
  const [option, setOption] = useState<string>(selectedChoice ?? question.correctAnswer);

  const parsed = useMemo(
    () =>
      parseRationale({
        rationaleHtml: question.rationaleHtml,
        correctAnswer: question.correctAnswer,
        choiceLabels: question.choices?.map((c) => c.label) ?? [],
        stemHtml: question.stemHtml,
      }),
    [question]
  );

  const active = parsed.choices.find((c) => c.label === option);
  const activeChoiceHtml = question.choices?.find((c) => c.label === option)?.html ?? null;
  const chosenBy = communityStats?.find((stat) => stat.choice === option)?.percent;

  // WHAT STILL HAS TO BE PRINTED WHOLE, AND WHAT ALREADY IS ON SCREEN.
  //
  // This block used to be one ternary on `parsed.steps.length > 0`, which meant
  // 449 questions - the ones whose working is a single sentence, below the
  // parser's floor for numbering - printed the ENTIRE rationale underneath a
  // card that had just shown that same sentence. On a 375px phone that doubled
  // the sheet. needsWholeRationale answers the question the ternary was really
  // asking: is anything else on this panel carrying the official text?
  const showWholeRationale = question.rationaleHtml !== "" && needsWholeRationale(parsed);

  // The correct answer's working when it is too short to be numbered steps.
  // Still a slice of the official rationale, never a rewrite.
  const shortWorkingHtml =
    parsed.parsed && parsed.steps.length === 0
      ? parsed.choices.find((c) => c.isCorrect)?.reasonHtml ?? null
      : null;

  return (
    <>
      {/* THE METHOD COMES FIRST, the answer after it. A student who got
          this wrong needs the way to solve it, and a panel that opened
          on the four letters taught them which one to press.

          Numbered, because the order is the whole point of steps. */}
      {parsed.steps.length > 0 && (
        <section>
          <h3 className="font-heading text-base font-semibold text-text">{t("How to solve it")}</h3>
          <ol className="mt-4 flex flex-col gap-5">
            {parsed.steps.map((step) => (
              <li key={step.number} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lift text-sm font-semibold text-text"
                >
                  {step.number}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium text-text">{t(step.title)}</p>
                  <div
                    className={`prose-question mt-1 text-base leading-relaxed text-text-2 ${capital(step.bodyHtml)}`}
                    dangerouslySetInnerHTML={{ __html: step.bodyHtml }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* A method of one sentence is a paragraph, not a list of steps. */}
      {shortWorkingHtml && (
        <section>
          <h3 className="font-heading text-base font-semibold text-text">
            {t("Why {answer} is right", { answer: question.correctAnswer })}
          </h3>
          <div
            className={`prose-question mt-2 text-base leading-relaxed text-text-2 ${capital(shortWorkingHtml)}`}
            dangerouslySetInnerHTML={{ __html: shortWorkingHtml }}
          />
        </section>
      )}

      {/* The rationale had a shape this parser does not know, or it named
          a letter the answer key does not - either way the official text
          is shown whole, which is what it always was. */}
      {showWholeRationale && (
        <section>
          {parsed.letterMismatch && (
            // TWO QUESTIONS IN THE BANK. Their rationale opens "Choice D
            // is correct" over an answer key of A. The key is right and
            // so is the reasoning; the letters are left from an older
            // order of the choices. The official text still prints in
            // full, and this says first which half to believe.
            <div className="mb-4 rounded-control bg-orange/10 p-3">
              <p className="font-medium text-orange">{t("About the letters below")}</p>
              <p className="mt-1 text-sm text-text-2">
                {t(
                  "This explanation names the choices in a different order, so its letters do not match this question. The correct answer here is {answer}. Follow its reasoning, not its letters.",
                  { answer: question.correctAnswer }
                )}
              </p>
            </div>
          )}
          <h3 className="font-heading text-base font-semibold text-text">{t("Official explanation")}</h3>
          <div
            className="prose-question mt-2 text-base leading-relaxed text-text-2"
            dangerouslySetInnerHTML={{ __html: question.rationaleHtml }}
          />
        </section>
      )}

      {/* AFTER IT, THE FOUR CHOICES. It opens on the student's own. */}
      {parsed.parsed && active && question.choices && question.choices.length > 0 && (
        <section className="border-t border-divider pt-6">
          <h3 className="font-heading text-base font-semibold text-text">{t("The choices")}</h3>
          <div
            // A GROUP OF TOGGLES, NOT TABS. These declared role="tablist"
            // with no panel to control and no arrow keys, so a screen
            // reader announced "tab, 1 of 4" and Left and Right did
            // nothing.
            role="group"
            aria-label={t("Answer choices")}
            className="mt-3 flex gap-2"
          >
            {question.choices.map((choice) => {
              const isOn = choice.label === option;
              const isRight = choice.label === question.correctAnswer;
              return (
                <button
                  key={choice.label}
                  type="button"
                  aria-pressed={isOn}
                  onClick={() => setOption(choice.label)}
                  className={`flex min-h-11 flex-1 items-center justify-center rounded-control border text-base font-medium ${
                    isOn
                      ? isRight
                        ? "border-green bg-green/12 text-green"
                        : "border-red bg-red/12 text-red"
                      : "border-divider text-text-2 hover:border-input-border hover:text-text"
                  }`}
                >
                  <span className="sr-only">{t("Choice")} </span>
                  {choice.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <p className={`font-medium ${active.isCorrect ? "text-green" : "text-red"}`}>
              {active.isCorrect ? t("Correct answer") : t("Why this answer is wrong")}
            </p>
            {activeChoiceHtml && (
              <div
                // Struck through only when it is wrong. Crossing out the
                // right answer would be its own kind of lie.
                className={`prose-question mt-2 text-base ${
                  active.isCorrect ? "text-text" : "text-text-2 line-through decoration-red/70"
                }`}
                dangerouslySetInnerHTML={{ __html: activeChoiceHtml }}
              />
            )}
            {/* The right choice needs no reason here: all of it is above. */}
            {!active.isCorrect &&
              (active.reasonHtml ? (
                <div
                  className={`prose-question mt-2 text-base leading-relaxed text-text-2 ${capital(active.reasonHtml)}`}
                  dangerouslySetInnerHTML={{ __html: active.reasonHtml }}
                />
              ) : (
                <p className="mt-2 text-base text-text-2">
                  {t(
                    "The official explanation does not give a separate reason for this choice. The explanation above shows why {answer} is right.",
                    { answer: question.correctAnswer }
                  )}
                </p>
              ))}
            {chosenBy !== undefined && (
              <p className="mt-2 text-sm text-text-3">{t("{percent}% of students chose this.", { percent: chosenBy })}</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}

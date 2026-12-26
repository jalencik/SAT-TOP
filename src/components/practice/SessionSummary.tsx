"use client";

import Link, { useLinkStatus } from "next/link";
import { ResultHeader } from "@/components/climb/ResultHeader";
import { BACK_BUTTON, BottomBar, MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { ArrowRightIcon } from "@/components/app/icons";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/locale";
import type { T } from "@/lib/i18n/translate";

export type SessionResult = {
  questionId: string;
  skill: string;
  correct: boolean;
  seconds: number;
};

// Honest first, warm second. A student who got 4 of 10 is told what to do
// next, not that they are amazing: praise that is not true is the fastest way
// to stop being believed.
function headlineFor(t: T, accuracy: number, answered: number): { title: string; line: string } {
  if (answered === 0) {
    return { title: t("Set ended"), line: t("You did not answer anything this time. Come back when you are ready.") };
  }
  // Under five answers there is no verdict to give, only the fact (Dec 26
  // audit, F-054: one right answer earned "Outstanding").
  if (answered < 5) {
    return {
      title: answered === 1 ? t("1 question answered") : t("{n} questions answered", { n: answered }),
      line: t("Answer five or more in a set for a fuller picture of where you stand."),
    };
  }
  if (accuracy >= 90) return { title: t("Outstanding"), line: t("This is the level that moves your score.") };
  if (accuracy >= 75) return { title: t("Strong set"), line: t("Fix the few misses below and this becomes automatic.") };
  if (accuracy >= 50) return { title: t("Good work"), line: t("The skills below are where your next points are.") };
  return {
    title: t("A tough set"),
    line: t("Low scores on new material are normal. The questions you missed are worth the most to you now."),
  };
}

// Units only, no words to look up, so written per language here: a "{s}s"
// line in the dictionary would match every English line that ends in s.
function formatDuration(locale: Locale, totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (locale === "uz") return m === 0 ? `${s} s` : `${m} daq ${s} s`;
  return m === 0 ? `${s}s` : `${m}m ${s}s`;
}

// "4 of 10" as a number pair: "4 / 10" in Uzbek. Not a "{a} of {b}" line in
// the dictionary, which would match any English line with " of " in it.
function outOf(locale: Locale, part: number, whole: number): string {
  return locale === "uz" ? `${part} / ${whole}` : `${part} of ${whole}`;
}

export function SessionSummary({
  results,
  totalQuestions,
  returnHref,
  onPracticeAgain,
  continueHref = null,
  continueNote,
  reusingAnswered = false,
  remainingUnseen = 0,
  poolIsUnseen = true,
  checkpointSaved,
  totalSeconds: clockSeconds,
}: {
  results: SessionResult[];
  totalQuestions: number;
  returnHref: string;
  onPracticeAgain: () => void;
  // Null when this screen is reached from Saved or Mistakes, where there is
  // no next set to draw.
  continueHref?: string | null;
  // What the next set is, when the caller knows it by name ("Questions 26 to
  // 50"). Without it the line is worked out from the pool.
  continueNote?: string;
  reusingAnswered?: boolean;
  // Size of the unseen pool when this set was drawn, so Continue can say what
  // is genuinely left rather than implying an endless supply.
  remainingUnseen?: number;
  poolIsUnseen?: boolean;
  // Endless only: whether THIS batch was just written to practice_checkpoints.
  checkpointSaved?: boolean;
  /** The set's own clock at Finish, when the screen kept one. */
  totalSeconds?: number;
}) {
  const t = useT();
  const locale = useLocale();
  const answered = results.length;
  const correct = results.filter((r) => r.correct).length;
  const accuracy = answered === 0 ? 0 : Math.round((correct / answered) * 100);
  // The set's own clock when the screen has one (Dec 26 audit, F-055: the
  // header said 9:14 and the summary said 27s); otherwise the time on the
  // answered questions added up.
  const totalSeconds = clockSeconds ?? results.reduce((sum, r) => sum + r.seconds, 0);
  const { title, line } = headlineFor(t, accuracy, answered);

  const bySkill = new Map<string, { total: number; wrong: number }>();
  for (const r of results) {
    const stat = bySkill.get(r.skill) ?? { total: 0, wrong: 0 };
    stat.total++;
    if (!r.correct) stat.wrong++;
    bySkill.set(r.skill, stat);
  }
  const weak = [...bySkill]
    .filter(([, s]) => s.wrong > 0)
    .sort((a, b) => b[1].wrong - a[1].wrong)
    .slice(0, 4);
  // "No mistakes at all", not "a high percentage": each skill has only a
  // handful of questions here, and a percentage rule could put the same skill
  // in both lists.
  const clean = [...bySkill]
    .filter(([, s]) => s.wrong === 0)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 4);

  // remainingUnseen was measured when this set was drawn, before these answers.
  const unseenLeft = Math.max(0, remainingUnseen - answered);
  // continueNote comes from the book's page in English ("Questions 26 to 50").
  const left = unseenLeft.toLocaleString("en-US");
  const nextSet = continueNote
    ? t(continueNote)
    : reusingAnswered
      ? t("Questions you have seen before")
      : unseenLeft === 0
        ? poolIsUnseen
          ? t("No new ones left here")
          : t("No more match this filter")
        : poolIsUnseen
          ? t("{n} you have not seen left", { n: left })
          : t("{n} more match this filter", { n: left });

  return (
    // The questions covered the whole screen. Their summary gives the app's
    // menu back, so it is as high as what the menu leaves.
    <div className="flex h-[calc(100dvh-57px)] shrink-0 flex-col md:h-dvh">
      <div className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ResultHeader
          title={title}
          line={line}
          value={answered === 0 ? undefined : outOf(locale, correct, answered)}
          note={
            answered === 0
              ? undefined
              : t("{percent}% correct in {time}, {each} a question", {
                  percent: accuracy,
                  time: formatDuration(locale, totalSeconds),
                  each: formatDuration(locale, Math.round(totalSeconds / answered)),
                })
          }
          // The marker says where this set put the student and the flag what
          // the top was (Dec 26, the owner: "after practice set, what is the
          // job of the mountain"). "All 2" on its own said neither.
          climb={{
            height: answered === 0 ? 0 : correct / answered,
            label: answered === 0 ? undefined : t("You: {n} right", { n: correct }),
            flag: answered === 0 ? undefined : t("Top: all {n} right", { n: answered }),
          }}
        />

        <div className="mx-auto grid w-full max-w-5xl gap-8 px-5 py-6 @min-[46rem]:grid-cols-2 @min-[46rem]:px-8">
          {answered < totalQuestions && (
            <p className="text-base text-text-2 @min-[46rem]:col-span-2">
              {t("You answered {answered} of the {total} questions in this set.", { answered, total: totalQuestions })}
            </p>
          )}
          {/* THE QUESTIONS OF THIS SET (Dec 26 audit, F-052): the screen used
              to send a student to the whole Mistakes list, with today's not
              marked. Each chip opens that one question again; a missed one
              opens clean, to be tried once more. */}
          {results.length > 0 && (
            <section className="@min-[46rem]:col-span-2">
              <h2 className="font-heading text-lg font-semibold text-text">{t("Your answers")}</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {results.map((r, i) => (
                  <li key={r.questionId}>
                    <Link
                      href={`/app/practice?source=mistakes&q=${encodeURIComponent(r.questionId)}`}
                      aria-label={
                        r.correct
                          ? t("Question {n}, correct, {skill}", { n: i + 1, skill: r.skill })
                          : t("Question {n}, incorrect, {skill}", { n: i + 1, skill: r.skill })
                      }
                      title={r.skill}
                      className={`flex h-11 min-w-11 items-center justify-center rounded-control px-3 text-base font-semibold tabular-nums ${
                        r.correct ? "bg-green/15 text-green ring-1 ring-green/40" : "bg-red/12 text-red ring-1 ring-red/40"
                      }`}
                    >
                      {i + 1}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {weak.length > 0 && (
            <SkillList
              title={t("Where your next points are")}
              rows={weak.map(([skill, s]) => ({ skill, count: t("{wrong} of {total} missed", { wrong: s.wrong, total: s.total }) }))}
              tone="text-red"
            />
          )}
          {clean.length > 0 && (
            <SkillList
              title={t("No mistakes here")}
              rows={clean.map(([skill, s]) => ({ skill, count: outOf(locale, s.total, s.total) }))}
              tone="text-green"
            />
          )}
          {(correct < answered || checkpointSaved) && (
            <div className="flex flex-wrap gap-3 @min-[46rem]:col-span-2">
              {correct < answered && <QuietLink href="/app/mistakes">{t("Review all your mistakes")}</QuietLink>}
              {checkpointSaved && <QuietLink href="/app/performance">{t("See it in Performance")}</QuietLink>}
            </div>
          )}
        </div>
      </div>

      <BottomBar>
        <Link href={returnHref} className={`${BACK_BUTTON} px-5 hover:bg-lift`}>
          {t("Done")}
        </Link>
        {continueHref ? (
          <Link href={continueHref} className={`${MAIN_BUTTON} flex-1 px-4 py-1.5 sm:max-w-xs`}>
            <span className="flex flex-col items-center text-center leading-snug">
              <ContinueLabel />
              <span className="text-sm font-normal">{nextSet}</span>
            </span>
          </Link>
        ) : (
          <button type="button" onClick={onPracticeAgain} className={`${MAIN_BUTTON} flex-1 px-4 sm:max-w-xs`}>
            {t("Practice this set again")}
          </button>
        )}
      </BottomBar>
    </div>
  );
}

// THE BUTTON ANSWERS THE TAP ITSELF, because nothing else on the way can. The
// next set is this same page with a different query, so Next leaves this screen
// up until the set is ready and practice/loading.tsx never paints. The button
// looked dead all that time, and a student who sees nothing taps again.
//
// useLinkStatus only works in a component rendered inside the Link, which is
// why this is one - see ResumeLink.tsx. The word is the only thing that
// changes: one line either way, so nothing on the screen moves.
function ContinueLabel() {
  const t = useT();
  const { pending } = useLinkStatus();
  return <span>{pending ? t("Starting…") : t("Continue practice")}</span>;
}

function SkillList({ title, rows, tone }: { title: string; rows: { skill: string; count: string }[]; tone: string }) {
  return (
    <section className="animate-rise">
      <h2 className="font-heading text-lg font-semibold text-text">{title}</h2>
      <ul className="mt-3 divide-y divide-divider rounded-card bg-surface px-4">
        {rows.map((row) => (
          <li key={row.skill} className="flex min-h-14 items-center justify-between gap-3 py-2.5 text-base">
            <span className="text-text">{row.skill}</span>
            <span className={`shrink-0 text-sm font-medium ${tone}`}>{row.count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Two real buttons, each with an arrow (Dec 26): they were two blue lines of
// text that read as links somewhere else, next to a Finish that looked like
// the only thing on the screen that could be pressed.
function QuietLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="group flex min-h-12 items-center gap-2 rounded-control bg-surface px-4 text-base font-medium text-text transition-colors duration-150 hover:bg-lift"
    >
      {children}
      <ArrowRightIcon className="h-4 w-4 text-blue transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.25} />
    </Link>
  );
}

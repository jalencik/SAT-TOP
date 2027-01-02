import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMockReviewQuestion } from "@/lib/mock-review";
import { parseFilter, rowsFor, type ReviewFilter } from "@/lib/mock-review-grade";
import { MockReviewQuestion } from "@/components/mock/MockReviewQuestion";
import { BookSolution } from "@/components/books/BookSolution";
import { OfficialExplanation } from "@/components/practice/OfficialExplanation";
import { TeacherVideo } from "@/components/pro/TeacherVideo";
import { QuestionBar, BottomBar, BACK_BUTTON, MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { QuestionMetaLine } from "@/components/practice/QuestionChips";
import { RidgeLine } from "@/components/climb/RidgeLine";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/app/icons";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";

// ONE QUESTION OF A FINISHED MOCK, REVIEWED.
//
// College Board's "Review" opens the question with the answer choices, the
// correct answer and the student's own answer marked, and the explanation -
// which their guidance tells students to read "even for the choices you didn't
// select". The explanation here IS theirs: rationale_html is the official
// College Board rationale ("Choice B is the best answer because... Choice A is
// incorrect because..."), never replaced or rewritten (CLAUDE.md: official
// rationales exist for every question; show them).
//
// It covers the whole screen and stands on the same two strips as the exam, so
// going over a mock looks like sitting one.
//
// Previous / Next walk the SAME list the student came from. Opened from
// "Incorrect", they go mistake to mistake; opened from "All", question to
// question in exam order. College Board's own review is sourced only as "back
// to the table, Review the next row" - stepping through is SAT TOP's addition,
// because on a phone that round trip is two page loads per question.
//
// getMockReviewQuestion takes a short road for a finished attempt - four
// database waits instead of the nine getMockReview costs - because this page
// runs once per tap. See the note on it in src/lib/mock-review.ts.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Review question") };
}

const SECTION_LABEL = { rw: "Reading & Writing", math: "Math" } as const;

function listHref(sessionId: string, filter: ReviewFilter): string {
  const base = `/app/mocks/${sessionId}/review`;
  return filter === "all" ? base : `${base}?show=${filter}`;
}

function questionHref(sessionId: string, filter: ReviewFilter, index: number): string {
  const base = `/app/mocks/${sessionId}/review/${index}`;
  return filter === "all" ? base : `${base}?show=${filter}`;
}

export default async function MockReviewQuestionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string; n: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const [{ sessionId, n }, query] = await Promise.all([params, searchParams]);

  // The number is the student's to type. Anything that is not a plain positive
  // whole number is not a question on any attempt.
  if (!/^[1-9][0-9]{0,2}$/.test(n)) notFound();
  const index = Number(n);

  const [result, t] = await Promise.all([getMockReviewQuestion(sessionId, index), getT()]);
  if (result.kind === "not_found") notFound();
  // Never reveal an answer from an attempt that is still being sat.
  if (result.kind === "in_progress") redirect(`/app/mocks/${sessionId}`);

  const { review, row, detail } = result;

  // A question reached by a direct link that is not in the chosen list - say
  // "Incorrect" was chosen and this one was answered correctly - steps through
  // the whole attempt instead, so Previous and Next always lead somewhere.
  let filter = parseFilter(query.show);
  let list = rowsFor(review.rows, filter);
  if (!list.some((r) => r.index === row.index)) {
    filter = "all";
    list = review.rows;
  }
  const at = list.findIndex((r) => r.index === row.index);
  const prev = at > 0 ? list[at - 1] : null;
  const next = at < list.length - 1 ? list[at + 1] : null;

  const sat = review.modules.find((m) => m.seq === row.moduleSeq);
  const isSpr = row.questionType === "spr";

  return (
    <div data-paper="page" className="fixed inset-0 z-50 flex flex-col bg-canvas">
      <QuestionBar
        start={
          <Link
            href={listHref(sessionId, filter)}
            className="flex min-h-11 items-center gap-2 rounded-control px-2 text-base text-text-2 hover:bg-surface hover:text-text"
          >
            <ArrowLeftIcon className="h-5 w-5 shrink-0" />
            {t("All questions")}
          </Link>
        }
        clock={null}
        end={
          <p className="px-2 text-base text-text tabular-nums">
            {t("{n} of {total}", { n: at + 1, total: list.length })}
            {filter !== "all" && (
              <span className="text-text-2"> {filter === "incorrect" ? t("incorrect") : t("omitted")}</span>
            )}
          </p>
        }
      >
        <RidgeLine done={at} total={list.length} />
      </QuestionBar>

      <div className="question-page relative flex min-h-0 flex-1 flex-col">
        <MockReviewQuestion
          question={detail.question}
          selectedLabel={detail.selectedLabel}
          correctLabel={detail.correctLabel}
          sprValue={isSpr ? (row.yourAnswer ?? "") : ""}
          verdict={row.verdict}
          headerBar={
            <div className="flex min-h-13 shrink-0 items-center gap-3 pt-2 pr-4 pl-5 sm:pl-6">
              <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-chip bg-lift px-1.5 font-heading text-sm font-semibold text-text tabular-nums">
                {row.numberInModule}
              </span>
              <h1 className="min-w-0 truncate text-base text-text-2">
                {t("{section} · Module {n}", { section: t(SECTION_LABEL[row.section]), n: sat?.moduleNo ?? "?" })}
                <span className="sr-only">{t(", question {n}", { n: row.numberInModule })}</span>
              </h1>
            </div>
          }
          beforeStem={
            <>
            {/* The question's details over it, as in the question bank (the
                owner, Jan 2: not in a box at the bottom). */}
            {row.difficulty && (
              <QuestionMetaLine
                section={row.section}
                domain={row.domain ?? undefined}
                skill={row.skill ?? undefined}
                difficulty={row.difficulty}
                id={detail.book ? undefined : detail.question.id}
                source={detail.book ? t("SAT TOP, {book}", { book: detail.book }) : t("College Board")}
              />
            )}
            <Verdict
              verdict={row.verdict}
              withheld={row.withheld}
              yourAnswer={row.yourAnswer}
              correctAnswer={row.correctAnswer}
              voided={sat?.voided ?? false}
              t={t}
            />
            </>
          }
        >
          {/* QuestionBody draws a grid-in as the box the student typed into, and
              it has nowhere to say what the right number was. */}
          {isSpr && !row.withheld && (
            <p className="mt-4 text-base text-text-2">
              {t("Your answer:")} <span className="font-medium text-text">{row.yourAnswer ?? t("none")}</span>
              <span className="mx-2 text-text-3">·</span>
              {t("Correct answer:")} <span className="font-medium text-text">{row.correctAnswer}</span>
            </p>
          )}

          {row.withheld ? (
            <p className="mt-6 rounded-control bg-lift px-4 py-3 text-base text-pretty text-text">
              {t(
                "This question is also on the mock you are sitting right now, so its answer and explanation are hidden until that attempt ends."
              )}
            </p>
          ) : detail.solution ? (
            <div className="mt-8">
              <BookSolution {...detail.solution} />
            </div>
          ) : (
            detail.rationaleHtml && (
              <section
                className="mt-8 flex flex-col gap-7 border-t border-divider pt-6"
                aria-labelledby="explanation-heading"
              >
                <h2 id="explanation-heading" className="-mb-2 font-heading text-lg font-semibold text-text">
                  {t("Explanation")}
                </h2>
                {/* A teacher's clip on a hard question (SAT TOP Pro). */}
                <TeacherVideo key={`video-${row.questionId}`} questionId={row.questionId} />
                {/* Keyed, because which choice is open inside it has to start
                    again on the next question. */}
                <OfficialExplanation
                  key={row.index}
                  question={{
                    rationaleHtml: detail.rationaleHtml,
                    correctAnswer: detail.correctLabel ?? row.correctAnswer ?? "",
                    choices: detail.question.choices,
                    stemHtml: detail.question.stemHtml,
                  }}
                  selectedChoice={detail.selectedLabel}
                />
              </section>
            )
          )}

        </MockReviewQuestion>
      </div>

      <nav aria-label={t("Question navigation")}>
        <BottomBar>
          {prev ? (
            <Link href={questionHref(sessionId, filter, prev.index)} className={`${BACK_BUTTON} px-5 hover:bg-lift`}>
              <ArrowLeftIcon className="h-5 w-5" />
              {t("Previous")}
            </Link>
          ) : (
            <span />
          )}
          {/* NEXT IS FETCHED BEFORE IT IS PRESSED. On the default `auto`, a
              dynamic route like this one prefetches only as far as its
              loading.tsx, so every Next showed the skeleton and then waited
              for the whole server read. `prefetch` fetches the next
              question's full page while the student is still reading this
              one - the same choice question-bank/page.tsx makes for a link
              the student is about to press. This bar is sticky, so the link
              is always in view and the fetch starts as the page mounts.
              Previous stays on the default on purpose: one question ahead is
              text a student reviewing in order is about to read anyway (an
              image file in it loads only when the question is shown); one behind
              as well would double the server reads and the data per question
              viewed, for a tap that is much rarer. */}
          {next ? (
            <Link href={questionHref(sessionId, filter, next.index)} prefetch className={`${MAIN_BUTTON} px-7`}>
              {t("Next")}
              <ArrowRightIcon className="h-5 w-5" />
            </Link>
          ) : (
            <Link href={listHref(sessionId, filter)} className={`${MAIN_BUTTON} px-6`}>
              {t("All questions")}
            </Link>
          )}
        </BottomBar>
      </nav>
    </div>
  );
}

function Verdict({
  verdict,
  withheld,
  yourAnswer,
  correctAnswer,
  voided,
  t,
}: {
  verdict: "correct" | "incorrect" | "omitted" | null;
  withheld: boolean;
  yourAnswer: string | null;
  correctAnswer: string | null;
  voided: boolean;
  t: T;
}) {
  if (withheld) return null;
  return (
    <p className="mb-4 text-base text-text-2">
      {verdict === "correct" && <span className="font-semibold text-green">{t("Correct")}</span>}
      {verdict === "incorrect" && (
        <>
          <span className="font-semibold text-red">{t("Incorrect.")}</span>{" "}
          {t("You chose {yours}, the answer is {answer}.", { yours: yourAnswer ?? "", answer: correctAnswer ?? "" })}
        </>
      )}
      {verdict === "omitted" && (
        <>
          <span className="font-semibold text-text">{t("Left blank.")}</span>{" "}
          {t("The answer is {answer}.", { answer: correctAnswer ?? "" })}
        </>
      )}
      {voided && <span className="text-text-3"> {t("Not counted: this module ended early.")}</span>}
    </p>
  );
}

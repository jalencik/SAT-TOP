import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMockReviewQuestion } from "@/lib/mock-review";
import { parseFilter, rowsFor, type ReviewFilter } from "@/lib/mock-review-grade";
import { MockReviewQuestion } from "@/components/mock/MockReviewQuestion";

// ONE QUESTION OF A FINISHED MOCK, REVIEWED.
//
// College Board's "Review" opens the question with the answer choices, the
// correct answer and the student's own answer marked, and the explanation -
// which their guidance tells students to read "even for the choices you didn't
// select". The explanation here IS theirs: rationale_html is the official
// College Board rationale ("Choice B is the best answer because... Choice A is
// incorrect because..."), shown whole, never replaced or rewritten
// (CLAUDE.md: official rationales exist for every question; show them).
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

export const metadata = { title: "Review question · SAT TOP" };

const SECTION_LABEL = { rw: "Reading and Writing", math: "Math" } as const;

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

  const result = await getMockReviewQuestion(sessionId, index);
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
    <div className="flex min-h-full flex-col">
      <div className="border-b border-divider px-4 py-2">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Link
            href={listHref(sessionId, filter)}
            className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text"
          >
            ← All questions
          </Link>
          <p className="text-xs text-text-3">
            {at + 1} of {list.length}
            {filter !== "all" && ` ${filter}`}
          </p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-5xl px-4 pt-4">
        <p className="text-xs tracking-wide text-text-3 uppercase">
          {SECTION_LABEL[row.section]} · Module {sat?.moduleNo ?? "?"} · Question {row.numberInModule}
        </p>
        <Verdict
          verdict={row.verdict}
          withheld={row.withheld}
          yourAnswer={row.yourAnswer}
          correctAnswer={row.correctAnswer}
          voided={sat?.voided ?? false}
        />
      </div>

      <MockReviewQuestion
        question={detail.question}
        selectedLabel={detail.selectedLabel}
        correctLabel={detail.correctLabel}
        sprValue={isSpr ? (row.yourAnswer ?? "") : ""}
        verdict={row.verdict}
        domain={row.domain}
        skill={row.skill}
        difficulty={row.difficulty}
      >
        {/* QuestionBody draws a grid-in as the box the student typed into, and
            has no way to show the key beside it - its revealAnswer lights a
            multiple-choice row and nothing else. So the two answers are said
            here in words. Both are printed as text: the student's came from
            their browser. */}
        {isSpr && !row.withheld && (
          <p className="mt-4 text-sm text-text-2">
            Your answer: <span className="font-medium text-text">{row.yourAnswer ?? "none"}</span>
            <span className="mx-2 text-text-3">·</span>
            Correct answer: <span className="font-medium text-text">{row.correctAnswer}</span>
          </p>
        )}

        {row.withheld ? (
          <p className="mt-6 rounded-[2px] border border-blue/40 bg-blue/10 px-4 py-3 text-sm text-pretty text-text">
            This question is also on the mock you are sitting right now, so its answer and explanation are hidden
            until that attempt ends.
          </p>
        ) : (
          detail.rationaleHtml && (
            <section className="mt-6 border-t border-divider pt-5" aria-labelledby="explanation-heading">
              <h2 id="explanation-heading" className="font-heading text-base text-text">
                Explanation
              </h2>
              {/* Official College Board HTML, repaired for MathML by
                  renderableHtml on the server exactly as the exam's own
                  question HTML is. Same prose styles as practice's
                  explanation, so an equation reads the same in both. */}
              <div
                className="prose-question mt-2 text-base leading-relaxed text-text-2"
                dangerouslySetInnerHTML={{ __html: detail.rationaleHtml }}
              />
            </section>
          )
        )}
      </MockReviewQuestion>

      <nav
        aria-label="Question navigation"
        className="sticky bottom-0 mt-auto border-t border-divider bg-canvas px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto grid w-full max-w-5xl grid-cols-2 gap-3">
          {prev ? (
            <Link
              href={questionHref(sessionId, filter, prev.index)}
              className="flex min-h-11 items-center justify-center rounded-[2px] border border-input-border px-3 text-sm font-medium text-text hover:border-text-3"
            >
              ← Previous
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
            <Link
              href={questionHref(sessionId, filter, next.index)}
              prefetch
              className="flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-3 text-sm font-medium text-on-accent"
            >
              Next →
            </Link>
          ) : (
            <Link
              href={listHref(sessionId, filter)}
              className="flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-3 text-sm font-medium text-on-accent"
            >
              Back to all questions
            </Link>
          )}
        </div>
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
}: {
  verdict: "correct" | "incorrect" | "omitted" | null;
  withheld: boolean;
  yourAnswer: string | null;
  correctAnswer: string | null;
  voided: boolean;
}) {
  if (withheld) return null;
  return (
    <p className="mt-1 text-sm">
      {verdict === "correct" && <span className="font-medium text-green">Correct</span>}
      {verdict === "incorrect" && (
        <>
          <span className="font-medium text-red">Incorrect</span>
          <span className="text-text-2">
            {" "}
            — you chose {yourAnswer}, the answer is {correctAnswer}
          </span>
        </>
      )}
      {verdict === "omitted" && (
        <>
          <span className="font-medium text-text-2">Omitted</span>
          <span className="text-text-2"> — the answer is {correctAnswer}</span>
        </>
      )}
      {voided && <span className="text-text-3"> · not counted: this module ended early</span>}
    </p>
  );
}

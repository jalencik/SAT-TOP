import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMockReview } from "@/lib/mock-review";
import { skillsToPractice, type ReviewModule } from "@/lib/mock-review-grade";
import { formatDay, type T } from "@/lib/i18n/translate";
import { getLocale, getT } from "@/lib/i18n/server";
import { BackLink } from "@/components/app/BackLink";
import { PracticeNext } from "@/components/mock/PracticeNext";
import { ReviewQuestionTables, type ReviewTableModule } from "@/components/mock/ReviewQuestionTables";

// SCORE DETAILS - every question of a finished mock, and whether the student
// got it right.
//
// Modelled on College Board's own review of a finished practice test (the
// "Score Details" page in My Practice, which students reach from Bluebook's
// "View Your Score"). Read from their 2026-27 Quick Start Guides, not guessed:
// a "Knowledge and Skills" panel of the eight content domains, then a table
// with the columns Question | Correct Answer | Your Answer | Actions, where Your
// Answer reads "B; Correct" in green or "B; Incorrect" in red and Actions is a
// "Review" button that opens the question with its explanation.
//
// Two deliberate departures, both for a 375px phone:
//   - ONE TABLE PER MODULE rather than one flat table with a Section column.
//     College Board's own answer-key PDFs group exactly this way (section, then
//     Module 1 / Module 2), and it drops a column that would otherwise read
//     "Reading & Writing" 54 times on a screen with no room for it.
//   - "Show: All / Incorrect / Omitted". College Board sorts columns instead.
//     The owner asked for students to be able to "see and review their
//     mistakes" explicitly, and a filter puts every mistake one tap away. The
//     default is still the whole table in exam order, as theirs is.
//
// THE FILTER IS THE BROWSER'S, so this page never reads ?show=. It used to,
// and every chip was a server round trip that rebuilt this whole review to
// return rows the phone already had. The tables and the chips are now
// ReviewQuestionTables, a client component that filters the rows below in the
// same frame as the tap - see the note at the top of it.
//
// THIS PAGE SHIPS NO QUESTION HTML. Passages, stems and explanations for 98
// questions, some carrying inline SVG, run to hundreds of kilobytes on Uzbek
// mobile data, and a table of letters needs none of it. A question's HTML
// travels only when its own page is opened. tests/mock-review.test.ts and
// tests/mock-review-taps.test.ts pin it.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Score details") };
}

const SECTION_LABEL = { rw: "Reading & Writing", math: "Math" } as const;
const SECTION_BAR = { rw: "bg-rw", math: "bg-math" } as const;

// THE ROWS THE BROWSER IS HANDED, built field by field and never by spreading
// a row. These become client props, so every field here is shipped to the
// phone: exactly what the table prints, and nothing it does not - not the
// question id, the domain, the skill or the difficulty, which wait for the
// question's own page. A withheld row already carries a null answer key and a
// null verdict from buildReview, and keeps them.
//
// Lifted out of this file and run by tests/mock-review-taps.test.ts, so it
// keeps its types in the signature, none in the body, and uses nothing from
// module scope.
function forTheTable(modules: readonly ReviewModule[]): ReviewTableModule[] {
  return modules.map((m) => ({
    seq: m.seq,
    section: m.section,
    moduleNo: m.moduleNo,
    questionCount: m.questionCount,
    rawScore: m.rawScore,
    endedBy: m.endedBy,
    voided: m.voided,
    rows: m.rows.map((r) => ({
      index: r.index,
      numberInModule: r.numberInModule,
      yourAnswer: r.yourAnswer,
      correctAnswer: r.correctAnswer,
      verdict: r.verdict,
      withheld: r.withheld,
    })),
  }));
}

export default async function MockReviewPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;

  const [review, t, locale] = await Promise.all([getMockReview(sessionId), getT(), getLocale()]);
  if (review.kind === "not_found") notFound();
  // An unfinished attempt has no answers to reveal - and revealing them would
  // be an answer key to an exam still being sat. Back to the exam, which is
  // where "Resume" leads anyway.
  if (review.kind === "in_progress") redirect(`/app/mocks/${sessionId}`);

  // EVERY MODULE SAT, a voided one counting 0 of its questions - the same rule
  // as the results screen (ExamResults sumBy) and Performance
  // (mock_attempt_history). This first left voided modules out of both sides,
  // which printed "38 / 71" here beside "38 / 98" on the results screen for the
  // same exam. "Just zero the module" means it counts as zero, not that it
  // disappears.
  const rawCorrect = review.modules.reduce((sum, m) => sum + m.rawScore, 0);
  const rawTotal = review.modules.reduce((sum, m) => sum + m.questionCount, 0);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-6 sm:py-10">
      <BackLink href={`/app/mocks/${sessionId}`} label={t("Back to results")} />

      <h1 className="mt-2 font-heading text-2xl font-semibold text-text sm:text-3xl">{t("Score details")}</h1>
      <p className="mt-1 text-base text-text-2">
        {review.finishedAt
          ? t("{title}, finished {date}", {
              title: review.mockTitle,
              date: formatDay(locale, new Date(review.finishedAt), { year: false, short: true }),
            })
          : review.mockTitle}
      </p>

      {/* THE HONEST HEADLINE FOR AN ATTEMPT THAT STOPPED EARLY. The old results
          screen said "You finished" over an attempt ejected in Module 1, and the
          ejection screen itself said none of its progress was recorded. Both
          were false - every answer given was saved - and together they are the
          likeliest reason the owner heard "my mock was not saved". */}
      {/* THREE DIFFERENT STORIES, told apart. An attempt that stopped short of
          four modules could only have done so under the focus rule before
          2026-09-30, or by being left unfinished. A four-module attempt with a
          voided module is a finished exam in which one module scores 0 - the
          rule since then. "Every answer you gave was saved" is not claimed: an
          answer still queued offline at the third strike never arrives. */}
      {(review.endedEarly || review.voidedCount > 0) && (
        <p className="mt-4 rounded-control bg-surface px-4 py-3 text-base text-pretty text-text">
          {review.endedEarly
            ? review.voidedCount > 0
              ? t(
                  "This attempt ended early under the focus-mode rule. The answers that reached us are below; the module it ended on is not counted in your score."
                )
              : t("This attempt ended before all four modules were sat. Every answer that reached us is below.")
            : review.voidedCount === 1
              ? t(
                  "One module was ended by focus mode and scores zero. Your answers in it are below, graded, so you can still learn from them."
                )
              : t(
                  "{n} modules were ended by focus mode and score zero. Your answers in them are below, graded, so you can still learn from them.",
                  { n: review.voidedCount }
                )}
        </p>
      )}

      {review.withheldCount > 0 && (
        <p className="mt-4 rounded-control bg-surface px-4 py-3 text-base text-pretty text-text">
          {review.withheldCount === 1
            ? t(
                "One question here is also on the mock you are sitting right now, so its answer is hidden until that attempt ends."
              )
            : t(
                "{n} questions here are also on the mock you are sitting right now, so their answers are hidden until that attempt ends.",
                { n: review.withheldCount }
              )}
        </p>
      )}

      <dl className="mt-6 flex divide-x divide-divider rounded-card bg-surface py-4">
        {review.estimate && <Fact value={String(review.estimate.totalMid)} label={t("estimated score")} />}
        <Fact value={t("{correct} of {total}", { correct: rawCorrect, total: rawTotal })} label={t("correct")} />
        <Fact value={String(review.counts.incorrect + review.counts.omitted)} label={t("to review")} />
      </dl>

      <PracticeNext skills={skillsToPractice(review.modules)} className="mt-8" />

      {review.domains.length > 0 && <KnowledgeAndSkills domains={review.domains} t={t} />}

      <section className="mt-8" aria-labelledby="questions-heading">
        <h2 id="questions-heading" className="font-heading text-lg font-semibold text-text">
          {t("Questions")}
        </h2>

        <ReviewQuestionTables sessionId={sessionId} modules={forTheTable(review.modules)} counts={review.counts} />
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link
          href={`/app/mocks/${sessionId}/report`}
          className="flex min-h-12 items-center justify-center rounded-control border border-input-border px-5 text-base text-text hover:bg-surface"
        >
          {t("Score report for parents")}
        </Link>
        <Link
          href="/app/performance"
          className="flex min-h-12 items-center justify-center rounded-control border border-input-border px-5 text-base text-text hover:bg-surface"
        >
          {t("All my mocks in Performance")}
        </Link>
        <Link
          href="/app/mocks"
          className="flex min-h-12 items-center justify-center rounded-control border border-input-border px-5 text-base text-text hover:bg-surface"
        >
          {t("Back to mocks")}
        </Link>
      </div>
    </div>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    // Upside down on purpose: a name comes before its number in the page, and
    // under it on the screen.
    <div className="flex min-w-0 flex-1 flex-col-reverse justify-end px-1 text-center sm:px-3">
      <dt className="text-sm text-text-2">{label}</dt>
      <dd className="font-heading text-lg font-semibold whitespace-nowrap text-text sm:text-2xl">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------

// KNOWLEDGE AND SKILLS, as College Board prints it: the eight domains in two
// groups, each with a seven-segment bar. Their bar reports a performance band;
// this one fills in proportion to what was right, and says the count in words
// beside it so the bar is never the only carrier of the number. Counted only
// from modules that were scored - see buildReview.
function KnowledgeAndSkills({
  domains,
  t,
}: {
  domains: { section: "rw" | "math"; domain: string; correct: number; total: number }[];
  t: T;
}) {
  const groups = (["rw", "math"] as const)
    .map((section) => ({ section, items: domains.filter((d) => d.section === section) }))
    .filter((g) => g.items.length > 0);

  return (
    <section className="mt-8" aria-labelledby="skills-heading">
      <h2 id="skills-heading" className="font-heading text-lg font-semibold text-text">
        {t("Knowledge and skills")}
      </h2>
      <p className="mt-1 text-sm text-text-2">
        {t("How you did in each content area the SAT measures, on this attempt.")}
      </p>
      <div className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.section}>
            <h3 className="font-semibold text-text">{t(SECTION_LABEL[g.section])}</h3>
            <ul className="mt-3 flex flex-col gap-3.5">
              {g.items.map((d) => {
                const filled = d.total === 0 ? 0 : Math.round((d.correct / d.total) * 7);
                return (
                  <li key={d.domain}>
                    <div className="flex items-baseline justify-between gap-3 text-base">
                      <span className="text-text">{d.domain}</span>
                      <span className="shrink-0 text-sm text-text-2">
                        {t("{correct} of {total}", { correct: d.correct, total: d.total })}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-7 gap-0.5" aria-hidden="true">
                      {Array.from({ length: 7 }, (_, i) => (
                        <span
                          key={i}
                          className={`h-2 first:rounded-l-full last:rounded-r-full ${i < filled ? SECTION_BAR[g.section] : "bg-divider"}`}
                        />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

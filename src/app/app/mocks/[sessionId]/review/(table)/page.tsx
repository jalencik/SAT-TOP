import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMockReview } from "@/lib/mock-review";
import { parseFilter, rowsFor, type ReviewFilter, type ReviewRow } from "@/lib/mock-review-grade";
import { formatTashkentDate } from "@/lib/tashkent-time";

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
//     "Reading and Writing" 54 times on a screen with no room for it.
//   - "Show: All / Incorrect / Omitted". College Board sorts columns instead.
//     The owner asked for students to be able to "see and review their
//     mistakes" explicitly, and a filter puts every mistake one tap away. The
//     default is still the whole table in exam order, as theirs is.
//
// THIS PAGE SHIPS NO QUESTION HTML. Passages, stems and explanations for 98
// questions, some carrying inline SVG, run to hundreds of kilobytes on Uzbek
// mobile data, and a table of letters needs none of it. A question's HTML
// travels only when its own page is opened. tests/mock-review.test.ts pins it.

export const metadata = { title: "Score details · SAT TOP" };

const SECTION_LABEL = { rw: "Reading and Writing", math: "Math" } as const;

const FILTERS: { value: ReviewFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "incorrect", label: "Incorrect" },
  { value: "omitted", label: "Omitted" },
];

function reviewHref(sessionId: string, filter: ReviewFilter, index?: number): string {
  const base = `/app/mocks/${sessionId}/review${index === undefined ? "" : `/${index}`}`;
  return filter === "all" ? base : `${base}?show=${filter}`;
}

export default async function MockReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const [{ sessionId }, query] = await Promise.all([params, searchParams]);
  const filter = parseFilter(query.show);

  const review = await getMockReview(sessionId);
  if (review.kind === "not_found") notFound();
  // An unfinished attempt has no answers to reveal - and revealing them would
  // be an answer key to an exam still being sat. Back to the exam, which is
  // where "Resume" leads anyway.
  if (review.kind === "in_progress") redirect(`/app/mocks/${sessionId}`);

  const shown = new Set(rowsFor(review.rows, filter).map((r) => r.index));
  // EVERY MODULE SAT, a voided one counting 0 of its questions - the same rule
  // as the results screen (ExamResults sumBy) and Performance
  // (mock_attempt_history). This first left voided modules out of both sides,
  // which printed "38 / 71" here beside "38 / 98" on the results screen for the
  // same exam. "Just zero the module" means it counts as zero, not that it
  // disappears.
  const rawCorrect = review.modules.reduce((sum, m) => sum + m.rawScore, 0);
  const rawTotal = review.modules.reduce((sum, m) => sum + m.questionCount, 0);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
      <Link
        href={`/app/mocks/${sessionId}`}
        className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text"
      >
        ← Back to results
      </Link>

      <p className="mt-2 text-xs tracking-wide text-text-3 uppercase">{review.mockTitle}</p>
      <h1 className="mt-1 font-heading text-2xl text-text sm:text-3xl">Score details</h1>
      {review.finishedAt && (
        <p className="mt-1 text-sm text-text-2">Finished {formatTashkentDate(review.finishedAt, "en-GB")}</p>
      )}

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
        <p className="mt-4 rounded-[2px] border border-divider bg-surface px-4 py-3 text-sm text-pretty text-text-2">
          {review.endedEarly
            ? review.voidedCount > 0
              ? "This attempt ended early under the focus-mode rule. The answers that reached us are below; the module it ended on is not counted in your score."
              : "This attempt ended before all four modules were sat. Every answer that reached us is below."
            : `${review.voidedCount === 1 ? "One module was" : `${review.voidedCount} modules were`} ended by focus mode and ${review.voidedCount === 1 ? "scores" : "score"} zero. Your answers in ${review.voidedCount === 1 ? "it are" : "them are"} below, graded, so you can still learn from them.`}
        </p>
      )}

      {review.withheldCount > 0 && (
        <p className="mt-4 rounded-[2px] border border-blue/40 bg-blue/10 px-4 py-3 text-sm text-pretty text-text">
          {review.withheldCount === 1 ? "One question here is" : `${review.withheldCount} questions here are`} also
          on the mock you are sitting right now, so {review.withheldCount === 1 ? "its answer is" : "their answers are"}{" "}
          hidden until that attempt ends.
        </p>
      )}

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {review.estimate && (
          <div className="col-span-2 rounded-[2px] border border-divider bg-surface p-4 sm:col-span-1">
            <p className="text-xs tracking-wide text-text-3 uppercase">Estimated score</p>
            <p className="mt-1 font-heading text-3xl text-text">{review.estimate.totalMid}</p>
            <p className="text-xs text-text-3">400–1600</p>
          </div>
        )}
        <div className="rounded-[2px] border border-divider bg-surface p-4">
          <p className="text-xs tracking-wide text-text-3 uppercase">Correct</p>
          <p className="mt-1 font-heading text-2xl text-text">
            {rawCorrect}
            <span className="text-base font-normal text-text-3"> / {rawTotal}</span>
          </p>
          <p className="text-xs text-text-3">{review.voidedCount > 0 ? "a focus-mode module counts as 0" : "questions sat"}</p>
        </div>
        <div className="rounded-[2px] border border-divider bg-surface p-4">
          <p className="text-xs tracking-wide text-text-3 uppercase">To review</p>
          <p className="mt-1 font-heading text-2xl text-text">{review.counts.incorrect + review.counts.omitted}</p>
          <p className="text-xs text-text-3">
            {review.counts.incorrect} incorrect · {review.counts.omitted} omitted
          </p>
        </div>
      </section>

      {review.domains.length > 0 && <KnowledgeAndSkills domains={review.domains} />}

      <section className="mt-8" aria-labelledby="questions-heading">
        <h2 id="questions-heading" className="font-heading text-lg text-text">
          Questions
        </h2>

        <nav aria-label="Show" className="mt-3 flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = f.value === filter;
            return (
              <Link
                key={f.value}
                href={reviewHref(sessionId, f.value)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-[2px] border px-3.5 text-sm ${
                  active
                    ? "border-blue bg-blue/10 text-text"
                    : "border-divider text-text-2 hover:border-input-border hover:text-text"
                }`}
              >
                {f.label}
                <span className="text-xs text-text-3">{review.counts[f.value]}</span>
              </Link>
            );
          })}
        </nav>

        {shown.size === 0 && (
          <p className="mt-6 rounded-[2px] border border-divider bg-surface px-4 py-6 text-center text-sm text-text-2">
            {filter === "incorrect"
              ? "No incorrect answers on this attempt."
              : filter === "omitted"
                ? "You answered every question you reached."
                : "There are no questions to show for this attempt."}
          </p>
        )}

        {review.modules.map((m) => {
          const rows = m.rows.filter((r) => shown.has(r.index));
          if (rows.length === 0) return null;
          return (
            <div key={m.seq} className="mt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-sm font-medium text-text">
                  {SECTION_LABEL[m.section]} · Module {m.moduleNo}
                </h3>
                <p className="text-xs text-text-3">
                  {m.voided
                    ? `0 / ${m.questionCount} — ended by focus mode`
                    : `${m.rawScore} / ${m.questionCount} correct${m.endedBy === "timeout" ? " · time ran out" : ""}`}
                </p>
              </div>
              <QuestionTable rows={rows} sessionId={sessionId} filter={filter} />
            </div>
          );
        })}
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/app/performance"
          className="flex min-h-11 items-center justify-center rounded-[2px] border border-input-border px-4 text-sm font-medium text-text hover:border-text-3"
        >
          All my mocks in Performance
        </Link>
        <Link
          href="/app/mocks"
          className="flex min-h-11 items-center justify-center rounded-[2px] border border-input-border px-4 text-sm font-medium text-text hover:border-text-3"
        >
          Back to mocks
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function QuestionTable({
  rows,
  sessionId,
  filter,
}: {
  rows: ReviewRow[];
  sessionId: string;
  filter: ReviewFilter;
}) {
  return (
    // A real <table>: this IS tabular data, and a screen reader should announce
    // "Correct Answer, B" rather than a run of loose letters. Square corners -
    // CLAUDE.md sets 0 on tables.
    <table className="mt-2 w-full table-fixed border-collapse border border-divider text-sm">
      <thead className="bg-surface text-left text-xs text-text-2">
        <tr>
          <th scope="col" className="w-12 border-b border-divider px-2 py-2 font-medium sm:w-20 sm:px-3">
            <span className="sm:hidden">#</span>
            <span className="hidden sm:inline">Question</span>
          </th>
          <th scope="col" className="border-b border-divider px-2 py-2 font-medium sm:px-3">
            Correct answer
          </th>
          <th scope="col" className="border-b border-divider px-2 py-2 font-medium sm:px-3">
            Your answer
          </th>
          <th scope="col" className="w-[5.5rem] border-b border-divider px-2 py-2 font-medium sm:w-28 sm:px-3">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.index} className="border-b border-divider last:border-b-0">
            <td className="px-2 py-1 font-heading text-text-2 sm:px-3">{r.numberInModule}</td>
            <td className="px-2 py-1 break-words text-text sm:px-3">
              {r.withheld ? <span className="text-text-3">Hidden for now</span> : r.correctAnswer}
            </td>
            <td className="px-2 py-1 break-words sm:px-3">
              <YourAnswer row={r} />
            </td>
            <td className="px-2 py-1 sm:px-3">
              <Link
                href={reviewHref(sessionId, filter, r.index)}
                aria-label={`Review question ${r.numberInModule}`}
                className="flex min-h-11 items-center justify-center rounded-[2px] border border-input-border px-2 text-sm text-text hover:border-blue"
              >
                Review
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// "B; Correct" in green and "B; Incorrect" in red is College Board's own
// wording and colour. The word is always spelled out, never colour alone: a
// student who cannot tell red from green must not lose the one fact this
// column exists to give.
function YourAnswer({ row }: { row: ReviewRow }) {
  if (row.withheld) {
    return <span className="text-text-2">{row.yourAnswer ?? "—"}</span>;
  }
  if (row.verdict === "omitted") return <span className="text-text-3">Omitted</span>;
  return (
    <span className={row.verdict === "correct" ? "text-green" : "text-red"}>
      {row.yourAnswer}; {row.verdict === "correct" ? "Correct" : "Incorrect"}
    </span>
  );
}

// KNOWLEDGE AND SKILLS, as College Board prints it: the eight domains in two
// groups, each with a seven-segment bar. Their bar reports a performance band;
// this one fills in proportion to what was right, and says the count in words
// beside it so the bar is never the only carrier of the number. Counted only
// from modules that were scored - see buildReview.
function KnowledgeAndSkills({
  domains,
}: {
  domains: { section: "rw" | "math"; domain: string; correct: number; total: number }[];
}) {
  const groups = (["rw", "math"] as const)
    .map((section) => ({ section, items: domains.filter((d) => d.section === section) }))
    .filter((g) => g.items.length > 0);

  return (
    <section className="mt-8" aria-labelledby="skills-heading">
      <h2 id="skills-heading" className="font-heading text-lg text-text">
        Knowledge and skills
      </h2>
      <p className="mt-1 text-sm text-text-2">How you did in each content area the SAT measures, on this attempt.</p>
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.section}>
            <h3 className="text-xs tracking-wide text-text-3 uppercase">{SECTION_LABEL[g.section]}</h3>
            <ul className="mt-2 flex flex-col gap-3">
              {g.items.map((d) => {
                const filled = d.total === 0 ? 0 : Math.round((d.correct / d.total) * 7);
                return (
                  <li key={d.domain}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-medium text-text">{d.domain}</span>
                      <span className="shrink-0 text-xs text-text-2">
                        {d.correct} of {d.total}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-7 gap-0.5" aria-hidden="true">
                      {Array.from({ length: 7 }, (_, i) => (
                        <span key={i} className={`h-2 ${i < filled ? "bg-blue" : "bg-divider"}`} />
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

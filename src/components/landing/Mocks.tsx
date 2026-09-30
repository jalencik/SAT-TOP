// The spec's third section, reached from "Mocks" in the nav. Its reference
// screenshot claims four things, and every one of the four was wrong about
// this product - two of them understated it, two of them oversold it.
//
// Two of them were marked "Coming soon" here long after they shipped, which
// made this the only page on the site that lied about the product - and it
// contradicted itself while doing it, because the Features grid two sections
// above already lists the Desmos calculator as live. A signed-in student read
// the opposite again on /app/mocks ("Module 2 of each section adapts to how
// you did on Module 1"). Both claims are checked in tests/copy.test.ts
// against the code that implements them, so this cannot drift back:
//
//   Desmos            src/components/practice/DesmosCalculator.tsx, mounted
//                     by ExamScreen.tsx (mocks) and QuestionScreen.tsx
//                     (practice)
//   Adaptive Module 2 src/lib/mock-session.ts - hardModuleThreshold() routes
//                     the student to the 'hard' or 'easy' Module 2 from their
//                     Module 1 raw score
//
// The other two bullets were wrong in the OPPOSITE direction, and that is the
// worse half of this fix. This section is about MOCKS specifically, and it
// claimed the official written explanation opens on every question and that
// wrong answers file themselves into the Mistakes board. Both are true of the
// question bank. NEITHER is true of a mock:
//
//   * a finished mock's answers live in `mock_answers` and go nowhere else -
//     src/lib/mock-session.ts touches mocks, mock_modules, mock_questions,
//     mock_answers, mock_sessions and mock_session_modules, and never
//     question_attempts, which is the table the Mistakes board reads
//     (getMistakeQuestions in src/lib/practice-session.ts). There is no
//     trigger doing it either: information_schema.triggers on the production
//     database is EMPTY.
//   * there was, until September 2026, no post-mock review screen at all.
//
// So the promise a student was sold before signing up was one they would go
// looking for after 2h14m and not find, and the list below said only what a
// mock actually gave back, with ONE Coming soon pill on the explanations.
//
// THAT PILL IS NOW OFF, because the thing it waited for exists: a finished
// mock opens /app/mocks/<id>/review, which lists every question with the
// student's answer and the correct one, and each question opens with College
// Board's official explanation (src/app/app/mocks/[sessionId]/review/). The
// Mistakes-board point above still stands - review reads mock_answers where it
// is; it does not copy anything into question_attempts - so this list still
// does not mention the Mistakes board. tests/copy.test.ts ties this flag to the
// review route: remove the route and the test demands the pill back.
//
// The spec's fourth bullet named a competitor's product as a style reference.
// That is theirs, not ours, so the bullet says what we actually do instead.

const CHECKLIST: { label: string; live: boolean }[] = [
  { label: "Module 2 adapts to how you did on Module 1", live: true },
  { label: "Desmos graphing calculator, reference sheet and mark for review", live: true },
  { label: "An estimated 400-1600 score and a module-by-module breakdown", live: true },
  { label: "The official explanation for every question you missed", live: true },
];

const CHOICES = [
  { label: "A", text: "dictated" },
  { label: "B", text: "obscured" },
  { label: "C", text: "alleviated" },
  { label: "D", text: "preserved" },
];

export function Mocks() {
  return (
    <section
      id="mocks"
      className="border-t border-divider bg-canvas px-4 py-16 sm:px-6 sm:py-24 lg:px-8"
    >
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-2 lg:items-center lg:gap-14">
        <div>
          <p className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
            Mocks that mirror test day
          </p>
          <h2 className="mt-3 font-heading text-2xl leading-tight font-semibold tracking-tight text-text sm:text-4xl">
            The Bluebook experience, without the surprises.
          </h2>
          {/* Word for word the shape of what /app/mocks tells a signed-in
              student, so the page that sells the mock and the page that starts
              it describe the same thing. The sentence it replaced described
              the question bank's behaviour - explanations on every question,
              wrong answers filed away - under a Mocks heading; see the note
              above the checklist for why that was not true of a mock. */}
          <p className="mt-4 max-w-lg text-base leading-7 text-text-2">
            Same layout, same timer, same pacing: four timed modules, 98
            questions, 2 hours 14 minutes. You choose when each module starts,
            so you can rest in between &mdash; once a module is running its
            clock does not pause.
          </p>

          {/* mt-10, not mt-8: the four other sections on this page all open
              their content block at mt-10 (Features' grid, Courses' grid,
              Teachers' grid, ScoreExplorer's panel). This one was 8px tighter
              than every one of them for no reason anybody could name. */}
          <ul className="mt-10 space-y-3">
            {CHECKLIST.map((item) => (
              <li key={item.label} className="flex items-start gap-3">
                <svg
                  viewBox="0 0 24 24"
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    item.live ? "text-green" : "text-text-3"
                  }`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <circle cx="12" cy="12" r="9" />
                  {item.live ? <path d="m8.5 12.2 2.4 2.4 4.6-5.2" /> : <path d="M12 7.5v5M12 16h.01" />}
                </svg>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-6 text-text-2">
                  {item.label}
                  {!item.live && (
                    <span className="rounded-[2px] border border-divider px-1.5 py-0.5 text-[0.6875rem] text-text-3">
                      Coming soon
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Drawn with the same tokens as the real question screen rather than
            pasted in as a screenshot, so it stays sharp, stays correct in both
            themes, and costs no image request on a slow connection. */}
        <figure className="border border-divider bg-surface">
          <figcaption className="sr-only">
            An illustration of the SAT TOP practice question interface.
          </figcaption>

          <div className="flex items-center justify-between border-b border-divider px-4 py-3">
            <span className="truncate text-xs text-text-2">
              Section 1, Module 1 · Reading &amp; Writing
            </span>
            <span className="flex shrink-0 items-center gap-1.5 font-heading text-xs text-text-2">
              <svg
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                aria-hidden
              >
                <circle cx="12" cy="13" r="7.5" />
                <path d="M12 9.5V13l2.2 1.6M9.5 3h5" />
              </svg>
              27:14
            </span>
          </div>

          <div className="px-4 py-4 sm:px-5 sm:py-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-text-3">Question 7 of 27</span>
              <span className="inline-flex items-center rounded-[2px] border border-yellow/50 bg-yellow/15 px-2 py-0.5 text-xs whitespace-nowrap text-yellow">
                English
              </span>
              <span className="inline-flex items-center rounded-[2px] border border-orange/50 bg-orange/15 px-2 py-0.5 text-xs whitespace-nowrap text-orange">
                Medium
              </span>
            </div>

            <p className="mt-4 text-sm leading-6 text-text sm:text-base sm:leading-7">
              The researchers concluded that the migration pattern was largely
              <span className="mx-1 inline-block w-16 border-b-2 border-blue align-baseline" />
              by seasonal temperature shifts rather than by available food
              sources.
            </p>

            <ul className="mt-5 space-y-2">
              {CHOICES.map((choice, i) => (
                <li
                  key={choice.label}
                  className={`flex min-h-11 items-center gap-3 rounded-[2px] border px-3 py-2 text-sm ${
                    i === 0
                      ? "border-blue bg-blue/10 text-text"
                      : "border-divider text-text-2"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${
                      i === 0 ? "border-blue text-blue" : "border-divider text-text-3"
                    }`}
                  >
                    {choice.label}
                  </span>
                  {choice.text}
                </li>
              ))}
            </ul>

            <div className="mt-5 flex items-center justify-between border-t border-divider pt-4">
              <span className="text-sm text-text-3">Back</span>
              <span className="flex min-h-9 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent">
                Next
              </span>
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}

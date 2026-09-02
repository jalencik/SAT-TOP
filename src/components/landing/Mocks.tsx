// The spec's third section, reached from "Mocks" in the nav. Its reference
// screenshot claims four things; two of them are real today (official written
// explanations on every question, automatic filing of wrong answers into the
// Mistakes board) and two are not (adaptive Module 2, the Desmos panel), so
// those two carry the same Coming soon pill the Features grid uses.
//
// The spec's fourth bullet named a competitor's product as a style reference.
// That is theirs, not ours, so the bullet says what we actually do instead.

const CHECKLIST: { label: string; live: boolean }[] = [
  { label: "The official written explanation on every question", live: true },
  { label: "Wrong answers file themselves into your Mistakes board", live: true },
  { label: "Adaptive Module 2 difficulty", live: false },
  { label: "Desmos graphing calculator built in", live: false },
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
          <p className="mt-4 max-w-lg text-base leading-7 text-text-2">
            Same layout, same timer, same pacing. The difference is what
            happens after you answer: every question opens the official written
            explanation, and anything you got wrong files itself away for you
            to come back to.
          </p>

          <ul className="mt-8 space-y-3">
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

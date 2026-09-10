import { buildTelegramLink, courseEnrollMessage } from "@/lib/landing-data";
import { formatUzs, type CoursesSection } from "@/lib/site-content";

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m5 12.5 4.2 4.2L19 7" />
    </svg>
  );
}

export function Courses({ content }: { content: CoursesSection }) {
  if (content.items.length === 0) return null;

  return (
    <section
      id="courses"
      className="border-t border-divider bg-canvas px-4 py-16 sm:px-6 sm:py-24 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <p className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
          {content.eyebrow}
        </p>
        <h2 className="mt-3 font-heading text-2xl leading-tight font-semibold tracking-tight text-text sm:text-4xl">
          {content.heading}
        </h2>

        <div className="mt-10 grid items-stretch gap-5 lg:grid-cols-3">
          {content.items.map((course) => (
            <article
              key={course.id}
              className="relative flex flex-col border border-divider bg-surface p-5 sm:p-6"
            >
              {course.badge !== "" && (
                <span className="absolute top-0 right-5 -translate-y-1/2 rounded-[2px] bg-blue-button px-2 py-1 text-xs font-medium text-on-accent sm:right-6">
                  {course.badge}
                </span>
              )}

              <h3 className="font-heading text-xl font-semibold text-text">
                {course.title}
              </h3>
              {course.subtitle !== "" && (
                <p className="mt-1.5 text-sm font-medium text-blue">
                  {course.subtitle}
                </p>
              )}
              {course.summary !== "" && (
                <p className="mt-3 text-sm leading-6 text-text-2">
                  {course.summary}
                </p>
              )}

              {course.highlights.length > 0 && (
                <ul className="mt-5 space-y-2.5">
                  {course.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-3.5 w-3.5 shrink-0 text-green" />
                      <span className="text-sm leading-5 text-text-2">{item}</span>
                    </li>
                  ))}
                </ul>
              )}

              {course.bestFor.length > 0 && (
                <div className="mt-5 border-t border-divider pt-4">
                  {course.bestForLabel !== "" && (
                    <p className="font-heading text-[0.6875rem] font-semibold tracking-[0.14em] text-text-3 uppercase">
                      {course.bestForLabel}
                    </p>
                  )}
                  <ul className="mt-2 space-y-1.5">
                    {course.bestFor.map((item) => (
                      <li key={item} className="text-sm leading-5 text-text-2">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {course.goal !== "" && (
                <p className="mt-5 border-l-2 border-green pl-3 text-sm leading-5 text-text-2">
                  {course.goal}
                </p>
              )}

              {/* mt-auto pins price and action to the bottom edge so the three
                  cards line up however uneven the copy above them is. */}
              <div className="mt-auto pt-7">
                <dl className="space-y-2">
                  {course.prices.map((price) => (
                    <div
                      key={`${price.amount}-${price.note}`}
                      className="flex flex-wrap items-baseline gap-x-2"
                    >
                      <dt className="font-heading text-xl font-semibold text-text">
                        {formatUzs(price.amount)}
                      </dt>
                      {price.note !== "" && (
                        <dd className="text-xs text-text-3">{price.note}</dd>
                      )}
                    </div>
                  ))}
                </dl>

                <a
                  href={buildTelegramLink(courseEnrollMessage(course.title))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-[2px] bg-blue-button px-5 text-base font-medium text-on-accent transition-[filter] hover:brightness-110"
                >
                  Enroll now
                  <span aria-hidden>&rarr;</span>
                </a>
              </div>
            </article>
          ))}
        </div>

        {/* THE CAP IS 28em HERE AND 34em EVERYWHERE ELSE, ON PURPOSE.
            Measured at 1280: this footnote set 81 characters on ONE line.
            Its line box was 467.7px, not the 1152px the container gives it -
            the sentence simply is not long enough to fill the column - so
            "cap the container" would have done nothing at all.
            34em (408px at 12px) does cap it to 72 characters, and breaks the
            line between "SAT" and "TOP": the brand name split across two
            lines is a worse defect than the long line was. 32em leaves
            "SAT TOP team." alone on a 13-character second line. 28em (336px)
            is the widest cap that breaks after "Telegram", giving 53 + 28
            characters with the name intact - which is exactly how the phone
            has always rendered this sentence, so desktop now matches it and
            375px is untouched (the column there is 343px, and both lines
            already fit inside 336px). */}
        <p className="mt-6 max-w-[28em] text-xs text-text-3">
          Prices are in Uzbek so&apos;m. Enrolling opens a Telegram message to
          the SAT TOP team.
        </p>
      </div>
    </section>
  );
}

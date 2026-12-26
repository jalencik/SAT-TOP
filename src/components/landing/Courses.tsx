import type { SVGProps } from "react";
import { ArrowRightIcon, CheckIcon } from "@/components/app/icons";
import { Section, SectionTitle } from "@/components/landing/Section";
import { buildTelegramLink, courseEnrollMessage } from "@/lib/landing-data";
import { formatUzs, type CoursesSection } from "@/lib/site-content";

// What the course is for, marked with the flag on the summit.
function GoalFlag(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M6 21V4l12 4.5L6 13" />
    </svg>
  );
}

export function Courses({ content }: { content: CoursesSection }) {
  if (content.items.length === 0) return null;

  return (
    <Section id="courses">
      <SectionTitle>{content.heading}</SectionTitle>
      {/* Said first, before any price (Dec 26 audit, F-127): the Uzbek page
          says it and this one did not, so a visitor could think the question
          bank costs money. */}
      <p data-reveal-item="" className="mt-4 max-w-2xl text-base leading-relaxed text-pretty text-text-2 sm:text-lg">
        Practice on the site is free: the question bank, the mocks and the past papers, with no card needed. The prices
        below are for live lessons with a teacher.
      </p>

      <div className="mt-8 grid items-stretch gap-4 sm:mt-10 lg:grid-cols-3 lg:gap-5">
        {content.items.map((course, i) => (
          <article key={course.id} data-reveal-item={String((i % 3) * 90)} className="flex flex-col rounded-card bg-surface p-5 sm:p-7">
            {course.badge !== "" && (
              <p className="mb-3 self-start rounded-chip bg-picked px-2.5 py-1 text-sm font-medium text-on-picked">
                {course.badge}
              </p>
            )}
            {/* A dash belongs to the end of a line, never to the start of one. */}
            <h3 className="font-heading text-xl leading-snug font-semibold text-balance text-text">
              {course.title.replace(/ — /g, "\u00a0— ")}
            </h3>
            {course.subtitle !== "" && <p className="mt-1 text-base text-pretty text-text-2">{course.subtitle}</p>}

            {/* THE PRICE STANDS RIGHT UNDER THE NAME. The menu calls this section
                "Pricing", and on a phone the price used to come after two lists,
                more than a screen further down. */}
            <dl className="mt-4 space-y-1.5">
              {course.prices.map((price) => (
                <div key={`${price.amount}-${price.note}`} className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="font-heading text-xl font-semibold text-text">{formatUzs(price.amount)}</dt>
                  {price.note !== "" && <dd className="text-base text-text-2">{price.note}</dd>}
                </div>
              ))}
            </dl>

            {course.summary !== "" && (
              <p className="mt-4 text-base leading-relaxed text-pretty text-text">{course.summary}</p>
            )}

            {course.highlights.length > 0 && (
              <ul className="mt-5 space-y-2">
                {course.highlights.map((item) => (
                  <li key={item} className="flex gap-2.5 text-base leading-normal text-text-2">
                    <CheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-green" strokeWidth={2} />
                    <span className="min-w-0">{item}</span>
                  </li>
                ))}
              </ul>
            )}

            {course.bestFor.length > 0 && (
              <div className="mt-6">
                {course.bestForLabel !== "" && <p className="font-semibold text-text">{course.bestForLabel}</p>}
                <ul className="mt-1.5 space-y-1.5">
                  {course.bestFor.map((item) => (
                    <li key={item} className="text-base leading-normal text-text-2">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {course.goal !== "" && (
              <p className="mt-6 flex gap-2.5 text-base leading-normal text-text">
                <GoalFlag className="mt-0.5 h-5 w-5 shrink-0" />
                <span className="min-w-0">{course.goal}</span>
              </p>
            )}

            {/* mt-auto puts the button on the bottom edge, so the three cards
                line up however uneven the words above it are. */}
            <div className="mt-auto pt-7">
              <a
                href={buildTelegramLink(courseEnrollMessage(course.title))}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-blue-button px-5 text-base font-medium text-on-accent hover:brightness-110"
              >
                Enroll now
                <ArrowRightIcon className="h-5 w-5" strokeWidth={2} />
              </a>
            </div>
          </article>
        ))}
      </div>

      {/* 28em and not the 34em of longer texts: at 34em this sentence breaks
          between SAT and TOP, and at 32em it leaves "SAT TOP team." alone. */}
      <p className="mt-5 max-w-[28em] text-xs text-text-3">
        Prices are in Uzbek so&apos;m. Enrolling opens a Telegram message to the SAT TOP team.
      </p>
    </Section>
  );
}

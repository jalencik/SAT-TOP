import Image from "next/image";
import { buildTelegramLink, teacherBookingMessage } from "@/lib/landing-data";
import type { TeachersSection } from "@/lib/site-content";

export function Teachers({ content }: { content: TeachersSection }) {
  if (content.items.length === 0) return null;

  return (
    <section
      id="teachers"
      className="border-t border-divider bg-canvas px-4 py-16 sm:px-6 sm:py-24 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <p className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
          {content.eyebrow}
        </p>
        <h2 className="mt-3 font-heading text-2xl leading-tight font-semibold tracking-tight text-text sm:text-4xl">
          {content.heading}
        </h2>

        {/* The spec's reference uses a carousel because that school has a lot
            of teachers. Three fit on one screen, and a carousel on a phone
            hides two thirds of your proof behind a swipe nobody makes. */}
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {content.items.map((teacher) => (
            <article
              key={teacher.id}
              // Pinned dark, like the hero: these are photographs, and a
              // translucent light panel over a dark portrait leaves dark text
              // sitting on a near-black plate. The spec's own reference does
              // the same thing - cream page, dark photo cards.
              data-theme="dark"
              className="relative isolate overflow-hidden border border-divider bg-canvas"
            >
              <div className="relative aspect-3/4">
                {teacher.photoUrl !== "" && (
                  <Image
                    src={teacher.photoUrl}
                    alt={teacher.name}
                    fill
                    sizes="(min-width: 1024px) 360px, (min-width: 640px) 45vw, 100vw"
                    className="object-cover object-top"
                  />
                )}

                {/* Covers the lower body without hiding it - the founder was
                    specific that the shape should still read through. */}
                <div className="absolute inset-x-0 bottom-0 bg-canvas/85 px-4 pt-4 pb-4">
                  {/* Name on its own line, score paired with the role beneath.
                      Sharing one row truncated "Omadbek Abdumannobov" at three
                      columns - a teacher's name is the last thing on this page
                      that should be cut off to fit. */}
                  <h3 className="font-heading text-base leading-tight font-semibold text-balance text-text">
                    {teacher.name}
                  </h3>
                  <div className="mt-1 flex items-baseline justify-between gap-3">
                    {teacher.role !== "" ? (
                      <p className="min-w-0 truncate text-xs text-blue">
                        {teacher.role}
                      </p>
                    ) : (
                      <span />
                    )}
                    <span className="shrink-0 font-heading text-sm font-semibold whitespace-nowrap text-text">
                      {teacher.scoreLabel}
                    </span>
                  </div>

                  {teacher.blurb !== "" && (
                    <p className="mt-2.5 text-xs leading-5 text-text-2">
                      {teacher.blurb}
                    </p>
                  )}

                  {teacher.highlight !== "" && (
                    <p className="mt-3 border-l-2 border-blue pl-2.5 text-xs leading-5 text-text-2 italic">
                      {teacher.highlight}
                    </p>
                  )}

                  <a
                    href={buildTelegramLink(teacherBookingMessage(teacher.name))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3.5 flex min-h-11 items-center justify-center rounded-[2px] border border-input-border text-sm font-medium text-text transition-colors hover:border-text-3"
                  >
                    Book a lesson
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

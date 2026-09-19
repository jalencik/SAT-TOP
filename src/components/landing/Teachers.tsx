import Image from "next/image";
import { bookALessonHref } from "@/lib/lesson-signup-content";
import type { TeachersSection } from "@/lib/site-content";

// HOW MANY CARDS GO ACROSS, DECIDED FROM HOW MANY TEACHERS THERE ARE.
//
// The section shipped as a fixed three-across grid, and the founder then
// published a fourth teacher. Measured on production at 1280px wide: three
// cards on a row at y=4036 and the fourth alone at y=4550, with two thirds of
// that second row empty. It is the single most visible reason the section
// reads as unfinished, and it comes back every time the teacher count is not
// a multiple of three - so the fix is a rule about counts, not a new number
// typed in beside the old one.
//
// The rule is one sentence: no teacher ever sits alone on a row. Each option
// below states the columns it uses at each width and carries the finished
// class string that produces them; the first option that strands nobody wins.
// The strings are written out whole on purpose. Tailwind finds classes by
// scanning source text, so a class assembled with `${}` has no CSS behind it
// and the grid would collapse to one column with nothing in the build to say
// why.
//
// Ordered by how the section is meant to look, best first, with the widths
// worked out at a 1280px window (a 1152px container, 20px gaps):
//
//   three across  371px cards - the shape the section was designed around
//   two across    438px cards, capped at 896px and centred. Uncapped they
//                 would stretch to 566px, and the portraits in
//                 public/teachers are 275 to 480 pixels wide on disk, so
//                 past roughly 480 a bigger card only buys a softer face.
//   four across   273px cards, 364px tall - and the name, role, score,
//                 blurb, quote and 44px button leave barely a strip of the
//                 photograph showing above them. Last resort, and only for
//                 counts nothing else can rescue.
export const TEACHER_GRIDS = [
  { sm: 2, lg: 3, className: "mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" },
  { sm: 2, lg: 2, className: "mt-10 mx-auto grid gap-5 sm:max-w-4xl sm:grid-cols-2" },
  {
    sm: 1,
    lg: 3,
    className:
      "mt-10 mx-auto grid gap-5 sm:max-w-md sm:grid-cols-1 lg:max-w-none lg:grid-cols-3",
  },
  {
    sm: 1,
    lg: 4,
    className:
      "mt-10 mx-auto grid gap-5 sm:max-w-md sm:grid-cols-1 lg:max-w-none lg:grid-cols-4",
  },
] as const;

// One teacher is its own case: a lone portrait stretched across 1152px is not
// a card, it is a banner.
export const SOLO_GRID = "mt-10 mx-auto grid max-w-sm gap-5";

const leavesOneAlone = (count: number, columns: number) =>
  columns > 1 && count % columns === 1;

/**
 * The grid class for a teacher list of this length.
 *
 * An option is rejected if it would strand a single card at any width, and
 * also if it lays out more columns than there are teachers - two cards in a
 * three-column grid are not stranded, but they do leave a third of the row
 * visibly empty.
 *
 * Thirteen teachers is the one count this cannot rescue: thirteen leaves
 * exactly one over in two columns, in three and in four alike, so there is
 * nothing to choose between and the ordinary three-up grid wins. The same
 * goes for 25 and 37 - the counts one past a multiple of twelve.
 * tests/landing-teachers.test.ts runs this over every count up to 24.
 */
export function teacherGridClass(count: number): string {
  if (count <= 1) return SOLO_GRID;
  const fits = TEACHER_GRIDS.find(
    (option) =>
      option.sm <= count &&
      option.lg <= count &&
      !leavesOneAlone(count, option.sm) &&
      !leavesOneAlone(count, option.lg),
  );
  return (fits ?? TEACHER_GRIDS[0]).className;
}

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
            hides two thirds of your proof behind a swipe nobody makes. How
            many go across is decided from the count - see teacherGridClass
            above for why. */}
        <div className={teacherGridClass(content.items.length)}>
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
                    // One value has to cover every layout teacherGridClass can
                    // pick, so it is the WIDEST card any of them produces:
                    // 438px in the two-up grid at 1280, against 371px
                    // three-up and 273px four-up. Erring wide is free here and
                    // erring narrow is not - Next never upscales
                    // (withoutEnlargement is set in its own image optimizer),
                    // and these portraits are 275 to 480 pixels wide on disk,
                    // so asking for more than the file holds returns the file.
                    // Asking for less returns a smaller crop stretched over a
                    // 438px card, on a page whose whole job is faces.
                    sizes="(min-width: 1024px) 448px, (min-width: 640px) 50vw, 100vw"
                    className="object-cover object-top"
                  />
                )}

                {/* Covers the lower body without hiding it - the founder was
                    specific that the shape should still read through. The top
                    border is the difference between a plate laid over the
                    photograph and a wash that ran out: without it the panel
                    ends on an invisible seam halfway down a person, which is
                    most of why the section read as unfinished. One divider
                    line, no gradient - the hero owns the page's only one. */}
                <div className="absolute inset-x-0 bottom-0 border-t border-divider bg-canvas/85 px-4 pt-4 pb-4">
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

                  {/* text-pretty: at the live four-teacher layout this is
                      three or four lines of 12px text in a 406px column, and
                      it asks the browser not to end such a paragraph on a
                      single stranded word. Nothing about the text changes,
                      and a browser that ignores it breaks the lines exactly
                      as it does today. */}
                  {teacher.blurb !== "" && (
                    <p className="mt-2.5 text-xs leading-5 text-pretty text-text-2">
                      {teacher.blurb}
                    </p>
                  )}

                  {teacher.highlight !== "" && (
                    <p className="mt-3 border-l-2 border-blue pl-2.5 text-xs leading-5 text-pretty text-text-2 italic">
                      {teacher.highlight}
                    </p>
                  )}

                  {/* THIS USED TO OPEN TELEGRAM with a pre-written sentence.
                      It now goes to /book-a-lesson carrying this teacher's
                      slug, so the page can greet the student by the mentor
                      they picked and the mentor learns they were asked for -
                      neither of which survived a student opening a chat
                      window, retyping something else and never sending it.
                      bookALessonHref builds the URL; the route and the
                      parameter name are stated once, in
                      src/lib/lesson-signup-content.ts.

                      A plain <a> rather than next/link, matching the other
                      links out of this section: this is a server component
                      inside a page whose tests load this module directly, and
                      the destination is a small static form, not a screen the
                      student is coming back from. */}
                  <a
                    href={bookALessonHref(teacher.id)}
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

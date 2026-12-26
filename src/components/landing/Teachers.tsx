import Image from "next/image";
import { Section, SectionTitle } from "@/components/landing/Section";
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
    <Section id="teachers">
      <SectionTitle>{content.heading}</SectionTitle>

        {/* The spec's reference uses a carousel because that school has a lot
            of teachers. Three fit on one screen, and a carousel on a phone
            hides two thirds of your proof behind a swipe nobody makes. How
            many go across is decided from the count - see teacherGridClass
            above for why. */}
        <div className={teacherGridClass(content.items.length)}>
          {content.items.map((teacher, i) => (
            <article
              data-reveal-item={String((i % 3) * 90)}
              key={teacher.id}
              // Dark in both themes: this is a photograph with words on it, and
              // a pale plate over a dark portrait would leave dark words on
              // near-black.
              data-theme="dark"
              className="flex flex-col overflow-hidden rounded-card bg-surface"
            >
              <div className="relative aspect-5/6">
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
              </div>

              {/* THE PLATE LIES OVER THE LOWER BODY AND NEVER OVER A FACE. The
                  founder asked for it and for the shape to read through it, so
                  its first 5rem cover the foot of the photograph and the rest
                  stands under it. The whole of it used to lie on the photograph,
                  and a longer text climbed up to the chin. */}
              <div className="relative -mt-20 flex flex-1 flex-col bg-surface/85 px-5 pt-4 pb-5">
                {/* The name has a line of its own. Beside the score it was cut
                    off at three columns, and a teacher's name is the last
                    thing on this page to cut off. */}
                <h3 className="font-heading text-lg leading-tight font-semibold text-balance text-text">
                  {teacher.name}
                </h3>
                <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-base text-text-2">
                  <span>{teacher.role}</span>
                  <span className="font-heading font-semibold whitespace-nowrap text-text">{teacher.scoreLabel}</span>
                </p>

                {teacher.blurb !== "" && (
                  <p className="mt-3 text-sm leading-normal text-pretty text-text-2">{teacher.blurb}</p>
                )}
                {teacher.highlight !== "" && (
                  <p className="mt-2 text-sm leading-normal font-medium text-pretty text-text">{teacher.highlight}</p>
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
                <div className="mt-auto pt-4">
                  <a
                    href={bookALessonHref(teacher.id)}
                    className="flex min-h-12 items-center justify-center rounded-control border border-input-border text-base font-medium text-text hover:bg-lift"
                  >
                    Book a lesson
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
    </Section>
  );
}

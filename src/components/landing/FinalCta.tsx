import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";

// The spec's closing panel. Its heading and button are the founder's exact
// words. Its subheading is not: the original read "Join thousands of students
// climbing toward 1500+", and fifteen students have sat the exam so far. The
// line below keeps the same promise without the headcount.
export function FinalCta() {
  return (
    <section
      data-theme="dark"
      className="border-t border-divider bg-canvas px-4 py-20 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-divider bg-surface">
          <MountainMark className="h-9 w-9 text-text" title="SAT TOP" />
        </span>

        {/* text-2xl, not text-[1.75rem]. Every other section heading on this
            page is text-2xl sm:text-4xl; this one was 28px at 375px while the
            five above it were 24px, so the page had a sixth heading size that
            existed only in its last panel. Measured on the live page before
            the change: 24px x5, then 28px here. */}
        <h2 className="mt-7 font-heading text-2xl leading-tight font-semibold tracking-tight text-text sm:text-4xl">
          Your summit is one plan away.
        </h2>

        {/* "Climb toward 1500+ ... and the mentors who got there first" was
            the same claim tests/truth.test.ts had already pinned out of
            Hero.tsx, shipping one component over. Of the four teachers
            published two sections above, two are past 1500 and two are not -
            one of those is an EBRW-only 710+, a section score, not a total -
            so a visitor could disprove "the mentors who got there first" by
            scrolling up. No SAT-shaped number is typed on this page any more;
            the only score it shows is read from that list (Hero.tsx's badge),
            and truth.test.ts now covers this file too. */}
        <p className="mt-4 max-w-md text-base leading-7 text-text-2">
          Climb with the question bank, the past papers, the full-length mocks,
          and the mentors who have already sat this exam.
        </p>

        {/* YELLOW, ONCE. This panel used to spend it twice - on "summit" above
            and on this button - and its old note called that "the whole budget
            CLAUDE.md allows per screen". It was not: the nav is sticky, so its
            yellow SAT TOP lockup is on this screen too, and the footer lockup
            sits just below this panel. Counted on the live page at 1280 with a
            900px viewport, the last screen carried FOUR yellow elements. The
            word gives its yellow up so the action keeps it. */}
        <Link
          href="/sign-in"
          className="mt-8 flex min-h-12 items-center justify-center gap-2 rounded-[2px] bg-yellow px-7 text-base font-semibold text-canvas transition-[filter] hover:brightness-105"
        >
          Start free &mdash; no card
          <span aria-hidden>&rarr;</span>
        </Link>
      </div>
    </section>
  );
}

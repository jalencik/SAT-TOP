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

        <h2 className="mt-7 font-heading text-[1.75rem] leading-tight font-semibold tracking-tight text-text sm:text-4xl">
          Your <span className="text-yellow">summit</span> is one plan away.
        </h2>

        <p className="mt-4 max-w-md text-base leading-7 text-text-2">
          Climb toward 1500+ with the question bank, the courses, and the
          mentors who got there first.
        </p>

        {/* Yellow lands exactly twice on this panel - "summit" above and this
            button - which is the whole budget CLAUDE.md allows per screen, and
            spends it on the word and the action that matter most. */}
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

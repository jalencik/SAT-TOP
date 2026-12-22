import { Mountain } from "@/components/climb/Mountain";
import { StartLink } from "@/components/landing/StartLink";

// THE END OF THE WAY: the mountain the page began under, with the climber on
// the summit. The title is the founder's own.
//
// NO HEADCOUNT AND NO SCORE IN THE WORDS. "Join thousands of students climbing
// toward 1500+" was wrong twice over: fifteen students have sat the exam with
// us so far, and not every mentor on this page is past 1500. truth.test.ts keeps
// typed scores out of here.
export function FinalCta() {
  return (
    <section className="relative isolate overflow-hidden bg-sky text-sky-ink">
      <Mountain
        climb={{ height: 1, label: "You, test day", flag: "Your target score" }}
        className="lg:h-[max(520px,30vw)]"
      />
      {/* The forest runs into the footer, not into the page. */}
      <div aria-hidden="true" className="mountain-foot absolute inset-x-0 bottom-0 -z-10 h-14 [--foot:var(--color-bar)]" />
      <div className="mx-auto w-full max-w-6xl px-5 pt-12 pb-[20.5rem] sm:px-8 lg:min-h-[35rem] lg:pt-24 lg:pb-16">
        <div className="max-w-[34rem]">
          <h2 className="font-heading text-[1.75rem] leading-tight font-semibold text-balance sm:text-[2.75rem]">
            Your summit is one plan away.
          </h2>
          <p className="mt-4 max-w-[28rem] text-[1.0625rem] leading-relaxed text-pretty text-sky-ink-2 lg:text-lg">
            Climb with the question bank, the past papers, the full-length mocks, and the mentors who have already sat
            this exam.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row lg:mt-8">
            <StartLink>Start free, no card needed</StartLink>
          </div>
        </div>
      </div>
    </section>
  );
}

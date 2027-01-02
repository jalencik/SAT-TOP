import { ClimbBanner } from "@/components/climb/ClimbBanner";
import { CountUp } from "@/components/landing/CountUp";
import { StartLink } from "@/components/landing/StartLink";
import { getQuestionCount, getTopMentorScore, type ResultsStats } from "@/lib/site-content";

// THE FIRST SCREEN: the owner's climb, a student near the summit of the dusk
// mountain. FinalCta closes the page on the summit at night.
//
// EVERY FIGURE IS READ, NEVER TYPED. The bank is counted on every render, the
// average and the gain come from the students published further down, and the
// mentor score from the teachers published there. A number that can't be read
// is left out, not guessed.
export async function Hero({ stats }: { stats: ResultsStats }) {
  const [questionCount, topScore] = await Promise.all([getQuestionCount(), getTopMentorScore()]);
  const questions = questionCount === null ? null : questionCount.toLocaleString("en-US");

  return (
    <>
      {/* THE OWNER'S JANUARY 2027 HERO: "Climb to your 1500+" over the dusk
          mountain, the climber near the summit with the flag. The menu above is
          65px high and floats over the sky. The drawing is code
          (components/climb), so it costs no picture download. */}
      <section className="relative isolate -mt-[65px] overflow-hidden pt-[65px] text-white">
        <ClimbBanner stage="base" height={0.93} alive pose="wave" />
        {/* On a phone the words stand over the sky and 20rem is kept free for
            the mountain under them. From md they stand beside it. */}
        <div className="mx-auto w-full max-w-6xl px-5 pt-8 pb-[calc(80vw-1rem)] sm:px-8 md:min-h-[38rem] md:pt-16 md:pb-24 lg:min-h-[42rem] lg:pt-20">
          <div className="hero-words max-w-[34rem]">
            <h1 className="hero-in font-heading text-[2.5rem] leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl lg:text-[4.25rem]">
              Climb to your <span className="text-yellow">1500+</span>
            </h1>
            <p style={{ ["--d" as string]: "90ms" }} className="hero-in mt-5 max-w-[28rem] text-[1.0625rem] leading-relaxed text-pretty text-white/90 lg:text-lg">
              Mock tests, daily practice and lessons for the Digital SAT
              {questions === null ? "" : `, with ${questions} questions explained`}. One step higher every day.
              {topScore === null
                ? " Taught by mentors who sat this exam themselves."
                : ` Taught by mentors who scored up to ${topScore}.`}
            </p>
            <div style={{ ["--d" as string]: "180ms" }} className="hero-in mt-7 flex flex-col gap-3 sm:flex-row sm:items-center lg:mt-9">
              <StartLink>Take a free mock test</StartLink>
              <a
                href="#climb"
                className="flex min-h-14 items-center justify-center rounded-card border-2 border-white/85 px-5 font-semibold text-white transition-colors hover:bg-white/10"
              >
                See the 30-day climb
              </a>
            </div>
            <a
              href="#level-check"
              style={{ ["--d" as string]: "260ms" }}
              className="hero-in mt-4 inline-flex min-h-11 items-center font-medium text-white/90 underline decoration-white/40 underline-offset-4 hover:decoration-white"
            >
              Or find your level in one minute
            </a>
          </div>
        </div>
      </section>

      {/* Three facts, each with what it was counted over. Nothing is drawn for
          the bank when it could not be counted. */}
      <section aria-label="SAT TOP in numbers" className="bg-canvas">
        <dl className="mx-auto flex w-full max-w-6xl justify-between gap-4 px-5 pt-6 pb-2 sm:gap-8 sm:px-8 sm:pt-10">
          {questions !== null && <Figure value={questions} label="questions with explanations" />}
          <Figure value={String(stats.averageScore)} label={`average score of ${stats.studentCount} students`} />
          <Figure value={`+${stats.averageImprovement}`} label="points gained on average" />
        </dl>
      </section>
    </>
  );
}

// The name of a figure comes before the figure for a screen reader, and under
// it on the screen: that is what flex-col-reverse is for.
function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex max-w-[12rem] min-w-0 flex-col-reverse justify-end gap-1">
      <dt className="text-sm leading-snug text-balance text-text-2 sm:text-base">{label}</dt>
      <dd className="font-heading text-[1.375rem] leading-tight font-semibold text-text sm:text-4xl">
        <CountUp value={value} />
      </dd>
    </div>
  );
}

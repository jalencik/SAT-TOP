import { Mountain } from "@/components/climb/Mountain";
import { CountUp } from "@/components/landing/CountUp";
import { HeroAtmosphere } from "@/components/landing/HeroAtmosphere";
import { BESIDE_START } from "@/components/landing/start-styles";
import { StartLink } from "@/components/landing/StartLink";
import { getQuestionCount, getTopMentorScore, type ResultsStats } from "@/lib/site-content";

// THE FIRST SCREEN: the same mountain a student sees on Home, with the visitor
// at the foot of it. FinalCta closes the page on the summit.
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
      {/* The menu above is 65px high with its line, and the sky begins under it:
          the menu has no ground of its own there. Same sky in both themes. */}
      <section className="relative isolate -mt-[65px] overflow-hidden bg-sky pt-[65px] text-sky-ink">
        <HeroAtmosphere>
          <div aria-hidden="true" className="hero-parallax absolute inset-0 -z-10">
            {/* Two boxes, two movements: the cursor leans the outer one, the
                scroll sinks this one (globals.css, hero-scroll). */}
            <div className="hero-scroll absolute inset-0">
              <Mountain
                motion="here"
                climb={{ height: 0, label: "You, today", flag: "Your target score" }}
                className="lg:h-[max(520px,30vw)]"
              />
            </div>
          </div>
        </HeroAtmosphere>
        {/* The page's navy over the last rows of the forest. It stays where it is
            while the mountain leans, so no edge ever shows. */}
        <div aria-hidden="true" className="mountain-foot absolute inset-x-0 bottom-0 -z-10 h-5" />

        {/* On a phone the words stand over the mountain, and 19rem of sky and
            rock are kept free under them. From lg they stand beside it. */}
        <div className="mx-auto w-full max-w-6xl px-5 pt-4 pb-[19rem] sm:px-8 sm:pt-8 lg:min-h-[35rem] lg:pt-14 lg:pb-16">
          <div className="hero-words max-w-[34rem]">
            <h1 className="hero-in font-heading text-[2.125rem] leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.375rem]">
              Reach your target SAT score.
            </h1>
            <p style={{ ["--d" as string]: "90ms" }} className="hero-in mt-4 max-w-[30rem] text-[1.0625rem] leading-relaxed text-pretty text-sky-ink-2 lg:mt-5 lg:text-lg">
              Practice {questions === null ? "" : `${questions} `}Digital SAT questions with official
              explanations, take full-length mocks and work through released past papers.{" "}
              {topScore === null
                ? "Taught by mentors who sat this exam themselves."
                : `Taught by mentors who scored up to ${topScore}.`}
            </p>
            <div style={{ ["--d" as string]: "180ms" }} className="hero-in mt-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4 lg:mt-8">
              <StartLink>Start practicing free</StartLink>
              <a
                href="#results"
                className={BESIDE_START}
              >
                See student results
              </a>
            </div>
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

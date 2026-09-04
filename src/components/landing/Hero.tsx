import Image from "next/image";
import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";
import { getQuestionCount, type ResultsStats } from "@/lib/site-content";

export async function Hero({ stats }: { stats: ResultsStats }) {
  // Counted from the bank on every render rather than typed in here. If the
  // count cannot be read, the sentence simply does without it.
  const questionCount = await getQuestionCount();

  return (
    // data-theme="dark" pins this one panel to the dark palette. The founder's
    // background is a photograph of a night sky over a summit; there is no
    // opacity at which dark text on it is readable, so the hero stays dark in
    // both themes and the page flips from the section below down.
    // -mt-16/pt-16 slides the panel up under the sticky nav so the bar floats
    // on the photograph rather than on a 64px strip of empty canvas.
    <section
      data-theme="dark"
      className="relative isolate -mt-16 overflow-hidden bg-canvas pt-16"
    >
      <Image
        src="/hero-summit.webp"
        alt=""
        fill
        priority
        // priority alone no longer sets fetchpriority in Next 16.3. Read
        // get-img-props.js: `priority` disables lazy loading and triggers the
        // preload, but fetchPriority is a separate pass-through prop and was
        // undefined here - so the LCP image went out at Low priority and was
        // only upgraded afterwards. Measured on a 375px phone at Slow 4G with
        // 4x CPU throttling: 438ms of the 1,825ms LCP was load DELAY, and
        // Chrome's own LCP checklist failed on exactly this.
        fetchPriority="high"
        // 100vw on a DPR-3 phone asks for the 1200px variant: 69,116 bytes to
        // paint a decorative photograph that is then dimmed to 60% opacity
        // under a bg-canvas/55 wash. Capping the phone request at the 828px
        // variant costs nothing visible on a 375px screen and saves 30,656
        // bytes on the single largest asset of the first visit.
        sizes="(max-width: 768px) 828px, 100vw"
        // Same reasoning: this is atmosphere behind a wash, not a subject
        // anyone inspects. 60 over the default 75 takes another ~6 KB off and
        // is invisible at 60% opacity. Needs images.qualities in
        // next.config.ts - Next 16 rejects any quality not on that list.
        quality={60}
        // Anchored high so the lit peak sits below the headline rather than
        // behind it. Dimmed because the photograph is atmosphere, not subject.
        className="object-cover object-[50%_30%] opacity-60"
      />
      {/* Flat wash for legibility, then a single vertical fade so the
          photograph dissolves into the canvas instead of ending on a seam.
          The only gradient on the page, and it is doing mechanical work. */}
      <div aria-hidden className="absolute inset-0 bg-canvas/55" />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-64 bg-[linear-gradient(to_top,var(--color-canvas),transparent)]"
      />

      <div className="relative mx-auto flex max-w-3xl flex-col items-center px-4 pt-12 pb-14 text-center sm:px-6 sm:pt-16 sm:pb-20">
        <span className="flex h-20 w-20 items-center justify-center rounded-full border border-divider bg-surface/70 sm:h-24 sm:w-24">
          <MountainMark
            className="h-11 w-11 text-text sm:h-[3.25rem] sm:w-[3.25rem]"
            title="SAT TOP"
          />
        </span>

        <p className="mt-7 inline-flex min-h-8 items-center gap-2 rounded-full border border-divider bg-surface/70 px-4 py-1.5 text-xs text-text-2 sm:text-sm">
          <MountainMark className="h-3.5 w-3.5 text-text-3" />
          Founded by mentors who scored 1500+
        </p>

        <h1 className="mt-6 font-heading text-[2rem] leading-[1.12] font-semibold tracking-tight text-text sm:text-5xl lg:text-6xl">
          Reach your Summit
          <MountainMark className="ml-2 inline-block h-[0.62em] w-[0.62em] align-[0.02em] text-yellow" />
          <br className="hidden sm:block" /> with <span className="text-blue">SAT</span>{" "}
          <span className="text-yellow">TOP</span> Community.
        </h1>

        <p className="mt-6 max-w-xl text-base leading-7 text-text-2 sm:text-lg sm:leading-8">
          {questionCount === null
            ? "Real Digital SAT questions"
            : `${questionCount.toLocaleString("en-US")} real Digital SAT questions`}
          , every one with the official written explanation. Live courses from
          mentors who scored 1500+, and a community sitting the same exam as
          you.
        </p>

        <div className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Link
            href="/sign-in"
            className="flex min-h-12 items-center justify-center gap-2 rounded-[2px] bg-yellow px-6 text-base font-semibold text-canvas transition-[filter] hover:brightness-105"
          >
            Start practicing free
            <span aria-hidden>&rarr;</span>
          </Link>
          {/* The spec's second button is "See a sample mock". There is no mock
              exam UI yet, so it points at the strongest thing that is real. */}
          <a
            href="#results"
            className="flex min-h-12 items-center justify-center rounded-[2px] border border-input-border px-6 text-base font-medium text-text transition-colors hover:border-text-3"
          >
            See our results
          </a>
        </div>

        {/* Concrete local proof, above the fold, before any claim about the
            product. Every figure here is the same one the Results section
            reads out of the database. */}
        <dl className="mt-12 grid w-full max-w-lg grid-cols-3 border-t border-divider pt-6 text-left">
          <ProofFigure
            value={stats.studentCount.toLocaleString("en-US")}
            label="students"
          />
          <ProofFigure
            value={stats.averageScore.toLocaleString("en-US")}
            label="average score"
          />
          <ProofFigure
            value={`+${stats.averageImprovement}`}
            label="points gained"
          />
        </dl>
      </div>
    </section>
  );
}

function ProofFigure({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd>
        <span className="block font-heading text-2xl font-semibold text-text sm:text-3xl">
          {value}
        </span>
        <span className="mt-1 block text-xs text-text-3 sm:text-sm">{label}</span>
      </dd>
    </div>
  );
}

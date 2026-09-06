import Image from "next/image";
import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";
import { getQuestionCount, getTopMentorScore, type ResultsStats } from "@/lib/site-content";

export async function Hero({ stats }: { stats: ResultsStats }) {
  // Counted from the bank on every render rather than typed in here. If the
  // count cannot be read, the sentence simply does without it.
  const questionCount = await getQuestionCount();
  // Same rule for the mentor score, and it needed it more. Both lines below
  // used to claim "mentors who scored 1500+", which the Teachers section on
  // this very page disproved: of the four teachers published there, one is
  // 1560, one 1530, one 1470 and one is EBRW 710+ - a section score, not a
  // total. A visitor could disprove the headline claim by scrolling. The
  // number now comes from that same list and says only what it proves: the
  // highest total any of them has published. Null - no published totals, or
  // the row is unreachable - drops the number rather than guessing one.
  const topScore = await getTopMentorScore();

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
        // sizes is in CSS pixels, and the browser multiplies it by
        // devicePixelRatio before choosing a srcset candidate. This audience
        // is on DPR-2 and DPR-3 phones, and the previous value here - 828px,
        // meant to pin phones to the 828w variant - forgot that: 828 x 2 =
        // 1656 selects the 1920w candidate and 828 x 3 = 2484 selects 3840w,
        // and every candidate from 1920w up serves the full 1920-wide source.
        // Measured on sattop.uz: 83,542 bytes, to paint a decorative
        // photograph that is then dimmed to 60% opacity under a bg-canvas/55
        // wash.
        //
        // Next builds the srcset for a `100vw` sizes value from its default
        // deviceSizes, [640, 750, 828, 1080, 1200, 1920, 2048, 3840], and the
        // browser takes the smallest candidate at or above sizes x DPR. At
        // 276px: DPR 1 and 2 (276, 552 device px) take 640w = 19,718 bytes,
        // DPR 3 (828) takes 828w = 32,400 bytes, and nothing above 828w is
        // reachable below 768px wide. 828 device pixels stretched across a
        // 1125-wide DPR-3 screen would be visible on a subject; behind the
        // wash on this one it is not. tests/practice-page.test.ts runs this
        // arithmetic against whatever value is written here.
        sizes="(max-width: 768px) 276px, 100vw"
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
          {topScore === null
            ? "Taught by mentors who sat this exam themselves"
            : `Taught by mentors who scored up to ${topScore}`}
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
          {topScore === null
            ? " mentors who sat this exam themselves"
            : ` mentors who scored up to ${topScore}`}
          , and a community sitting the same exam as you.
        </p>

        <div className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Link
            href="/sign-in"
            className="flex min-h-12 items-center justify-center gap-2 rounded-[2px] bg-yellow px-6 text-base font-semibold text-canvas transition-[filter] hover:brightness-105"
          >
            Start practising free
            <span aria-hidden>&rarr;</span>
          </Link>
          {/* The spec's second button is "See a sample mock". This used to say
              "there is no mock exam UI yet" as the reason it points elsewhere;
              that stopped being true a long time ago - five mocks are
              published, /app/mocks starts them and ExamScreen runs the full
              2h14m - so the comment was the site lying to the next developer
              rather than to a student. The button still points at the results
              because a signed-out visitor cannot open a mock: the honest
              second CTA is the strongest thing they CAN see without an
              account, and the Mocks section two scrolls down already shows
              what the exam screen looks like. */}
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

// One term, one description, said once. This used to carry the label TWICE -
// an sr-only <dt> for the term, and then the same words again as a visible
// span inside the <dd> - so all three figures read out as "students, 1,240
// students". The visible label simply becomes the <dt> it always was.
//
// flex-col-reverse is what keeps the picture identical: a definition list
// needs its <dt> before its <dd> in the DOM, and the design puts the number
// above the word. The margin still reads correctly, because in a reversed
// column an item's margin-top is still on its own top edge - which here is
// the gap under the number.
function ProofFigure({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="mt-1 text-xs text-text-3 sm:text-sm">{label}</dt>
      <dd className="font-heading text-2xl font-semibold text-text sm:text-3xl">{value}</dd>
    </div>
  );
}

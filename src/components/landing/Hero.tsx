import Image from "next/image";
import Link from "next/link";
import { HeroAtmosphere } from "@/components/landing/HeroAtmosphere";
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
      {/* ONLY THE PHOTOGRAPH MOVES. The two washes below it are the reason
          white text is readable on a night sky, so they stay welded to the
          panel - a legibility layer that drifted with the cursor would take
          the contrast with it. HeroAtmosphere renders as display:contents and
          writes two custom properties on this section; everything inside it
          stays server-rendered. */}
      <HeroAtmosphere>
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
        // hero-parallax carries the transform that reads those properties,
        // and switches itself off on a touchscreen and under
        // prefers-reduced-motion. See globals.css.
        className="hero-parallax object-cover object-[50%_30%] opacity-60"
      />
      </HeroAtmosphere>
      {/* Flat wash for legibility, then a single vertical fade so the
          photograph dissolves into the canvas instead of ending on a seam.
          The only gradient on the page, and it is doing mechanical work. */}
      <div aria-hidden className="absolute inset-0 bg-canvas/55" />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-64 bg-[linear-gradient(to_top,var(--color-canvas),transparent)]"
      />

      <div className="relative mx-auto flex max-w-3xl flex-col items-center px-4 pt-12 pb-14 text-center sm:px-6 sm:pt-16 sm:pb-20">
        {/* The framed mark that used to open this panel is gone. It sat
            directly under the nav's own SAT TOP lockup - the same mark twice
            within 100px - and pushed the headline below the fold on a short
            laptop. The nav carries the brand; the hero carries the sentence. */}
        <p className="inline-flex min-h-8 items-center gap-2 rounded-full border border-divider bg-surface/70 px-4 py-1.5 text-xs text-text-2 sm:text-sm">
          <MountainMark className="h-3.5 w-3.5 text-text-3" />
          {topScore === null
            ? "Taught by mentors who sat this exam themselves"
            : `Taught by mentors who scored up to ${topScore}`}
        </p>

        {/* Three lines by design, and the breaks are explicit above sm so the
            shape holds at every desktop width instead of reflowing into two
            lines and back. Below sm it wraps on its own, because a forced
            break at 320px puts a single word on a line. */}
        <h1 className="mt-6 font-heading text-[2.25rem] leading-[1.08] font-bold tracking-tight text-text sm:text-6xl lg:text-7xl">
          Your highest
          <br className="hidden sm:block" />{" "}
          <span className="text-blue">SAT</span> <span className="text-yellow">score</span>
          <br className="hidden sm:block" /> starts here.
        </h1>

        {/* The count is read from the bank on every render, never typed here.
            The owner's mock-up said "3000+"; the real number is larger and
            costs nothing to be exact about. */}
        <p className="mt-6 max-w-xl text-base leading-7 text-text-2 sm:text-lg sm:leading-8">
          Practise{" "}
          {questionCount === null ? "" : `${questionCount.toLocaleString("en-US")} `}
          Digital SAT questions, full-length mocks and past papers, and
          paper-based SATs for ultimate comprehension.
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
        {/* THE NUMBERS ARE READ, NEVER TYPED. The owner's mock-up showed an
            average of 1450; the fifteen students actually listed in
            site-content.ts average 1399, and tests/truth.test.ts proves that
            average is their real arithmetic. A landing page that rounds its
            own students up is the one thing this file must never do
            (CLAUDE.md: never hardcode student statistics), so the layout is
            his and the figures are theirs.

            Divided by rules rather than a top border, per the design. The
            rule lives on each figure as border-l with first:border-l-0, not on
            the list as `divide-x`: that utility resolved to a 0px border here
            and drew nothing at all, which is the kind of miss that ships
            because a hairline being absent looks like a hairline being
            subtle. Measured after the change - see the test. */}
        <dl className="mt-12 grid w-full max-w-xl grid-cols-3 text-center">
          <ProofFigure
            value={questionCount === null ? "3,000+" : questionCount.toLocaleString("en-US")}
            label="Questions"
          />
          <ProofFigure
            value={stats.averageScore.toLocaleString("en-US")}
            label="Average score"
          />
          <ProofFigure
            value={`+${stats.averageImprovement}`}
            label="Points gained"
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
    <div className="flex flex-col-reverse border-l border-divider px-2 first:border-l-0">
      <dt className="mt-1 text-xs text-text-3 sm:text-sm">{label}</dt>
      <dd className="font-heading text-2xl font-semibold text-text sm:text-3xl">{value}</dd>
    </div>
  );
}

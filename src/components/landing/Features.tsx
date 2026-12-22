import type { SVGProps } from "react";
import { SampleChoice } from "@/components/landing/SampleChoice";
import { Section, SectionTitle } from "@/components/landing/Section";

// Hardcoded on purpose - not read from site_content. "I would like you to
// remove features section altogether, admins should not touch features
// section. Features should stay inherent in the website" - the owner's own
// words. What ships and what's still "Coming soon" is a fact about the
// codebase, not something that should drift out of sync with it because
// someone forgot to flip a pill in the admin panel.
type FeatureStatus = "live" | "soon";
type Feature = { id: string; title: string; body: string; status: FeatureStatus };

const FEATURES: { heading: string; items: Feature[] } = {
  heading: "Everything the exam asks of you, in one place.",
  items: [
    {
      // ADDED 2026-09-10, and it is the reason this grid existed at all.
      // CLAUDE.md's first paragraph: "3,287 questions that already have
      // official written explanations. The practice engine is the product."
      // The grid listed the calculator that sits BESIDE a question and never
      // the explanation that opens underneath it, so the one thing the site
      // has that nothing else here does was the one thing it did not say.
      // Backed in tests/truth.test.ts by parseRationale (rationale-parse.ts),
      // ExplanationPanel.tsx, and QuestionScreen mounting it.
      id: "question-bank",
      title: "Every question, explained",
      body: "Answer, then open the official written explanation. Every question in the bank has one.",
      status: "live",
    },
    {
      id: "mocks",
      title: "Real exam-style mocks",
      body: "Full-length mocks under exam conditions: the same modules, the same timing and the same tools.",
      status: "live",
    },
    {
      // ADDED 2026-09-10. The hero has sold past papers since it was rebuilt
      // - "full-length mocks and past papers, and paper-based SATs" - and the
      // grid directly underneath it never mentioned them, so the page
      // contradicted itself within one scroll. The surface is real: a route,
      // a runner, marking and saved attempts, all pinned in truth.test.ts.
      id: "past-papers",
      title: "Real past papers",
      body: "Sit real released past papers section by section, with every answer marked and kept the moment you give it.",
      status: "live",
    },
    {
      // This card used to promise two things that do not exist. "Courses that
      // match your weak points": src/lib/courses.ts has getCourses (filter by
      // subject and published status), getCourseById, getChaptersForCourse and
      // getResourcesForCourse - no recommendation, no weakness input, no
      // per-student ordering anywhere. "Find out what to fix before the next
      // mock": there is no post-mock review screen at all - /app/mocks holds
      // the list and [sessionId] and nothing else, a finished mock's answers
      // stop in mock_answers, and ExamScreen's own "complete" branch tells the
      // student the breakdown and explanations are still to come. Both are
      // pinned in tests/truth.test.ts against the code that would have to
      // exist first.
      //
      // Then it promised a third. "with a quiz and downloadable resources for
      // each course" was written from the CODE - course-quiz.ts and
      // getResourcesForCourse both exist and both render - and the code was
      // never the question. On 2026-09-10 the two published courses held zero
      // quiz questions and zero resources between them, so a student who read
      // that sentence and opened a course found one video and nothing else.
      // It is the only claim on this page a fifteen-year-old can disprove in
      // two taps, and it sits directly under the alumni figures, which are
      // real.
      //
      // So the card now says what a student is actually handed: the video,
      // and the chapter markers on the lessons that carry them - the hedge is
      // deliberate, because CoursePlayer only draws the list when
      // chapters.length > 0 and one of the two courses has none. When the
      // owner fills both tables from the admin panel the quiz and the
      // resources can be claimed again; tests/truth.test.ts explains what has
      // to be true first, and refuses the words until then.
      id: "courses",
      title: "Courses at your own pace",
      body: "Video lessons from our own teachers, with chapter markers where a lesson has them, so you can jump to the part you need.",
      status: "live",
    },
    {
      id: "calculator",
      title: "Built-in Desmos calculator",
      // All three places where math is solved have it: QuestionScreen,
      // ExamScreen and PastPaperRunner. Past papers went without one for a
      // while and this sentence had to say so; truth.test.ts checks each place
      // it names.
      body: "The graphing calculator from test day, built into every math question: practice, past papers and mocks.",
      status: "live",
    },
    {
      // "not flashcard drudgery" sold the section by attacking the thing its
      // OWN second tab does: /app/vocabulary is Word bank / Flashcards /
      // Activate / My library. A student who took the promise at face value
      // and then met a deck of flashcards has caught the site out over
      // something it had no reason to lie about.
      id: "vocabulary",
      title: "Vocabulary, as a game",
      // "use each word in context" describes a feature that does not exist.
      // Activate sends the student's typed definition to the model with one
      // instruction - "score how closely the student's definition matches the
      // saved definition's meaning" (src/lib/vocabulary.ts). It grades a
      // meaning, never a sentence the student wrote using the word.
      body: "Build a word list from the bank, drill it with flashcards, then prove you remember what each one means.",
      status: "live",
    },
    {
      // No score here either. The Teachers section further down this page
      // publishes each mentor's own score, and it did not support "1500+" as
      // a blanket claim - see the note in Hero.tsx, which carried the same
      // sentence twice over.
      id: "live-lessons",
      title: "Individual live lessons",
      body: "Book one-to-one lessons and personal mentorship with the teachers whose scores are published on this page.",
      status: "live",
    },
    {
      // LAST ON PURPOSE, and it stays "soon".
      //
      // It was the SECOND cell of six - top row, directly beside the mocks -
      // so the first thing a visitor read about this product was a caveat.
      // That is the owner's report ("it is saying coming soon for the
      // features already has") looked at from the page's side: the pill was
      // not only in the wrong place, it was outnumbering everything the site
      // does have, because the two biggest shipped surfaces were missing from
      // the grid entirely. The one unbuilt thing now sits in the last cell,
      // after seven that ship.
      //
      // CHECKED, NOT ASSUMED, on 2026-09-10. Half of this sentence IS built:
      // the dashboard takes a test date (setExamDate, ExamCountdown.tsx) and
      // a target score (setTargetScore, TargetScoreCard.tsx). The other half
      // is not, and nothing in the repository writes it - no plan, roadmap,
      // schedule or curriculum module exists anywhere under src, and nothing
      // orders a student's next day of work. So the card keeps the pill, and
      // tests/truth.test.ts now fails any soon card whose sentence names a
      // capability that IS implemented, which is the guard that was missing.
      id: "study-plan",
      title: "A study plan that adapts",
      body: "Tell us your test date and your target, and get a day-by-day plan that changes as you improve.",
      status: "soon",
    },
  ],
};

// Hand-drawn rather than an icon package (CLAUDE.md: no new npm packages) and
// deliberately specific: a timed test screen, a calendar with a stepped path,
// a graphing screen with axes and a curve. Generic glyphs on a feature grid
// are the single clearest tell of a template page.
const base = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function MockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="4.5" width="18" height="15" rx="1" />
      <path d="M3 8.5h18" />
      <circle cx="17.8" cy="6.5" r="1.1" />
      <path d="M6.5 12.5h7M6.5 15.5h4" />
    </svg>
  );
}

function CourseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <path d="M12 4.5 21 8.5l-9 4-9-4 9-4Z" />
      <path d="M6.5 10.8V15c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.2" />
      <path d="M21 8.5v5" />
    </svg>
  );
}

function GraphingIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1" />
      <path d="M7 16.8V7.8M7 16.8h9.8" />
      <path d="M8.4 14.6c2 0 2.3-4.6 4.1-4.6s2 2.6 3.5 2.6" />
    </svg>
  );
}

function VocabIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="2.8" y="5.5" width="10" height="10" rx="1" />
      <rect x="11.2" y="8.5" width="10" height="10" rx="1" />
      <path d="M17.4 3.4v2.4M16.2 4.6h2.4" />
    </svg>
  );
}

function PaperIcon(props: SVGProps<SVGSVGElement>) {
  // A printed booklet with a folded corner: the past papers are paper.
  return (
    <svg {...base} {...props}>
      <path d="M5 3.5h8.5L19 9v11.5H5Z" />
      <path d="M13.5 3.5V9H19" />
      <path d="M8 12.5h7M8 15.5h4.5" />
    </svg>
  );
}

function MentorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="4" width="18" height="13" rx="1" />
      <path d="M8.5 20.5h7" />
      <circle cx="12" cy="9.2" r="2" />
      <path d="M8.6 14.2c.5-1.7 1.8-2.7 3.4-2.7s2.9 1 3.4 2.7" />
    </svg>
  );
}

// One color for all of them: which one it is, the picture says.
const ICONS: Record<string, (p: SVGProps<SVGSVGElement>) => React.JSX.Element> = {
  mocks: MockIcon,
  "past-papers": PaperIcon,
  courses: CourseIcon,
  calculator: GraphingIcon,
  vocabulary: VocabIcon,
  "live-lessons": MentorIcon,
};

export function Features() {
  // The first one is what nothing else here has, so it is shown and not only
  // said. The ones that are built stand under it, and what is still to come is
  // a line at the end: it must never be the first thing a visitor reads.
  const [first, ...others] = FEATURES.items;
  const built = others.filter((feature) => feature.status !== "soon");
  const toCome = others.filter((feature) => feature.status === "soon");

  return (
    <Section id="features">
      <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-14">
        <div>
          <SectionTitle>{FEATURES.heading}</SectionTitle>
          <h3 className="mt-7 font-heading text-xl font-semibold text-balance text-text sm:mt-9 sm:text-2xl">{first.title}</h3>
          <p className="mt-2 max-w-md text-base leading-relaxed text-pretty text-text-2 sm:text-lg">{first.body}</p>
        </div>
        <ExplainedQuestion />
      </div>

      <ul className="mt-12 grid gap-x-10 gap-y-8 sm:mt-16 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3">
        {built.map((feature) => {
          const Icon = ICONS[feature.id] ?? MockIcon;
          return (
            <li key={feature.id} className="flex gap-4 sm:flex-col sm:gap-3">
              <Icon className="h-7 w-7 shrink-0 text-blue" aria-hidden />
              <div>
                <h3 className="text-lg leading-snug font-semibold text-text">{feature.title}</h3>
                <p className="mt-1 text-base leading-relaxed text-pretty text-text-2">{feature.body}</p>
              </div>
            </li>
          );
        })}
      </ul>

      {toCome.map((feature) => (
        <p key={feature.id} className="mt-10 max-w-2xl text-base leading-relaxed text-pretty text-text-2">
          <span className="font-semibold text-text">Coming soon: {feature.title.toLowerCase()}.</span> {feature.body}
        </p>
      ))}
    </Section>
  );
}

// A question after it was checked, with its explanation open: on the white page
// every question stands on. The question is our own, not one from the bank.
function ExplainedQuestion() {
  return (
    <figure data-paper="page" className="rounded-card bg-canvas p-5 text-base sm:p-7">
      <figcaption className="sr-only">
        A drawing of a math question after a wrong answer, with the explanation open under it.
      </figcaption>
      <p className="leading-relaxed">
        Line <i>k</i> has the equation <span className="whitespace-nowrap"><i>y</i> = 4<i>x</i> − 7</span>. What is the
        slope of line <i>k</i>?
      </p>
      <ul className="mt-4 space-y-2">
        <SampleChoice letter="A" look="incorrect">
          −7
        </SampleChoice>
        <SampleChoice letter="B" className="hidden sm:flex">
          7
        </SampleChoice>
        <SampleChoice letter="C" look="correct">
          4
        </SampleChoice>
      </ul>
      <p className="mt-5 font-heading text-lg font-semibold">Explanation</p>
      <p className="mt-1.5 leading-relaxed text-pretty text-text-2">
        In <span className="whitespace-nowrap"><i>y</i> = <i>mx</i> + <i>b</i></span>, the number <i>m</i> is the slope,
        and here it is 4. Choice A is where the line crosses the <i>y</i>-axis, not how steep it is.
      </p>
    </figure>
  );
}

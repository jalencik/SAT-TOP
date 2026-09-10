import type { SVGProps } from "react";

// Hardcoded on purpose - not read from site_content. "I would like you to
// remove features section altogether, admins should not touch features
// section. Features should stay inherent in the website" - the owner's own
// words. What ships and what's still "Coming soon" is a fact about the
// codebase, not something that should drift out of sync with it because
// someone forgot to flip a pill in the admin panel.
type FeatureStatus = "live" | "soon";
type Feature = { id: string; title: string; body: string; status: FeatureStatus };

const FEATURES: { eyebrow: string; heading: string; items: Feature[] } = {
  eyebrow: "Features",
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
      body: "Answer, and the official written explanation opens under the question. Every question in the bank has one.",
      status: "live",
    },
    {
      id: "mocks",
      title: "Real exam-style mocks",
      body: "Practise in the same environment as the real exam, in a pixel-faithful test interface.",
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
      // "every math question" was not true. DesmosCalculator is mounted in
      // QuestionScreen (practice) and ExamScreen (mocks) and nowhere else -
      // Past Papers, which is the most math-heavy surface in the product, has
      // no calculator at all. Naming the two surfaces that do have it is both
      // honest and more useful than a superlative.
      body: "The exact graphing calculator from test day, built into practice and mock exam questions.",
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

function PlanIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="5" width="17" height="15" rx="1" />
      <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
      <path d="M7 13h3l2 3.5h5" />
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

function ExplainedIcon(props: SVGProps<SVGSVGElement>) {
  // A question mark answered by a rule of text underneath it - the shape of
  // the explanation panel, not a generic speech bubble.
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1" />
      <path d="M9.4 8.8a2.6 2.6 0 1 1 3.1 2.6v1.3" />
      <path d="M12.5 15.6h.01" />
      <path d="M6.5 18.2h11" />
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

// Ordered along the spectrum, as the spec asks - every one a design token, no
// raw hex (CLAUDE.md).
//
// YELLOW IS SPENT ONCE HERE, and that is the whole budget this screen has.
// CLAUDE.md allows yellow twice per screen; the nav lockup is sticky, so its
// yellow "TOP" is on every screen of this page and takes the first of the
// two. Measured on the live page at 1280 and 375: exactly one yellow element
// inside this section. Adding a second accent-yellow icon would break the
// rule silently, which is why the two cards added on 2026-09-10 take blue and
// orange and the soon card takes the muted text token rather than a colour.
const ICONS: Record<string, { Icon: (p: SVGProps<SVGSVGElement>) => React.JSX.Element; tone: string }> = {
  "question-bank": { Icon: ExplainedIcon, tone: "text-blue" },
  mocks: { Icon: MockIcon, tone: "text-red" },
  "past-papers": { Icon: PaperIcon, tone: "text-orange" },
  courses: { Icon: CourseIcon, tone: "text-yellow" },
  calculator: { Icon: GraphingIcon, tone: "text-green" },
  vocabulary: { Icon: VocabIcon, tone: "text-blue" },
  "live-lessons": { Icon: MentorIcon, tone: "text-blue-button" },
  // The one thing on this grid that is not built yet is drawn in the same
  // muted token as its own Coming soon pill, so the colour agrees with the
  // caveat instead of competing with the seven cards that do ship.
  "study-plan": { Icon: PlanIcon, tone: "text-text-3" },
};

const TONE_ORDER = [
  "text-red",
  "text-orange",
  "text-yellow",
  "text-green",
  "text-blue",
  "text-blue-button",
];

export function Features() {
  return (
    <section id="features" className="bg-canvas px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <p className="font-heading text-xs font-semibold tracking-[0.18em] text-text-3 uppercase">
          {FEATURES.eyebrow}
        </p>
        <h2 className="mt-3 max-w-2xl font-heading text-2xl leading-tight font-semibold tracking-tight text-text sm:text-4xl">
          {FEATURES.heading}
        </h2>

        {/* A ruled grid, not floating cards. CLAUDE.md puts radius 0 on
            tables; hairlines read as a specification sheet rather than the
            usual three-shadowed-boxes feature strip.
            FOUR COLUMNS AT lg, NOT THREE. A ruled grid only reads as a table
            when every row is full: eight cards in three columns leave a
            half-drawn last row with two cells of hairline and one of nothing,
            which is the single ugliest thing a bordered grid can do. 8 divides
            by 1, 2 and 4, so every row is complete at every breakpoint this
            page has - 8 rows at 375px, 4 rows from sm, 2 rows from lg. */}
        <div className="mt-10 grid border-t border-l border-divider sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.items.map((feature, i) => {
            // Admin-added features fall back to a neutral glyph and keep the
            // spectrum going by position, so the grid never breaks.
            const { Icon, tone } = ICONS[feature.id] ?? {
              Icon: MockIcon,
              tone: TONE_ORDER[i % TONE_ORDER.length],
            };
            return (
              <div
                key={feature.id}
                className="border-r border-b border-divider p-5 sm:p-6"
              >
                <Icon className={`h-6 w-6 ${tone}`} aria-hidden />
                <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="font-heading text-base font-semibold text-text">
                    {feature.title}
                  </h3>
                  {feature.status === "soon" && (
                    <span className="rounded-[2px] border border-divider px-1.5 py-0.5 text-[0.6875rem] text-text-3">
                      Coming soon
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm leading-6 text-text-2">{feature.body}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

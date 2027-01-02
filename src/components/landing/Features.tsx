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
  heading: "Your gear for the climb",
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
      body: "Answer first, then read the official written explanation. Every question in the bank has one.",
      status: "live",
    },
    {
      id: "mocks",
      title: "Full-length mocks",
      body: "Adaptive mocks with the modules, timing and tools of the real exam.",
      status: "live",
    },
    {
      // ADDED 2026-09-10. The hero has sold past papers since it was rebuilt
      // - "full-length mocks and past papers, and paper-based SATs" - and the
      // grid directly underneath it never mentioned them, so the page
      // contradicted itself within one scroll. The surface is real: a route,
      // a runner, marking and saved attempts, all pinned in truth.test.ts.
      id: "past-papers",
      title: "Released past papers",
      body: "Work through past papers from the paper SAT, section by section. Each answer is marked and saved the moment you give it.",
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
      title: "Video courses",
      body: "Video lessons on SAT topics, with chapter markers where a lesson has them.",
      status: "live",
    },
    {
      id: "calculator",
      title: "Desmos, built in",
      // All three places where math is solved have it: QuestionScreen,
      // ExamScreen and PastPaperRunner. Past papers went without one for a
      // while and this sentence had to say so; truth.test.ts checks each place
      // it names.
      body: "The graphing calculator from test day, beside every math question in practice, past papers and mocks.",
      status: "live",
    },
    {
      // "not flashcard drudgery" sold the section by attacking the thing its
      // OWN second tab does: /app/vocabulary is Word bank / Flashcards /
      // Activate / My library. A student who took the promise at face value
      // and then met a deck of flashcards has caught the site out over
      // something it had no reason to lie about.
      id: "vocabulary",
      title: "Vocabulary training",
      // "use each word in context" describes a feature that does not exist.
      // Activate sends the student's typed definition to the model with one
      // instruction - "score how closely the student's definition matches the
      // saved definition's meaning" (src/lib/vocabulary.ts). It grades a
      // meaning, never a sentence the student wrote using the word.
      body: "Build a word list, drill it with flashcards, then show you know what each word means.",
      status: "live",
    },
    {
      // No score here either. The Teachers section further down this page
      // publishes each mentor's own score, and it did not support "1500+" as
      // a blanket claim - see the note in Hero.tsx, which carried the same
      // sentence twice over.
      id: "live-lessons",
      title: "One-to-one lessons",
      body: "Book one-to-one lessons with the teachers whose scores are published on this page.",
      status: "live",
    },
  ],
};

// THE GRID IS A SET OF SMALL SCREENS, NOT A ROW OF ICONS (Dec 26).
// The owner: "this landing page looks vibe coded". Six thin outline icons over
// six grey paragraphs is the clearest tell of a template. So each card now
// SHOWS what it says - a past paper with its answers marked, a curve on the
// graphing screen, a module timer, a flashcard turning over, a lesson video
// with its chapter marks, a week of lesson times - and each drawing plays once
// when its card is scrolled to (globals.css, "THE FEATURE CARDS SHOW WHAT THEY
// SAY"). Before that, or with less motion asked for, it simply shows its last
// frame. A card that is not built yet is not printed at all: no "Coming soon"
// line on this page (the owner, Dec 26).

// The order the cards are read in on a wide screen, and where each sits.
const ORDER = ["past-papers", "calculator", "mocks", "vocabulary", "courses", "live-lessons"];

// Where each card sits on a wide screen: six columns, so the cards are not all
// the same size and the eye has somewhere to start.
const SPAN: Record<string, string> = {
  "past-papers": "sm:col-span-2 lg:col-span-4",
  calculator: "lg:col-span-2",
  mocks: "lg:col-span-2",
  vocabulary: "lg:col-span-2",
  courses: "lg:col-span-2",
  "live-lessons": "sm:col-span-2 lg:col-span-6",
};

export function Features() {
  // The first one is what nothing else here has, so it is shown and not only
  // said. The built ones stand under it.
  const [first, ...others] = FEATURES.items;
  const built = others
    .filter((feature) => feature.status === "live")
    .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

  return (
    <Section id="features">
      <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-14">
        <div data-reveal-item="">
          <SectionTitle>
            Your gear for <span className="text-blue">the climb</span>
          </SectionTitle>
          <h3 className="mt-7 font-heading text-xl font-semibold text-balance text-text sm:mt-9 sm:text-2xl">{first.title}</h3>
          <p className="mt-2 max-w-md text-base leading-relaxed text-pretty text-text-2 sm:text-lg">{first.body}</p>
        </div>
        <div data-reveal-item="120">
          <ExplainedQuestion />
        </div>
      </div>

      <ul className="mt-12 grid gap-4 sm:mt-16 sm:grid-cols-2 lg:grid-cols-6 lg:gap-5">
        {built.map((feature, i) => {
          const Drawing = DRAWINGS[feature.id];
          const wide = feature.id === "live-lessons";
          return (
            <li
              key={feature.id}
              data-reveal-item={String((i % 3) * 90)}
              className={`flex flex-col overflow-hidden rounded-card bg-surface ${SPAN[feature.id] ?? "lg:col-span-2"} ${wide ? "lg:flex-row lg:items-center" : ""}`}
            >
              <div className={`p-5 sm:p-6 ${wide ? "lg:order-2 lg:flex-1 lg:py-6 lg:pl-0" : "pb-0 sm:pb-0"}`}>
                {Drawing && <Drawing />}
              </div>
              <div className={`p-5 sm:p-6 ${wide ? "lg:w-[26rem] lg:shrink-0" : ""}`}>
                <h3 className="font-heading text-lg leading-snug font-semibold text-text">{feature.title}</h3>
                <p className="mt-1.5 text-base leading-relaxed text-pretty text-text-2">{feature.body}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

// The ground every drawing stands on: the page under a card, a little sunk.
const PANE = "relative h-40 overflow-hidden rounded-control bg-canvas sm:h-44";

// A released paper with a section's answers being marked, row by row.
function PaperDrawing() {
  const rows = [
    { n: 1, ok: true },
    { n: 2, ok: true },
    { n: 3, ok: false },
    { n: 4, ok: true },
  ];
  return (
    <div aria-hidden="true" className={`${PANE} flex items-end gap-4 px-5 pt-5`}>
      <div className="relative h-full w-40 shrink-0 sm:w-48">
        <div className="absolute inset-x-3 top-3 bottom-0 rounded-t-control bg-lift" />
        <div className="absolute inset-x-0 top-6 bottom-0 rounded-t-control bg-text p-4 text-canvas">
          <div className="h-2 w-16 rounded-full bg-canvas/70" />
          <div className="mt-3 space-y-2">
            <div className="h-1.5 rounded-full bg-canvas/25" />
            <div className="h-1.5 w-5/6 rounded-full bg-canvas/25" />
            <div className="h-1.5 w-2/3 rounded-full bg-canvas/25" />
          </div>
        </div>
      </div>
      <ul className="mb-5 flex-1 space-y-2">
        {rows.map((row, i) => (
          <li key={row.n} className="flex items-center gap-3 rounded-chip bg-surface px-3 py-1.5 text-sm text-text-2">
            <span className="font-heading text-text tabular-nums">{row.n}</span>
            <span className="h-1.5 flex-1 rounded-full bg-lift" />
            <span
              className={`fx-pop flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-canvas ${row.ok ? "bg-green" : "bg-red"}`}
              style={{ ["--fx-d" as string]: `${400 + i * 220}ms` }}
            >
              {row.ok ? "✓" : "×"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// A graphing screen: axes, a grid, and a curve drawn through two marked points.
function GraphDrawing() {
  return (
    <div aria-hidden="true" className={PANE}>
      <svg viewBox="0 0 200 140" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        {[20, 40, 60, 80, 100, 120].map((y) => (
          <line key={`h${y}`} x1="0" x2="200" y1={y} y2={y} className="stroke-divider" strokeWidth="0.75" />
        ))}
        {[25, 50, 75, 100, 125, 150, 175].map((x) => (
          <line key={`v${x}`} y1="0" y2="140" x1={x} x2={x} className="stroke-divider" strokeWidth="0.75" />
        ))}
        <line x1="0" x2="200" y1="100" y2="100" className="stroke-text-3" strokeWidth="1.25" />
        <line y1="0" y2="140" x1="50" x2="50" className="stroke-text-3" strokeWidth="1.25" />
        <path
          className="fx-line stroke-blue"
          pathLength={1}
          d="M8 18 C 40 140, 90 140, 112 86 S 165 20, 196 30"
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle className="fx-pop fill-sun" cx="74" cy="116" r="5" style={{ ["--fx-d" as string]: "1300ms" }} />
        <circle className="fx-pop fill-sun" cx="150" cy="40" r="5" style={{ ["--fx-d" as string]: "1500ms" }} />
      </svg>
    </div>
  );
}

// A module's top strip: the clock and how far through the module you are.
function MockDrawing() {
  return (
    <div aria-hidden="true" className={`${PANE} flex flex-col justify-center gap-4 px-5`}>
      <div className="flex items-center justify-between text-sm text-text-2">
        <span>Module 2</span>
        <span className="font-heading text-2xl font-semibold text-text tabular-nums">31:58</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-lift">
        <div className="fx-bar h-full w-[62%] rounded-full bg-sun" />
      </div>
      <div className="flex gap-1.5">
        {Array.from({ length: 11 }, (_, i) => (
          <span
            key={i}
            className={`fx-fade h-6 flex-1 rounded-chip ${i < 7 ? "bg-blue-button" : i === 7 ? "bg-text" : "bg-lift"}`}
            style={{ ["--fx-d" as string]: `${300 + i * 60}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

// A flashcard that turns over: the word, then what it means.
function VocabDrawing() {
  return (
    <div aria-hidden="true" className={`${PANE} flex items-center justify-center [perspective:600px]`}>
      <div className="fx-card relative h-24 w-48">
        <div className="absolute inset-0 flex items-center justify-center rounded-card bg-text font-heading text-xl font-semibold text-canvas">
          alleviate
        </div>
        <div className="absolute inset-0 flex [transform:rotateY(180deg)] items-center justify-center rounded-card bg-blue-button px-4 text-center text-sm leading-snug text-on-accent">
          to make a problem less severe
        </div>
      </div>
    </div>
  );
}

// A lesson video: the picture, the play mark, and the chapter marks on its bar.
function CourseDrawing() {
  return (
    <div aria-hidden="true" className={`${PANE} flex flex-col justify-end p-4`}>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="fx-pop flex h-12 w-12 items-center justify-center rounded-full bg-text/90" style={{ ["--fx-d" as string]: "250ms" }}>
          <svg viewBox="0 0 24 24" className="ml-1 h-5 w-5 fill-canvas">
            <path d="M7 4.5v15l12-7.5z" />
          </svg>
        </span>
      </div>
      <div className="relative h-1.5 rounded-full bg-lift">
        <div className="fx-bar absolute inset-y-0 left-0 w-[38%] rounded-full bg-blue" />
        {[22, 48, 71].map((left) => (
          <span key={left} className="absolute -top-1 h-3.5 w-1 rounded-full bg-text" style={{ left: `${left}%` }} />
        ))}
      </div>
      <div className="mt-2.5 flex justify-between text-xs text-text-3">
        <span>Linear equations</span>
        <span>12:40</span>
      </div>
    </div>
  );
}

// A week of lesson times, one of them taken.
function LessonDrawing() {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  return (
    <div aria-hidden="true" className={`${PANE} grid grid-cols-5 gap-2 p-4 sm:h-40`}>
      {days.map((day, d) => (
        <div key={day} className="flex flex-col gap-2">
          <span className="text-center text-xs text-text-3">{day}</span>
          {[0, 1, 2].map((slot) => {
            const booked = d === 2 && slot === 1;
            return (
              <span
                key={slot}
                className={`${booked ? "fx-pop bg-sun text-on-sun" : "fx-fade bg-surface text-text-2"} flex h-8 items-center justify-center rounded-chip text-xs tabular-nums`}
                style={{ ["--fx-d" as string]: booked ? "900ms" : `${200 + (d * 3 + slot) * 30}ms` }}
              >
                {["16:00", "18:00", "20:00"][slot]}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const DRAWINGS: Record<string, () => React.JSX.Element> = {
  "past-papers": PaperDrawing,
  calculator: GraphDrawing,
  mocks: MockDrawing,
  vocabulary: VocabDrawing,
  courses: CourseDrawing,
  "live-lessons": LessonDrawing,
};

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
        <SampleChoice letter="B">7</SampleChoice>
        <SampleChoice letter="C" look="correct">
          4
        </SampleChoice>
        <SampleChoice letter="D">
          1/4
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

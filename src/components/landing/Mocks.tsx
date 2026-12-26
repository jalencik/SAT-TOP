import { ArrowRightIcon, CheckIcon, TimerIcon } from "@/components/app/icons";
import { RidgeLine } from "@/components/climb/RidgeLine";
import { SampleChoice } from "@/components/landing/SampleChoice";
import { Section, SectionTitle } from "@/components/landing/Section";

// WHAT A MOCK GIVES BACK, AND ONLY THAT. This list has been wrong both ways: it
// called shipped things "coming soon", and it promised things about a mock that
// only the question bank does. tests/copy.test.ts ties every line to the code
// behind it:
//
//   Desmos              DesmosCalculator, mounted by ExamScreen
//   adaptive module 2   hardModuleThreshold() in src/lib/mock-session.ts
//   explanations        the review of a finished mock, /app/mocks/<id>/review
//
// A mock's answers stay in mock_answers and never reach the Mistakes page, so
// that page is not promised here.
const CHECKLIST: { label: string; live: boolean }[] = [
  { label: "Module 2 adapts to how you did on Module 1", live: true },
  { label: "Desmos graphing calculator, formula sheet and mark for review", live: true },
  { label: "An estimated score from 400 to 1600, and your result in each module", live: true },
  { label: "The official explanation for every question you missed", live: true },
];

const CHOICES = [
  { label: "A", text: "dictated" },
  { label: "B", text: "obscured" },
  { label: "C", text: "alleviated" },
  { label: "D", text: "preserved" },
];

export function Mocks() {
  return (
    <Section id="mocks" className="grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-14">
      <div data-reveal-item="">
        <SectionTitle>Test day, without the surprises.</SectionTitle>
        {/* The same thing /app/mocks tells a signed-in student, so the page that
            sells the mock and the page that starts it agree. */}
        <p className="mt-4 max-w-xl text-base leading-relaxed text-pretty text-text-2 sm:text-lg">
          Four timed modules, 98 questions, 2 hours 14 minutes, like the real exam. You choose when each module starts,
          so you can rest in between. Once a module is running, its clock does not pause.
        </p>
        <ul className="mt-6 space-y-3">
          {CHECKLIST.map((item) => (
            <li key={item.label} className="flex gap-3 text-base leading-relaxed text-text">
              {item.live ? (
                <CheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-green" strokeWidth={2.25} />
              ) : (
                <TimerIcon className="mt-0.5 h-5 w-5 shrink-0 text-text-3" />
              )}
              <span>
                {item.label}
                {!item.live && <span className="text-text-2"> (coming soon)</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div data-reveal-item="120">
        <ExamScreenDrawing />
      </div>
    </Section>
  );
}

// THE EXAM SCREEN, drawn with the same colors and the same ridge line as the
// real one instead of pasted in as a screenshot: it stays sharp, it follows the
// design when that changes, and it costs nothing on a slow connection. The
// question in it is our own, not one from the bank.
function ExamScreenDrawing() {
  return (
    <figure className="overflow-hidden rounded-card border border-divider">
      <figcaption className="sr-only">
        A drawing of the mock exam screen: the time left, how far through the module you are, and a question.
      </figcaption>
      <div aria-hidden="true">
        <div data-bar="top" className="bg-canvas">
          <div className="grid grid-cols-3 items-center px-4 pt-2.5 text-text-2">
            <span>Module 1</span>
            <span className="flex flex-col items-center">
              <span className="font-heading text-lg leading-tight font-semibold text-text tabular-nums">27:14</span>
              <span className="text-xs">Hide</span>
            </span>
            <span className="text-right">More</span>
          </div>
          <RidgeLine done={6} total={27} narrow />
        </div>
        <div data-paper="page" className="bg-canvas p-5 sm:p-7">
          <p className="leading-relaxed sm:text-lg">
            The researchers concluded that the migration pattern was largely{" "}
            <span className="inline-block w-16 border-b-2 border-current align-baseline" /> by seasonal temperature
            shifts rather than by available food sources.
          </p>
          <ul className="mt-5 space-y-2">
            {CHOICES.map((choice, i) => (
              <SampleChoice key={choice.label} letter={choice.label} look={i === 0 ? "picked" : "neutral"}>
                {choice.text}
              </SampleChoice>
            ))}
          </ul>
        </div>
        <div data-bar="bottom" className="flex items-center justify-between bg-canvas px-4 py-3 text-text-2">
          <span>7 of 27</span>
          <span className="flex min-h-12 items-center gap-2 rounded-control bg-sun px-6 font-semibold text-on-sun">
            Next
            <ArrowRightIcon className="h-5 w-5" strokeWidth={2} />
          </span>
        </div>
      </div>
    </figure>
  );
}

// THE PERSONAL PLAN: one line of work for every day from today to the
// student's SAT date.
//
// Pure on purpose - no database, no clock of its own. The pages read what the
// plan is built from (the exam date and target on the profile, the score and
// the costly skills of the latest finished mock, how many mistakes are still
// open in the notebook) and hand it in, so the same inputs always give the same
// plan and tests/study-plan.test.ts can pin every rule below.
//
// IT ADJUSTS BY BEING REBUILT. Nothing is stored: the plan is worked out again
// on every visit, so the morning after a mock it already has the new score,
// the new weak skills and the next mock a week further on.
//
// The rules, in plain words:
//   - A mock about once a week, never in the last three days before the test.
//     With no score yet, the plan starts with one, because it cannot size the
//     rest without it.
//   - The day after a mock goes to the mistakes it left in the notebook.
//   - Every other day is one set on a weak skill, taking the skills in turn,
//     most costly first, so every one of them comes back each week or two.
//   - The bigger the gap to the target, the bigger the daily set.
//   - The day before the test is rest, and the test day is the last day.

export type PlanSection = "rw" | "math";

export type PlanSkill = { section: PlanSection; skill: string; missed: number; total: number };

export type PlanInput = {
  /** Today in Tashkent, YYYY-MM-DD. */
  today: string;
  /** The student's SAT date, YYYY-MM-DD, or null when none is set. */
  examDate: string | null;
  targetScore: number | null;
  /** The latest estimated total, from a mock or the level check. */
  currentScore: number | null;
  /** When that score was taken, YYYY-MM-DD in Tashkent. */
  lastMockOn: string | null;
  /** Most costly first. May be empty. */
  weakSkills: PlanSkill[];
  notebookOpen: number;
};

export type PlanDayKind = "mock" | "notebook" | "practice" | "mixed" | "rest" | "test";

export type PlanDay = {
  date: string;
  kind: PlanDayKind;
  section: PlanSection | null;
  skill: string | null;
  questions: number;
  minutes: number;
  href: string | null;
};

export type StudyPlan = {
  days: PlanDay[];
  /** Days to the test, or null when no date is set (the plan then runs four weeks). */
  daysLeft: number | null;
  gap: number | null;
  dailyQuestions: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const PLAN_WITHOUT_DATE = 28;
export const PLAN_LONGEST = 180;
const MOCK_EVERY = 7;
const NO_MOCK_IN_LAST = 3;
const MOCK_MINUTES = 134;
const NOTEBOOK_MINUTES = 20;

function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

function dateOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** The daily set, by how far the target is. */
export function dailyQuestionsFor(gap: number | null): number {
  if (gap === null) return 15;
  if (gap >= 250) return 25;
  if (gap >= 150) return 20;
  if (gap >= 60) return 15;
  return 10;
}

// About 95 seconds a Math question and 71 a Reading and Writing one on the
// real test; a set takes a little longer than that with the explanations.
function minutesFor(section: PlanSection | null, questions: number): number {
  const perQuestion = section === "rw" ? 1.3 : 1.7;
  return Math.max(10, Math.round((questions * perQuestion) / 5) * 5);
}

export function practiceHref(section: PlanSection, skill: string, questions: number): string {
  return `/app/question-bank/${section}/practice?${new URLSearchParams({ skills: skill, len: String(questions) })}`;
}

export function buildStudyPlan(input: PlanInput): StudyPlan {
  const today = dayNumber(input.today);
  const exam = input.examDate ? dayNumber(input.examDate) : null;
  const daysLeft = exam !== null && exam >= today ? exam - today : null;
  const lastDay = daysLeft === null ? today + PLAN_WITHOUT_DATE - 1 : Math.min(exam!, today + PLAN_LONGEST);

  const gap =
    input.targetScore !== null && input.currentScore !== null ? Math.max(0, input.targetScore - input.currentScore) : null;
  const dailyQuestions = dailyQuestionsFor(gap);

  // When the next mock falls: a week after the last one, or today with no score.
  const lastMock = input.lastMockOn ? dayNumber(input.lastMockOn) : null;
  let nextMock = input.currentScore === null || lastMock === null ? today : Math.max(today, lastMock + MOCK_EVERY);
  const noMockFrom = daysLeft === null ? Infinity : exam! - NO_MOCK_IN_LAST;

  const skills = input.weakSkills.filter((s) => s.skill.trim() !== "");
  let turn = 0;
  let mixedTurn = 0;
  // A mock sat today or yesterday: the first day goes to its mistakes.
  let mockYesterday = lastMock !== null && (lastMock === today || lastMock === today - 1);

  const days: PlanDay[] = [];
  for (let d = today; d <= lastDay; d += 1) {
    const date = dateOf(d);
    const base = { date, section: null, skill: null, questions: 0 } as const;

    if (daysLeft !== null && d === exam) {
      days.push({ ...base, kind: "test", minutes: 0, href: null });
      continue;
    }
    if (daysLeft !== null && d === exam! - 1) {
      days.push({ ...base, kind: "rest", minutes: 0, href: null });
      mockYesterday = false;
      continue;
    }
    if (d >= nextMock && d < noMockFrom) {
      days.push({ ...base, kind: "mock", minutes: MOCK_MINUTES, href: "/app/mocks" });
      nextMock = d + MOCK_EVERY;
      mockYesterday = true;
      continue;
    }
    if (mockYesterday) {
      mockYesterday = false;
      days.push({ ...base, kind: "notebook", minutes: NOTEBOOK_MINUTES, href: "/app/notebook" });
      continue;
    }
    if (skills.length > 0) {
      const s = skills[turn % skills.length];
      turn += 1;
      days.push({
        date,
        kind: "practice",
        section: s.section,
        skill: s.skill,
        questions: dailyQuestions,
        minutes: minutesFor(s.section, dailyQuestions),
        href: practiceHref(s.section, s.skill, dailyQuestions),
      });
      continue;
    }
    const section: PlanSection = mixedTurn % 2 === 0 ? "math" : "rw";
    mixedTurn += 1;
    days.push({
      date,
      kind: "mixed",
      section,
      skill: null,
      questions: dailyQuestions,
      minutes: minutesFor(section, dailyQuestions),
      href: `/app/question-bank/${section}`,
    });
  }

  return { days, daysLeft, gap, dailyQuestions };
}

/** Today in Tashkent as YYYY-MM-DD, for the pages that build a plan. */
export function tashkentToday(now: number = Date.now()): string {
  return dateOf(Math.floor((now + 5 * 60 * 60 * 1000) / DAY_MS));
}

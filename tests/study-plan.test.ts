import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStudyPlan, dailyQuestionsFor, tashkentToday, type PlanInput } from "@/lib/study-plan";

const SKILLS = [
  { section: "math" as const, skill: "Linear equations in one variable", missed: 4, total: 6 },
  { section: "rw" as const, skill: "Boundaries", missed: 3, total: 5 },
  { section: "math" as const, skill: "Circles", missed: 2, total: 3 },
];

const base: PlanInput = {
  today: "2027-01-02",
  examDate: "2027-03-13",
  targetScore: 1450,
  currentScore: 1250,
  lastMockOn: "2027-01-01",
  weakSkills: SKILLS,
  notebookOpen: 12,
};

test("one day for every day up to the test, and the test day is the last", () => {
  const plan = buildStudyPlan(base);
  assert.equal(plan.daysLeft, 70);
  assert.equal(plan.days.length, 71);
  assert.equal(plan.days[0].date, "2027-01-02");
  assert.equal(plan.days.at(-1)!.date, "2027-03-13");
  assert.equal(plan.days.at(-1)!.kind, "test");
  assert.equal(plan.days.at(-2)!.kind, "rest");
});

test("a mock about once a week, and none in the last three days", () => {
  const plan = buildStudyPlan(base);
  const mocks = plan.days.map((d, i) => (d.kind === "mock" ? i : -1)).filter((i) => i >= 0);
  assert.ok(mocks.length >= 8);
  // The last mock was yesterday, so the next is six days from today.
  assert.equal(mocks[0], 6);
  for (let i = 1; i < mocks.length; i += 1) assert.ok(mocks[i] - mocks[i - 1] >= 7);
  assert.ok(mocks.at(-1)! < plan.days.length - 1 - 3);
});

test("the day after a mock is the notebook", () => {
  const plan = buildStudyPlan(base);
  assert.equal(plan.days[0].kind, "notebook");
  plan.days.forEach((d, i) => {
    if (d.kind === "mock" && i + 1 < plan.days.length - 2) assert.equal(plan.days[i + 1].kind, "notebook");
  });
});

test("practice days take the weak skills in turn, most costly first", () => {
  const plan = buildStudyPlan(base);
  const skills = plan.days.filter((d) => d.kind === "practice").map((d) => d.skill);
  assert.deepEqual(skills.slice(0, 4), [SKILLS[0].skill, SKILLS[1].skill, SKILLS[2].skill, SKILLS[0].skill]);
  const first = plan.days.find((d) => d.kind === "practice")!;
  assert.match(first.href!, /\/app\/question-bank\/math\/practice\?skills=Linear\+equations/);
});

test("no score yet: the plan starts with a mock", () => {
  const plan = buildStudyPlan({ ...base, currentScore: null, lastMockOn: null });
  assert.equal(plan.days[0].kind, "mock");
  assert.equal(plan.gap, null);
});

test("no SAT date: four weeks, and no test day", () => {
  const plan = buildStudyPlan({ ...base, examDate: null });
  assert.equal(plan.daysLeft, null);
  assert.equal(plan.days.length, 28);
  assert.ok(plan.days.every((d) => d.kind !== "test" && d.kind !== "rest"));
});

test("a date that has passed is treated as no date", () => {
  assert.equal(buildStudyPlan({ ...base, examDate: "2026-12-01" }).daysLeft, null);
});

test("no weak skills yet: mixed sets, Math and Reading and Writing in turn", () => {
  const plan = buildStudyPlan({ ...base, weakSkills: [] });
  const mixed = plan.days.filter((d) => d.kind === "mixed");
  assert.equal(mixed[0].section, "math");
  assert.equal(mixed[1].section, "rw");
});

test("the bigger the gap, the bigger the daily set", () => {
  assert.equal(dailyQuestionsFor(null), 15);
  assert.equal(dailyQuestionsFor(300), 25);
  assert.equal(dailyQuestionsFor(200), 20);
  assert.equal(dailyQuestionsFor(100), 15);
  assert.equal(dailyQuestionsFor(20), 10);
  assert.equal(buildStudyPlan(base).dailyQuestions, 20);
});

test("the test tomorrow: rest today, then the test", () => {
  const plan = buildStudyPlan({ ...base, examDate: "2027-01-03" });
  assert.deepEqual(
    plan.days.map((d) => d.kind),
    ["rest", "test"]
  );
});

test("today in Tashkent turns over at Tashkent midnight", () => {
  assert.equal(tashkentToday(Date.parse("2027-01-02T18:59:00Z")), "2027-01-02");
  assert.equal(tashkentToday(Date.parse("2027-01-02T19:00:00Z")), "2027-01-03");
});

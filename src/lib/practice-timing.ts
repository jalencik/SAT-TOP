// Per-question time allotments for the question bank's timing modes, and at the
// end the rule for when a clock may be hidden.
//
// Deliberately has ZERO imports, exactly like practice-filters.ts, so the
// server (the practice route, which persists the chosen mode) and the client
// (FilterTree picking it, QuestionScreen counting down) can both use it
// without dragging server-only code into the browser bundle. One table, one
// place to look when a number is wrong.
//
// WHERE THE NUMBERS COME FROM. They are anchored to the real Digital SAT, not
// invented:
//   Reading & Writing  64 minutes / 54 questions = 71.1s per question
//   Math               70 minutes / 44 questions = 95.5s per question
// So "Normal" is not a guess - it is the official pace. Hard and Easy are
// scaled from it, which is what makes the modes mean something to a student
// preparing for the real test.

export type TimingMode = "without" | "easy" | "normal" | "hard";
export type TimingSection = "math" | "rw";
export type TimingDifficulty = "E" | "M" | "H";
export type TimingQuestionType = "mcq" | "spr";

export const TIMING_MODES: {
  value: TimingMode;
  label: string;
  blurb: string;
}[] = [
  { value: "without", label: "Untimed", blurb: "No clock" },
  { value: "easy", label: "Easy mode", blurb: "Room to think" },
  { value: "normal", label: "Normal mode", blurb: "Real SAT pace" },
  { value: "hard", label: "Hard mode", blurb: "Faster than the SAT" },
];

export const DEFAULT_TIMING_MODE: TimingMode = "without";

export function isTimingMode(value: string | null | undefined): value is TimingMode {
  return value === "without" || value === "easy" || value === "normal" || value === "hard";
}

// Base seconds for an average-difficulty question, per section and type.
//
// Reading & Writing is entirely multiple choice on the digital SAT, so its
// spr entry exists only so the lookup can never land on undefined - a question
// row mis-tagged as rw+spr gets the rw pace rather than a crash.
//
// The math split is calibrated to reproduce the official 95.5s average: the
// bank is roughly three quarters MCQ to one quarter student-produced response,
// and 0.75 x 90 + 0.25 x 110 = 95. Grid-ins get the extra 20s because there is
// no answer set to work backwards from and the response has to be typed in a
// valid form.
const BASE_SECONDS: Record<TimingSection, Record<TimingQuestionType, number>> = {
  rw: { mcq: 71, spr: 71 },
  math: { mcq: 90, spr: 110 },
};

// Difficulty weighting. Chosen so that across a realistically mixed set these
// average out to ~1.0 and therefore do NOT quietly inflate or deflate the
// official pace above: on the current bank (roughly 36% E, 33% M, 31% H) the
// weighted mean is 1.02.
const DIFFICULTY_FACTOR: Record<TimingDifficulty, number> = {
  E: 0.8,
  M: 1.0,
  H: 1.3,
};

// The modes themselves. "normal" is 1.0 on purpose - it IS the SAT's own pace,
// and every other mode is described to the student relative to it.
const MODE_FACTOR: Record<Exclude<TimingMode, "without">, number> = {
  easy: 1.35,
  normal: 1.0,
  hard: 0.75,
};

// How many seconds this question is worth in this mode.
//
// Returns null for "without", which is the default and means untimed - the
// caller renders no clock at all rather than an infinite one. Null is also the
// answer for any value that is not a mode we know, so a stale row or a
// hand-edited URL degrades to "no timer" instead of throwing a student out of
// a run.
//
// Rounded to the nearest 5 seconds because a countdown starting at 71 reads as
// arbitrary, and because the underlying numbers are an average, not a promise
// about any single question. Floored at 20s so no combination can produce a
// timer too short to read the question.
export function allotmentSeconds(
  mode: TimingMode,
  section: TimingSection,
  difficulty: TimingDifficulty,
  questionType: TimingQuestionType
): number | null {
  if (mode === "without") return null;
  const modeFactor = MODE_FACTOR[mode];
  if (modeFactor === undefined) return null;

  const base = BASE_SECONDS[section]?.[questionType] ?? BASE_SECONDS.rw.mcq;
  const difficultyFactor = DIFFICULTY_FACTOR[difficulty] ?? 1;

  const raw = base * difficultyFactor * modeFactor;
  return Math.max(20, Math.round(raw / 5) * 5);
}

// THE LAST FIVE MINUTES. In the real exam software a student may hide the
// clock. It comes back by itself when five minutes are left, and from then on
// it cannot be hidden. This is the one place that says when.
//
// Only the mock exam has a clock that both runs out and can be hidden. The time
// for one question of a timed set is under five minutes from the start (see
// allotmentSeconds), so it is simply always drawn. Practice's other clock counts
// up, and a past paper has none.
const LAST_MINUTES_SECONDS = 5 * 60;

export function clockMayBeHidden(secondsLeft: number): boolean {
  return secondsLeft > LAST_MINUTES_SECONDS;
}

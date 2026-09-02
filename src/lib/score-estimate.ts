import type { ExamSection, FinishedModule } from "@/lib/mock-session";

// Estimates a 400-1600 SAT score (plus the two 200-800 section scores) for a
// FINISHED mock exam attempt, from data mock-session.ts already records: raw
// score per module, and which Module 2 difficulty variant (easy/hard) the
// student was routed to in each section.
//
// THIS IS NOT AN OFFICIAL SCORE. College Board has never published the exact
// scoring formula for the operational digital SAT. What follows is exactly
// how far the real research goes, and where it necessarily becomes an
// approximation - read this before changing any number below.
//
// ---------------------------------------------------------------------------
// What this is built on
// ---------------------------------------------------------------------------
// College Board's own "How Are Scores Calculated" page
// (satsuite.collegeboard.org/scores/what-scores-mean/how-scores-calculated)
// says scoring uses Item Response Theory (IRT): "two students who answer the
// same number of questions correctly ... may earn differing section scores
// based on the characteristics, including difficulty level, of the
// particular questions they answered correctly," and that the harder Module
// 2 unlocks a higher score ceiling than the easier one for the same raw
// count. It does not publish the formula itself.
//
// College Board DOES publish, per released practice test, a "Scoring Your
// Paper SAT Practice Test #N" PDF - a scoring guide for the paper,
// NON-adaptive edition of that same digital practice test. Because a paper
// administration can't route a student to an easy or hard Module 2, its
// raw-to-scaled table reports a SCORE RANGE (lower/upper) for every raw
// score, described in the guide as "the range of scores you might expect to
// receive had this been an actual test" - i.e. the spread of outcomes across
// every possible easy/hard routing that could have produced that raw count.
//
// RW_CURVE and MATH_CURVE below are transcribed from that table in Practice
// Test #4's guide:
//   satsuite.collegeboard.org/media/pdf/scoring-sat-practice-test-4-digital.pdf
//   (c) 2023 College Board, form 2324-BB-852, "Raw Score Conversion Table:
//   Section Scores".
// Cross-checked for overall SHAPE (not exact values - they are not
// identical) against the same table in Practice Test #6's guide (2024, form
// 2324-WKD-1054) and Practice Test #9's guide (2025, form 2425-WKD-291): all
// three are flat at the 200 floor for roughly the bottom sixth of the raw
// range, flat at the 800 ceiling for roughly the top sixth, steepest through
// the middle, and widest (lower vs. upper) through that same middle band.
// The exact numbers differ between forms because College Board equates every
// form independently - this is precisely why no single universal official
// raw-to-scaled formula exists, and why this can only ever be an
// approximation. Test #4's table is the one embedded here because it is the
// one transcribed and hand-checked most carefully, and its curve sits
// between the other two forms compared.
//
// That source table's raw scale (0-66 for Reading and Writing, 0-54 for
// Math) does not match this app's actual module sizes (27+27=54 for R&W,
// 22+22=44 for Math - see MODULE_ORDER and moduleQuestionIds in
// mock-session.ts), because the paper edition deliberately runs LONGER than
// the adaptive digital one, to make up with more fixed-difficulty items for
// the measurement precision an adaptive test gets from routing. So this file
// applies the table by PERCENT correct, not raw count: a student's percent
// correct on our 54-question R&W section is located at the same percent
// position on the source table's 0-66 scale, and the two surrounding rows
// are linearly interpolated. Math works the same way against the source's
// 0-54 scale.
//
// ---------------------------------------------------------------------------
// Where this app can do better than the paper table
// ---------------------------------------------------------------------------
// The paper table's lower/upper spread exists ONLY because a paper test
// can't know which Module 2 a student would have gotten. This app's mock
// exam is the real adaptive thing - mock-session.ts records the actual
// variant ("easy" or "hard") each student was routed to. So instead of
// reporting the full spread, this file narrows it to half and reports the
// half consistent with the route actually taken: the upper half for a
// student routed to the hard Module 2, the lower half for a student routed
// to the easy one.
//
// This halving is our own modeling choice, not something College Board
// documents - flagged here as exactly that. It is a direct, conservative
// reading of what the spread represents, and it guarantees the property this
// estimate exists to show: for the same combined raw score, the estimated
// range for a student who reached and cleared the hard Module 2 never sits
// below the estimated range for a student who stayed on the easy path.
//
// ---------------------------------------------------------------------------
// Honest limits
// ---------------------------------------------------------------------------
// - This is a percent-correct approximation of a table built for a
//   differently-sized, non-adaptive paper test, not a real IRT scoring of
//   this app's own item bank. It cannot know which SPECIFIC questions a
//   student answered or how individually calibrated those items are - the
//   real digital SAT scores on that; this cannot.
// - It only makes sense for a full mock exam, where all four modules (and
//   the real Module 2 routing decision) exist. Do not call this for Question
//   Bank or Past Papers sessions - they have no Module 2 variant to draw on,
//   and estimateScore() returns null rather than guess for incomplete data.
// - Always label the result as an ESTIMATE, never as an official score. The
//   headline number shown to a student is `mid` (see SectionScoreEstimate/
//   ScoreEstimate below) - the owner was explicit that a student should see
//   one confident number, not "somewhere between X and Y" as the primary
//   read. low/high still exist and are still computed the same honest way;
//   they are shown as a smaller, secondary detail rather than dropped, so
//   the range is available without being the headline.

type CurvePoint = { raw: number; lower: number; upper: number };

// Reading and Writing, raw 0-66. Source: see file header.
const RW_CURVE: CurvePoint[] = [
  { raw: 0, lower: 200, upper: 200 },
  { raw: 1, lower: 200, upper: 200 },
  { raw: 2, lower: 200, upper: 200 },
  { raw: 3, lower: 200, upper: 200 },
  { raw: 4, lower: 200, upper: 200 },
  { raw: 5, lower: 200, upper: 200 },
  { raw: 6, lower: 200, upper: 200 },
  { raw: 7, lower: 200, upper: 210 },
  { raw: 8, lower: 200, upper: 220 },
  { raw: 9, lower: 210, upper: 230 },
  { raw: 10, lower: 230, upper: 250 },
  { raw: 11, lower: 240, upper: 260 },
  { raw: 12, lower: 250, upper: 270 },
  { raw: 13, lower: 260, upper: 280 },
  { raw: 14, lower: 280, upper: 300 },
  { raw: 15, lower: 290, upper: 310 },
  { raw: 16, lower: 320, upper: 340 },
  { raw: 17, lower: 340, upper: 360 },
  { raw: 18, lower: 350, upper: 370 },
  { raw: 19, lower: 360, upper: 380 },
  { raw: 20, lower: 370, upper: 390 },
  { raw: 21, lower: 370, upper: 390 },
  { raw: 22, lower: 380, upper: 400 },
  { raw: 23, lower: 390, upper: 410 },
  { raw: 24, lower: 400, upper: 420 },
  { raw: 25, lower: 410, upper: 430 },
  { raw: 26, lower: 420, upper: 440 },
  { raw: 27, lower: 420, upper: 440 },
  { raw: 28, lower: 430, upper: 450 },
  { raw: 29, lower: 440, upper: 460 },
  { raw: 30, lower: 450, upper: 470 },
  { raw: 31, lower: 460, upper: 480 },
  { raw: 32, lower: 470, upper: 480 },
  { raw: 33, lower: 470, upper: 490 },
  { raw: 34, lower: 480, upper: 500 },
  { raw: 35, lower: 490, upper: 510 },
  { raw: 36, lower: 490, upper: 510 },
  { raw: 37, lower: 500, upper: 520 },
  { raw: 38, lower: 510, upper: 530 },
  { raw: 39, lower: 520, upper: 540 },
  { raw: 40, lower: 530, upper: 550 },
  { raw: 41, lower: 540, upper: 560 },
  { raw: 42, lower: 540, upper: 560 },
  { raw: 43, lower: 550, upper: 570 },
  { raw: 44, lower: 560, upper: 580 },
  { raw: 45, lower: 570, upper: 590 },
  { raw: 46, lower: 580, upper: 600 },
  { raw: 47, lower: 590, upper: 610 },
  { raw: 48, lower: 590, upper: 610 },
  { raw: 49, lower: 600, upper: 620 },
  { raw: 50, lower: 610, upper: 630 },
  { raw: 51, lower: 620, upper: 640 },
  { raw: 52, lower: 630, upper: 650 },
  { raw: 53, lower: 630, upper: 650 },
  { raw: 54, lower: 640, upper: 660 },
  { raw: 55, lower: 650, upper: 670 },
  { raw: 56, lower: 660, upper: 680 },
  { raw: 57, lower: 670, upper: 690 },
  { raw: 58, lower: 680, upper: 700 },
  { raw: 59, lower: 690, upper: 710 },
  { raw: 60, lower: 700, upper: 720 },
  { raw: 61, lower: 710, upper: 730 },
  { raw: 62, lower: 720, upper: 740 },
  { raw: 63, lower: 730, upper: 750 },
  { raw: 64, lower: 750, upper: 770 },
  { raw: 65, lower: 770, upper: 790 },
  { raw: 66, lower: 790, upper: 800 },
];

// Math, raw 0-54. Source: see file header.
const MATH_CURVE: CurvePoint[] = [
  { raw: 0, lower: 200, upper: 200 },
  { raw: 1, lower: 200, upper: 200 },
  { raw: 2, lower: 200, upper: 200 },
  { raw: 3, lower: 200, upper: 200 },
  { raw: 4, lower: 200, upper: 200 },
  { raw: 5, lower: 200, upper: 200 },
  { raw: 6, lower: 200, upper: 200 },
  { raw: 7, lower: 200, upper: 220 },
  { raw: 8, lower: 200, upper: 230 },
  { raw: 9, lower: 220, upper: 250 },
  { raw: 10, lower: 250, upper: 280 },
  { raw: 11, lower: 280, upper: 310 },
  { raw: 12, lower: 290, upper: 320 },
  { raw: 13, lower: 300, upper: 330 },
  { raw: 14, lower: 310, upper: 340 },
  { raw: 15, lower: 320, upper: 350 },
  { raw: 16, lower: 330, upper: 360 },
  { raw: 17, lower: 340, upper: 370 },
  { raw: 18, lower: 340, upper: 370 },
  { raw: 19, lower: 360, upper: 390 },
  { raw: 20, lower: 360, upper: 400 },
  { raw: 21, lower: 370, upper: 400 },
  { raw: 22, lower: 370, upper: 400 },
  { raw: 23, lower: 380, upper: 410 },
  { raw: 24, lower: 390, upper: 420 },
  { raw: 25, lower: 400, upper: 430 },
  { raw: 26, lower: 420, upper: 450 },
  { raw: 27, lower: 430, upper: 460 },
  { raw: 28, lower: 440, upper: 470 },
  { raw: 29, lower: 460, upper: 490 },
  { raw: 30, lower: 470, upper: 500 },
  { raw: 31, lower: 480, upper: 510 },
  { raw: 32, lower: 500, upper: 530 },
  { raw: 33, lower: 510, upper: 540 },
  { raw: 34, lower: 520, upper: 550 },
  { raw: 35, lower: 530, upper: 560 },
  { raw: 36, lower: 550, upper: 580 },
  { raw: 37, lower: 560, upper: 590 },
  { raw: 38, lower: 570, upper: 600 },
  { raw: 39, lower: 580, upper: 610 },
  { raw: 40, lower: 590, upper: 620 },
  { raw: 41, lower: 600, upper: 630 },
  { raw: 42, lower: 620, upper: 650 },
  { raw: 43, lower: 630, upper: 660 },
  { raw: 44, lower: 650, upper: 680 },
  { raw: 45, lower: 670, upper: 700 },
  { raw: 46, lower: 690, upper: 720 },
  { raw: 47, lower: 710, upper: 740 },
  { raw: 48, lower: 730, upper: 760 },
  { raw: 49, lower: 740, upper: 770 },
  { raw: 50, lower: 750, upper: 780 },
  { raw: 51, lower: 760, upper: 790 },
  { raw: 52, lower: 770, upper: 800 },
  { raw: 53, lower: 780, upper: 800 },
  { raw: 54, lower: 790, upper: 800 },
];

// Locates `raw` out of `max` at the equivalent percent position on the
// source curve (which runs 0 to curve.length - 1) and linearly interpolates
// between the two surrounding published rows.
function interpolate(curve: CurvePoint[], raw: number, max: number): { lower: number; upper: number } {
  const curveMax = curve.length - 1;
  if (max <= 0) return { lower: 200, upper: 200 };
  const pct = Math.min(1, Math.max(0, raw / max));
  const pos = pct * curveMax;
  const i = Math.floor(pos);
  const j = Math.min(curveMax, Math.ceil(pos));
  const a = curve[i];
  const b = curve[j];
  if (i === j) return { lower: a.lower, upper: a.upper };
  const frac = pos - i;
  return {
    lower: a.lower + (b.lower - a.lower) * frac,
    upper: a.upper + (b.upper - a.upper) * frac,
  };
}

const roundTo10 = (n: number) => Math.round(n / 10) * 10;

export type SectionScoreEstimate = {
  section: ExamSection;
  raw: number;
  rawMax: number;
  low: number;
  high: number;
  // The single headline number for this section: the midpoint of low/high,
  // rounded to the nearest 10. The owner was explicit that a student should
  // see one confident number, not "somewhere between X and Y" as the primary
  // read - low/high still exist for anyone who wants the range, but they are
  // secondary now. See ExamResults.tsx for how the two are laid out.
  mid: number;
};

export type ScoreEstimate = {
  rw: SectionScoreEstimate;
  math: SectionScoreEstimate;
  totalLow: number;
  totalHigh: number;
  // rw.mid + math.mid. Both addends are already multiples of 10, so this is
  // too - no re-rounding needed.
  totalMid: number;
};

function estimateSection(
  section: ExamSection,
  m1: FinishedModule,
  m2: FinishedModule,
  curve: CurvePoint[]
): SectionScoreEstimate {
  const raw = m1.rawScore + m2.rawScore;
  const rawMax = m1.questionCount + m2.questionCount;
  const { lower, upper } = interpolate(curve, raw, rawMax);
  const midInterp = lower + (upper - lower) / 2;

  // m2.variant is "easy" or "hard" by construction - module 1 is always
  // "base" (see MODULE_ORDER / finalizeCurrentModule in mock-session.ts).
  // "base" is handled only as a defensive fallback, reporting the full,
  // un-narrowed range rather than guessing a side.
  let low = lower;
  let high = upper;
  if (m2.variant === "hard") {
    low = midInterp;
    high = upper;
  } else if (m2.variant === "easy") {
    low = lower;
    high = midInterp;
  }

  const roundedLow = Math.max(200, roundTo10(low));
  const roundedHigh = Math.min(800, roundTo10(high));

  return {
    section,
    raw,
    rawMax,
    low: roundedLow,
    high: roundedHigh,
    mid: roundTo10((roundedLow + roundedHigh) / 2),
  };
}

// ---------------------------------------------------------------------------
// Score tier (colour band)
// ---------------------------------------------------------------------------
// The owner wants each score readable at a glance, not just as a number:
// green for the best scores, yellow for good/normal, orange for below
// average, red for scores that need work - paired with a text label, never
// colour alone (this app's existing precedent: percentColor's accuracy bands
// in practice.ts, and the published/draft course-status pill in
// CourseEditor.tsx, both pair a colour with a word).
//
// Thresholds: an even quartile split of the 200-800 per-section scale (600
// points / 4 = 150-point bands), doubled for the combined 400-1600 total so
// the same relative position tiers the same way whether you're looking at a
// section or the total:
//   section   200-349 red · 350-499 orange · 500-649 yellow · 650-800 green
//   total     400-698 red · 700-998 orange · 1000-1298 yellow · 1300-1600 green
// This is a deliberately simple, explainable split against the raw scale -
// not a claim about percentile distribution among real test-takers, which
// this file has no data to model.
export type ScoreTier = "red" | "orange" | "yellow" | "green";

export function scoreTier(score: number, scale: "section" | "total" = "section"): { tier: ScoreTier; label: string } {
  const factor = scale === "total" ? 2 : 1;
  if (score < 350 * factor) return { tier: "red", label: "Needs work" };
  if (score < 500 * factor) return { tier: "orange", label: "Below average" };
  if (score < 650 * factor) return { tier: "yellow", label: "Good" };
  return { tier: "green", label: "Strong" };
}

// Returns null unless all four modules of a completed mock attempt are
// present. Callers must only pass this the `finished` list from a full mock
// exam session (ExamResults) - never Question Bank or Past Papers data, which
// has no Module 2 routing for this to work from.
export function estimateScore(finished: FinishedModule[]): ScoreEstimate | null {
  const rw1 = finished.find((m) => m.section === "rw" && m.moduleNo === 1);
  const rw2 = finished.find((m) => m.section === "rw" && m.moduleNo === 2);
  const math1 = finished.find((m) => m.section === "math" && m.moduleNo === 1);
  const math2 = finished.find((m) => m.section === "math" && m.moduleNo === 2);
  if (!rw1 || !rw2 || !math1 || !math2) return null;

  // Refuse to score a module whose numbers cannot be trusted.
  //
  // getExamState fills questionCount from the module definition and falls back
  // to 0 when that definition could not be read. A zero here does not make the
  // estimate slightly off, it makes it confidently WRONG in the flattering
  // direction: rawMax shrinks while rawScore does not, so percent correct
  // inflates and a student is told they scored far above what they actually
  // did. With rawMax 0 on both modules the same path collapses the section to
  // a flat 200 instead. Either way the student is handed a number this file
  // has no basis for.
  //
  // Refusing is the policy the rest of this file already follows for
  // incomplete data, and the caller already handles null by not showing an
  // estimate at all. A missing score is recoverable; a wrong one a student
  // plans around is not.
  for (const m of [rw1, rw2, math1, math2]) {
    if (m.questionCount <= 0 || m.rawScore < 0 || m.rawScore > m.questionCount) return null;
  }

  const rw = estimateSection("rw", rw1, rw2, RW_CURVE);
  const math = estimateSection("math", math1, math2, MATH_CURVE);

  return {
    rw,
    math,
    totalLow: rw.low + math.low,
    totalHigh: rw.high + math.high,
    totalMid: rw.mid + math.mid,
  };
}

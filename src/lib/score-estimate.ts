import type { ExamSection, FinishedModule } from "@/lib/mock-session";

// Estimates a 400-1600 SAT score (plus the two 200-800 section scores) for a
// FINISHED mock exam attempt.
//
// THIS IS NOT AN OFFICIAL SCORE. College Board has never published the scoring
// formula for the operational digital SAT. What follows is how far the public
// record goes, what this file models on top of it, and - stated plainly - what
// it assumes. Read this before changing any number below.
//
// ---------------------------------------------------------------------------
// The problem with counting right answers
// ---------------------------------------------------------------------------
// This used to locate a student's PERCENT CORRECT on the conversion table
// College Board publishes for the paper edition of a practice test. That
// carries a bias no amount of tuning removes.
//
// The digital SAT is adaptive: Module 2 is chosen to suit how Module 1 went.
// So percent correct is pulled toward the middle whatever the student's
// ability - a strong student meets a hard Module 2 and misses more of it, a
// weaker student meets an easy one and gets more of it right. On a fixed paper
// form, percent correct means what it looks like. Pooling both modules and
// reading the paper table therefore flattens exactly the difference the
// adaptive design exists to measure. Measured on this app's own mocks: the
// easy Module 2 contains no hard-labelled items at all, the hard Module 2
// contains no easy ones, and the two sit about 0.85 logits apart.
//
// The previous version knew this and compensated by halving the table's
// published range and reporting the half matching the route taken. That was a
// reasonable guess. This does the real thing instead.
//
// ---------------------------------------------------------------------------
// What it does now: ability first, then equating
// ---------------------------------------------------------------------------
// 1. ITEM DIFFICULTY. Every question gets a difficulty in logits. Its prior is
//    the E/M/H label College Board ships with the question. Its evidence is how
//    students on this platform have actually performed on it. The two are
//    combined by shrinkage (see difficultyLogit): with no responses the label
//    decides, and as responses accumulate the observed value takes over. This
//    is the part that improves on its own - there is no switch to throw, the
//    estimate simply gets closer to this bank's real behaviour every time
//    somebody answers a question.
//
// 2. ABILITY. A Rasch (one-parameter IRT) ability is fitted to the specific
//    items the student actually saw, by maximum likelihood. This is what makes
//    the routing count properly: 15 right out of 22 on the hard Module 2
//    yields a materially higher ability than the same 15 on the easy one,
//    because the model knows those items were harder. No variant fudge factor
//    is needed any more, and none is applied.
//
// 3. EQUATING. That ability is converted into the expected number correct on a
//    REFERENCE FORM - a fixed, non-adaptive form of average difficulty, the
//    kind of test the published table actually describes - and that number is
//    read off the table. This is standard IRT true-score equating, and it uses
//    College Board's published numbers for what they are rather than
//    stretching them over a differently shaped test.
//
// A useful property falls out: the result does not depend on where the
// difficulty scale's zero sits. Add a constant to every item difficulty and the
// fitted ability moves by the same constant, the reference form moves with it,
// and the expected raw score is unchanged. So the E/M/H priors below only have
// to get the SPREAD between easy and hard roughly right, not the absolute
// level - which is the part that can actually be defended.
//
// ---------------------------------------------------------------------------
// The published table
// ---------------------------------------------------------------------------
// RW_CURVE and MATH_CURVE are transcribed from Practice Test #4's scoring
// guide:
//   satsuite.collegeboard.org/media/pdf/scoring-sat-practice-test-4-digital.pdf
//   (c) 2023 College Board, form 2324-BB-852, "Raw Score Conversion Table:
//   Section Scores".
// Cross-checked for SHAPE against Practice Test #6 (2024, form 2324-WKD-1054)
// and #9 (2025, form 2425-WKD-291): all three are flat at the 200 floor for
// roughly the bottom sixth of the raw range, flat at 800 for the top sixth,
// steepest through the middle and widest there. Exact values differ because
// every form is equated independently - which is why no universal official
// formula exists, and why this remains an estimate. Test #4 sits between the
// other two and is the one hand-checked most carefully.
//
// The table's raw scale (0-66 R&W, 0-54 Math) is the paper edition's length,
// which deliberately runs longer than the adaptive digital test to buy with
// extra fixed items the precision adaptivity gets from routing. That mismatch
// used to be papered over with a percent conversion; it is now handled
// properly, because step 3 computes an expected score ON THAT 66- or
// 54-question form rather than pretending our 54 or 44 questions are it.
//
// ---------------------------------------------------------------------------
// Honest limits - still true
// ---------------------------------------------------------------------------
// - A Rasch model assumes every item discriminates equally. The real thing uses
//   a richer model with a per-item discrimination and a guessing floor. Fitting
//   those needs far more responses per item than this platform has; Rasch is
//   the model that behaves sensibly on small samples, which is the right trade
//   today and is why it was chosen.
// - The reference form is synthesised from the bank's own difficulty mix, not
//   from the actual items on College Board's paper form, which are not
//   published.
// - Guessing is not modelled. On a four-option question a student who knows
//   nothing still scores about 25%, so abilities at the very bottom of the
//   scale are flattered. This matters least where students actually sit.
// - It only makes sense for a full mock exam with all four modules. Question
//   Bank and Past Papers have no routing to read, and estimateScore returns
//   null rather than guess.
// - Always label the result an ESTIMATE, never an official score.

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

export type Difficulty = "E" | "M" | "H";

// ---------------------------------------------------------------------------
// Step 1: item difficulty, in logits
// ---------------------------------------------------------------------------
// The prior, from the difficulty label shipped with every question. On a Rasch
// scale these say an average-ability student gets roughly 70% of easy items,
// 50% of medium and 30% of hard - a realistic spread for SAT items, and the
// spread is the only thing that has to be right (see the header: the estimate
// is invariant to shifting the whole scale).
const DIFFICULTY_PRIOR: Record<Difficulty, number> = { E: -0.85, M: 0, H: 0.85 };

// How much observed evidence is needed before it outweighs the label. This is
// the weight of the prior expressed in responses: at 15 responses the estimate
// is half label and half data, at 60 it is 80% data. Deliberately cautious for
// a platform this young - the label is a real signal, written by the people who
// wrote the item, and should not be discarded on the strength of a dozen
// answers from a handful of students.
const PRIOR_WEIGHT = 15;

// Aggregate performance on one question, from the question_item_stats function.
// That function already refuses to report anything with fewer than 5 responses
// behind it, so whatever arrives here is worth listening to.
export type ItemStat = { attempts: number; correct: number };

// One question as the student met it. Unanswered questions belong here too,
// with correct: false - a blank is scored as wrong on the real test, and
// leaving it out would quietly shorten the exam and inflate the ability fit.
export type ItemResponse = {
  questionId: string;
  section: ExamSection;
  difficulty: Difficulty;
  correct: boolean;
};

function difficultyLogit(difficulty: Difficulty, stat: ItemStat | undefined): number {
  const prior = DIFFICULTY_PRIOR[difficulty];
  if (!stat || stat.attempts <= 0) return prior;

  // +0.5 / +1 keeps a question everybody got right (or nobody did) from
  // producing an infinite difficulty. It is the standard continuity
  // correction, and its influence fades as the sample grows.
  const p = (stat.correct + 0.5) / (stat.attempts + 1);
  const observed = Math.log((1 - p) / p);

  const blended = (stat.attempts * observed + PRIOR_WEIGHT * prior) / (stat.attempts + PRIOR_WEIGHT);
  // No real SAT item sits outside this, and clamping stops one freak question
  // from dominating a whole section's fit.
  return Math.min(3, Math.max(-3, blended));
}

// ---------------------------------------------------------------------------
// Step 2: ability, by maximum likelihood
// ---------------------------------------------------------------------------
const probability = (ability: number, difficulty: number) => 1 / (1 + Math.exp(difficulty - ability));

// For the Rasch model the maximum-likelihood ability sits exactly where the sum
// of predicted probabilities equals the number the student actually got right.
// That sum rises strictly with ability, so the fit is a root-find on a
// monotonic function.
//
// Solved by BISECTION rather than Newton-Raphson, which is the obvious choice
// and was the wrong one. Newton needs a bounded step, and a bounded Newton on
// this function oscillates: when the items turn out much harder than the
// starting guess, the first step overshoots to the upper bound, where the
// derivative is nearly zero, so the next step is thrown far below the answer -
// and it cycles between the two forever, finishing on whichever end the last
// iteration happened to land. Caught by the harness in scratchpad: a student
// whose items had all been measured hard came out with a LOWER ability than
// the same answers on easier items, which is backwards.
//
// Bisection cannot do that. Each step halves a bracket that provably contains
// the answer, so it converges to ~1e-16 of the bracket here and needs no
// derivative at all. A target outside the bracket simply lands on the nearer
// end, which is the clamp we would have wanted anyway.
const ABILITY_BOUND = 6;

function fitAbility(difficulties: number[], correctCount: number): number {
  if (difficulties.length === 0) return 0;

  // A perfect or empty score has no finite maximum likelihood - the honest
  // answer is "unbounded ability" - so the target is nudged inside the bounds.
  // estimateSection handles those two cases outright and never reaches here,
  // but the nudge stays so this function is safe to call on its own.
  const target = Math.min(difficulties.length - 0.3, Math.max(0.3, correctCount));

  const expectedAt = (ability: number) => {
    let total = 0;
    for (const difficulty of difficulties) total += probability(ability, difficulty);
    return total;
  };

  let low = -ABILITY_BOUND;
  let high = ABILITY_BOUND;
  for (let step = 0; step < 50; step++) {
    const middle = (low + high) / 2;
    if (expectedAt(middle) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

// ---------------------------------------------------------------------------
// Step 3: equating onto the published form
// ---------------------------------------------------------------------------
// The reference form is a fixed, non-adaptive test of average difficulty - what
// the published table describes. Its items are not published, so it is
// synthesised from this bank's own difficulty mix, measured on the live bank:
// 1,173 easy, 1,091 medium and 1,023 hard out of 3,287.
const REFERENCE_MIX: { difficulty: Difficulty; share: number }[] = [
  { difficulty: "E", share: 1173 / 3287 },
  { difficulty: "M", share: 1091 / 3287 },
  { difficulty: "H", share: 1023 / 3287 },
];

// The paper form's length, which is the scale the published table is indexed
// on. Not our module sizes - that mismatch is the whole point of step 3.
const REFERENCE_LENGTH: Record<ExamSection, number> = { rw: 66, math: 54 };

// Expected number correct on a reference form of `length` questions, for a
// student of this ability. Fractional item counts are wanted here rather than
// tolerated: this is an expectation, not a simulation, so there is no rounding
// to accumulate and no random draw that could score the same student
// differently twice.
function expectedRawOnReferenceForm(ability: number, length: number): number {
  let expected = 0;
  for (const { difficulty, share } of REFERENCE_MIX) {
    expected += share * length * probability(ability, DIFFICULTY_PRIOR[difficulty]);
  }
  return expected;
}

// Reads a raw score off a published curve, interpolating between rows. Unlike
// the percent-based lookup this replaces, `raw` already sits on the curve's own
// scale, so this is a straight table read.
function readCurve(curve: CurvePoint[], raw: number): { lower: number; upper: number } {
  const top = curve.length - 1;
  const position = Math.min(top, Math.max(0, raw));
  const i = Math.floor(position);
  const j = Math.min(top, i + 1);
  const a = curve[i];
  const b = curve[j];
  if (i === j) return { lower: a.lower, upper: a.upper };
  const fraction = position - i;
  return {
    lower: a.lower + (b.lower - a.lower) * fraction,
    upper: a.upper + (b.upper - a.upper) * fraction,
  };
}

const roundTo10 = (n: number) => Math.round(n / 10) * 10;

export type SectionScoreEstimate = {
  section: ExamSection;
  raw: number;
  rawMax: number;
  low: number;
  high: number;
  // The single headline number for this section. The owner was explicit that a
  // student should see one confident number rather than "somewhere between X
  // and Y" - low/high remain for anyone who wants the range, shown smaller.
  mid: number;
  // The fitted Rasch ability, kept so a future calibration against real
  // reported SAT scores can be checked without re-deriving it.
  ability: number;
};

export type ScoreEstimate = {
  rw: SectionScoreEstimate;
  math: SectionScoreEstimate;
  totalLow: number;
  totalHigh: number;
  // rw.mid + math.mid. Both are already multiples of 10, so this is too.
  totalMid: number;
  // How many of the questions behind this estimate had real measured difficulty
  // rather than only their label. This is the number that climbs over time, and
  // it is what lets a screen say honestly how well grounded the estimate is.
  calibratedItems: number;
  totalItems: number;
};

function estimateSection(
  section: ExamSection,
  responses: ItemResponse[],
  stats: ReadonlyMap<string, ItemStat>,
  curve: CurvePoint[]
): SectionScoreEstimate {
  const difficulties = responses.map((r) => difficultyLogit(r.difficulty, stats.get(r.questionId)));
  const raw = responses.filter((r) => r.correct).length;
  const length = REFERENCE_LENGTH[section];

  const ability = fitAbility(difficulties, raw);

  // A flawless section is an 800 and a blank one is a 200, and the model must
  // not be cleverer than that. Both are genuinely special cases: neither has a
  // finite maximum-likelihood ability, and no bracket is wide enough to reach
  // the end of the curve through the expectation, because the expected score
  // only approaches a full form asymptotically. Left to the general path a
  // perfect exam reported 790, which reads as a mistake to the student who sat
  // it - and it is one.
  //
  // A perfect total can only be reached by the hard route anyway: clearing
  // Module 1 is what routes a student into the harder Module 2, so this is not
  // a way to earn the top of the scale off the easier form.
  const referenceRaw =
    raw === responses.length ? length : raw === 0 ? 0 : expectedRawOnReferenceForm(ability, length);
  const { lower, upper } = readCurve(curve, referenceRaw);

  return {
    section,
    raw,
    rawMax: responses.length,
    low: Math.max(200, roundTo10(lower)),
    high: Math.min(800, roundTo10(upper)),
    // Rounded once, from the unrounded midpoint, rather than from the two
    // already-rounded ends - rounding twice can drift the headline by 10.
    mid: Math.min(800, Math.max(200, roundTo10(lower + (upper - lower) / 2))),
    ability,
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

// Returns null unless a complete mock attempt is present: all four modules
// finished, and at least one scored question in each section.
//
// `responses` must contain EVERY question in those four modules, answered or
// not, with unanswered ones marked incorrect - see ItemResponse. `stats` may be
// empty, in which case every item falls back to its published difficulty label
// and the estimate is still produced, just less precisely.
export function estimateScore(
  finished: FinishedModule[],
  responses: ItemResponse[],
  stats: ReadonlyMap<string, ItemStat>
): ScoreEstimate | null {
  const rw1 = finished.find((m) => m.section === "rw" && m.moduleNo === 1);
  const rw2 = finished.find((m) => m.section === "rw" && m.moduleNo === 2);
  const math1 = finished.find((m) => m.section === "math" && m.moduleNo === 1);
  const math2 = finished.find((m) => m.section === "math" && m.moduleNo === 2);
  if (!rw1 || !rw2 || !math1 || !math2) return null;

  const rwResponses = responses.filter((r) => r.section === "rw");
  const mathResponses = responses.filter((r) => r.section === "math");
  // A section with no items cannot be fitted, and reporting a floor of 200 for
  // it would look like a result rather than the absence of one. Refusing is the
  // policy this file already applies to incomplete data, and the caller already
  // handles null by showing no estimate. A missing score is recoverable; a
  // wrong one a student plans their year around is not.
  if (rwResponses.length === 0 || mathResponses.length === 0) return null;

  const rw = estimateSection("rw", rwResponses, stats, RW_CURVE);
  const math = estimateSection("math", mathResponses, stats, MATH_CURVE);

  return {
    rw,
    math,
    totalLow: rw.low + math.low,
    totalHigh: rw.high + math.high,
    totalMid: rw.mid + math.mid,
    calibratedItems: responses.filter((r) => stats.has(r.questionId)).length,
    totalItems: responses.length,
  };
}

// READING A BANKED ESTIMATE BACK OUT OF jsonb.
//
// mock_sessions.score_estimate holds the estimate an attempt was FIRST shown,
// so the number cannot drift as question_item_stats accumulates (see migration
// 20260908120000). jsonb will hold anything, though: a row written by an older
// shape of this type, a partial write, a value edited by hand while debugging.
// The results screen must survive all of those, because the student on the
// other end of it did nothing wrong.
//
// So this validates rather than casts. Every number is checked with
// Number.isFinite - not `typeof === "number"`, which is true for NaN, and a
// NaN total renders on the results screen as the literal text "NaN".
//
// Returning null is not an error path. It means "nothing usable is banked",
// and the caller answers that by computing the estimate and banking it.
function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseSection(value: unknown, section: ExamSection): SectionScoreEstimate | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.section !== section) return null;
  for (const key of ["raw", "rawMax", "low", "high", "mid", "ability"]) {
    if (!finiteNumber(v[key])) return null;
  }
  return {
    section,
    raw: v.raw as number,
    rawMax: v.rawMax as number,
    low: v.low as number,
    high: v.high as number,
    mid: v.mid as number,
    ability: v.ability as number,
  };
}

export function parseStoredEstimate(value: unknown): ScoreEstimate | null {
  // Arrays are objects too, and an array is never a valid estimate.
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;

  const rw = parseSection(v.rw, "rw");
  const math = parseSection(v.math, "math");
  if (!rw || !math) return null;

  for (const key of ["totalLow", "totalHigh", "totalMid", "calibratedItems", "totalItems"]) {
    if (!finiteNumber(v[key])) return null;
  }

  return {
    rw,
    math,
    totalLow: v.totalLow as number,
    totalHigh: v.totalHigh as number,
    totalMid: v.totalMid as number,
    calibratedItems: v.calibratedItems as number,
    totalItems: v.totalItems as number,
  };
}

// MAY THIS ESTIMATE BE MADE PERMANENT?
//
// Showing a score and banking one are different decisions and this separates
// them. A student who has just finished a 2h14m exam is never told "no score,
// come back later" - that judgement belongs to the caller, and it always shows
// whatever it computed. This answers only the narrower question of whether the
// number is solid enough to freeze forever.
//
// It is not, if the calibration input never arrived. estimateScore falls back
// to each question's published difficulty LABEL when question_item_stats
// returns nothing, and that fallback is fine as a temporary answer - it was
// designed as one. It is not fine as a permanent one: a transient RPC failure
// during a database hiccup would otherwise freeze a materially different score
// on the one screen a student plans their year around, with no re-score tool
// anywhere in the app and nothing on screen admitting it happened.
//
// Refusing to bank is self-healing. Nothing is written, so the next view
// recomputes, and the first view whose stats read actually succeeded is the
// one that sticks.
export function shouldBankEstimate(
  estimate: ScoreEstimate | null,
  calibrationHealthy: boolean
): boolean {
  // A null estimate is estimateScore declining to guess. Banking a refusal
  // would freeze the refusal in place.
  if (!estimate) return false;
  return calibrationHealthy;
}

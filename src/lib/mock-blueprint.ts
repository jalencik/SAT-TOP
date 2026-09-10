// THE SHAPE OF ONE DIGITAL SAT, AND THE ONLY COPY OF IT.
//
// A mock is six parts: Reading and Writing modules 1 and 2, and Maths modules
// 1 and 2. Module 2 is built twice - an easier and a harder version - because
// the real exam is adaptive and picks one for the student based on module 1.
// Both have to exist before anyone can sit the paper.
//
// WHY THIS FILE EXISTS AT ALL, which is the part worth reading.
//
// All of this used to live inside `scripts/generate-mock.ts`, as constants
// sitting next to a module-scope `main()` and a `process.loadEnvFile()`. That
// put the owner in an impossible position: the admin panel could create a
// mock's title and nothing else, so every mock he made was permanently
// unpublishable, and the screen's own advice was to run a file he cannot run.
//
// The obvious fix - copy these tables into a Server Action - is the one that
// must not be taken. It would leave two blueprints, and the one students
// actually sit would be whichever the button used, while the one anybody
// checked against College Board's specification would be the other. Two
// blueprints that can drift silently is a worse defect than a missing button.
//
// So the blueprint lives here, alone, and both the script and the admin button
// are thin callers. `tests/mock-blueprint.test.ts` fails if the script ever
// grows its own copy back.
//
// NOTHING IN THIS FILE MAY DO I/O. No Supabase client, no process.env, no
// "use client". It is imported by a Server Action, by a CLI script and by a
// test running under --conditions=react-server; anything stateful here breaks
// at least one of the three. Selecting the actual questions is the database's
// job - see the build_mock_parts function - because picking 147 questions
// across 24 buckets is ~57 round trips from Node and one statement from SQL,
// and it has to be all-or-nothing.

export type MockSection = "rw" | "math";
export type MockVariant = "base" | "easy" | "hard";
export type MockDifficulty = "E" | "M" | "H";

/** One (domain, difficulty) bucket a module draws from, and how many it takes. */
export type MockPick = {
  domain: string;
  difficulty: MockDifficulty;
  count: number;
};

export type MockModuleSpec = {
  section: MockSection;
  moduleNo: 1 | 2;
  variant: MockVariant;
  timeLimitSec: number;
  picks: MockPick[];
};

// College Board's own content distribution. 27 questions in a Reading and
// Writing module, 22 in a Maths module. Change one of these and the thing the
// student sits is no longer a Digital SAT, which is why the test pins them.
const RW_DOMAINS: { domain: string; count: number }[] = [
  { domain: "Information and Ideas", count: 7 },
  { domain: "Craft and Structure", count: 8 },
  { domain: "Expression of Ideas", count: 5 },
  { domain: "Standard English Conventions", count: 7 },
];

const MATH_DOMAINS: { domain: string; count: number }[] = [
  { domain: "Algebra", count: 8 },
  { domain: "Advanced Math", count: 8 },
  { domain: "Problem-Solving and Data Analysis", count: 3 },
  { domain: "Geometry and Trigonometry", count: 3 },
];

const RW_TIME_LIMIT_SEC = 32 * 60;
const MATH_TIME_LIMIT_SEC = 35 * 60;

/** Splits `total` as evenly as possible across `parts` buckets, remainder first. */
function splitEvenly(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  let remainder = total - base * parts;
  const out = new Array<number>(parts).fill(base);
  for (let i = 0; i < out.length && remainder > 0; i++, remainder--) out[i]++;
  return out;
}

// THE ADAPTIVE RULE. Module 1 is mixed across all three difficulties, because
// it is what decides which module 2 the student gets. Module 2 is then either
// the easier half of the range or the harder half - never the whole range, or
// it would not be adapting to anything.
function difficultySplit(
  count: number,
  variant: MockVariant
): { difficulty: MockDifficulty; count: number }[] {
  if (variant === "base") {
    const [e, m, h] = splitEvenly(count, 3);
    return [
      { difficulty: "E", count: e },
      { difficulty: "M", count: m },
      { difficulty: "H", count: h },
    ];
  }
  if (variant === "easy") {
    const [e, m] = splitEvenly(count, 2);
    return [
      { difficulty: "E", count: e },
      { difficulty: "M", count: m },
    ];
  }
  const [m, h] = splitEvenly(count, 2);
  return [
    { difficulty: "M", count: m },
    { difficulty: "H", count: h },
  ];
}

function buildModule(
  section: MockSection,
  moduleNo: 1 | 2,
  variant: MockVariant
): MockModuleSpec {
  const domains = section === "rw" ? RW_DOMAINS : MATH_DOMAINS;
  const picks: MockPick[] = [];
  for (const { domain, count } of domains) {
    for (const part of difficultySplit(count, variant)) {
      // A zero-count bucket would ask the database for nothing and still take
      // up a row in the spec, so it is dropped here rather than guarded for
      // everywhere downstream.
      if (part.count > 0) picks.push({ domain, difficulty: part.difficulty, count: part.count });
    }
  }
  return {
    section,
    moduleNo,
    variant,
    timeLimitSec: section === "rw" ? RW_TIME_LIMIT_SEC : MATH_TIME_LIMIT_SEC,
    picks,
  };
}

/** The six parts of one mock, in the order a student meets them. */
export const MOCK_BLUEPRINT: MockModuleSpec[] = [
  buildModule("rw", 1, "base"),
  buildModule("rw", 2, "easy"),
  buildModule("rw", 2, "hard"),
  buildModule("math", 1, "base"),
  buildModule("math", 2, "easy"),
  buildModule("math", 2, "hard"),
];

/**
 * How many questions one mock consumes: 3 x 27 + 3 x 22.
 *
 * Both module 2 variants are built even though a student sits only one, so a
 * mock spends 147 questions from the bank rather than the 98 a student answers.
 * The admin screen states this before the owner presses Build, because the
 * bank is finite and the number is not obvious.
 */
export const QUESTIONS_PER_MOCK: number = MOCK_BLUEPRINT.reduce(
  (n, m) => n + m.picks.reduce((k, p) => k + p.count, 0),
  0
);

export type MockDemand = {
  section: MockSection;
  domain: string;
  difficulty: MockDifficulty;
  count: number;
};

/**
 * What one mock takes from each (section, domain, difficulty) bucket.
 *
 * Collapsed across the six modules on purpose: the question bank is one shared
 * pool, so "how many more mocks can I build?" is answered per bucket, not per
 * module. Dividing each bucket's unused count by its demand here and taking the
 * smallest answer gives the honest number - and names the bucket that runs out
 * first, which is what the refusal message needs to say.
 */
export function blueprintDemand(): MockDemand[] {
  const totals = new Map<string, MockDemand>();
  for (const m of MOCK_BLUEPRINT) {
    for (const p of m.picks) {
      const key = `${m.section}|${p.domain}|${p.difficulty}`;
      const existing = totals.get(key);
      if (existing) existing.count += p.count;
      else totals.set(key, { section: m.section, domain: p.domain, difficulty: p.difficulty, count: p.count });
    }
  }
  return [...totals.values()];
}

/** The spec as the database wants it: snake_case, plain JSON, no functions. */
export type MockBlueprintSpecModule = {
  section: MockSection;
  module_no: 1 | 2;
  variant: MockVariant;
  time_limit_sec: number;
  picks: MockPick[];
};

/**
 * The blueprint in the shape `build_mock_parts(uuid, jsonb)` reads.
 *
 * Handing the spec to the database rather than embedding it in SQL is what
 * keeps this file the only copy: the function is generic - "given these
 * buckets, pick unused questions and insert the parts atomically" - and knows
 * nothing about the SAT.
 */
export function mockBlueprintSpec(): MockBlueprintSpecModule[] {
  return MOCK_BLUEPRINT.map((m) => ({
    section: m.section,
    module_no: m.moduleNo,
    variant: m.variant,
    time_limit_sec: m.timeLimitSec,
    picks: m.picks.map((p) => ({ ...p })),
  }));
}

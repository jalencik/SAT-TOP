// The landing page's editable content: teacher profiles, student results,
// and course pricing. Stored as one JSON row per section in the
// `site_content` table (see the 20260806130000 migration for why one table).
//
// Postgres cannot check the shape of a jsonb column, so every section is
// parsed here against an explicit schema. Anything missing or the wrong type
// falls back to the default below - which is byte-for-byte what the
// migration seeds. The consequence is the one that matters for a founder who
// cannot debug: a bad edit, a half-run migration, or an unreachable database
// degrades the landing page to its seeded state instead of blanking a
// section or throwing a 500.

import { createServerSupabaseClient } from "@/lib/supabase/server";

export type Teacher = {
  id: string;
  name: string;
  role: string;
  scoreLabel: string;
  photoUrl: string;
  blurb: string;
  highlight: string;
};

export type TeachersSection = {
  eyebrow: string;
  heading: string;
  items: Teacher[];
};

/** One student's published result. `story` is their own words, or empty. */
export type StudentResult = {
  id: string;
  name: string;
  total: number;
  ebrw: number;
  math: number;
  story: string;
};

export type ResultsStats = {
  studentCount: number;
  averageScore: number;
  averageImprovement: number;
  minImprovement: number;
  maxImprovement: number;
  benchmarkScore: number;
  benchmarkLabel: string;
  benchmarkSource: string;
};

export type ResultsSection = {
  eyebrow: string;
  heading: string;
  stats: ResultsStats;
  students: StudentResult[];
};

export type CoursePrice = {
  amount: number;
  note: string;
};

export type Course = {
  id: string;
  title: string;
  subtitle: string;
  summary: string;
  /** Optional ribbon, e.g. "Most popular". Empty means no ribbon. */
  badge: string;
  highlights: string[];
  bestForLabel: string;
  bestFor: string[];
  goal: string;
  prices: CoursePrice[];
};

export type CoursesSection = {
  eyebrow: string;
  heading: string;
  items: Course[];
};

/**
 * "soon" marks a feature that is advertised but not built yet, so the card
 * carries a Coming soon pill instead of claiming it works. Only an exact
 * "soon" counts - anything unrecognised renders as live, which is the safe
 * direction to fail for a flag whose whole job is honesty.
 */
export type FeatureStatus = "live" | "soon";

export type Feature = {
  id: string;
  title: string;
  body: string;
  status: FeatureStatus;
};

export type FeaturesSection = {
  eyebrow: string;
  heading: string;
  items: Feature[];
};

export type SiteContent = {
  teachers: TeachersSection;
  results: ResultsSection;
  courses: CoursesSection;
  features: FeaturesSection;
};

export type SectionKey = keyof SiteContent;
export const SECTION_KEYS: SectionKey[] = [
  "teachers",
  "results",
  "courses",
  "features",
];

// ---------------------------------------------------------------------------
// Defaults - keep in sync with the migration seed.
// ---------------------------------------------------------------------------

export const DEFAULT_CONTENT: SiteContent = {
  teachers: {
    eyebrow: "The people behind the results",
    heading: "Meet our teachers.",
    items: [
      {
        id: "ulugbek-nishonov",
        name: "Ulug'bek Nishonov",
        role: "SAT expert",
        scoreLabel: "SAT 1560",
        photoUrl: "/teachers/ulugbek-nishonov-portrait.webp",
        blurb:
          "SAT 1560 with a perfect 800 in Math, and an International Math Olympiadist. A year and a half of teaching, and more than 1,000 students so far.",
        highlight: "Students reaching 770+ in Math and 1400+ overall.",
      },
      {
        id: "omadbek-abdumannobov",
        name: "Omadbek Abdumannobov",
        role: "Math teacher",
        scoreLabel: "SAT 1470",
        photoUrl: "/teachers/omadbek-abdumannobov-portrait.webp",
        blurb:
          "SAT 1470 with a perfect 800 in Math, and IELTS 7.5. A year and a half teaching SAT Math to more than 600 students.",
        highlight: "Students scoring up to 800 in Math.",
      },
      {
        id: "jahongir-boltayev",
        name: "Jahongir Boltayev",
        role: "English teacher",
        scoreLabel: "SAT EBRW 710+",
        photoUrl: "/teachers/jahongir-boltayev-portrait.webp",
        blurb:
          "710+ on SAT EBRW and IELTS 7. A year and a half teaching SAT English to more than 600 students.",
        highlight: "Students scoring up to 760 in EBRW.",
      },
    ],
  },
  results: {
    eyebrow: "Results",
    heading: "The scores our students actually got.",
    stats: {
      studentCount: 15,
      averageScore: 1399,
      averageImprovement: 111,
      minImprovement: 70,
      maxImprovement: 150,
      benchmarkScore: 1029,
      benchmarkLabel: "Average test taker",
      benchmarkSource: "College Board, mean total score for the Class of 2025",
    },
    students: [],
  },
  features: {
    eyebrow: "Features",
    heading: "Everything the exam asks of you, in one place.",
    items: [
      {
        id: "mocks",
        title: "Real exam-style mocks",
        body: "Practise in the same environment as the real exam, in a pixel-faithful test interface.",
        status: "soon",
      },
      {
        id: "study-plan",
        title: "A study plan that adapts",
        body: "Tell us your test date and your target, and get a day-by-day plan that changes as you improve.",
        status: "soon",
      },
      {
        id: "courses",
        title: "Courses and feedback",
        body: "Study the courses that match your weak points, and find out what to fix before the next mock.",
        status: "live",
      },
      {
        id: "calculator",
        title: "Built-in Desmos calculator",
        body: "The exact graphing calculator from test day, embedded in every math question.",
        status: "soon",
      },
      {
        id: "vocabulary",
        title: "Vocabulary, as a game",
        body: "Lock in the words you keep tripping over through short interactive rounds, not flashcard drudgery.",
        status: "live",
      },
      {
        id: "live-lessons",
        title: "Individual live lessons",
        body: "Book one-to-one lessons and personal mentorship with mentors who scored 1500+ themselves.",
        status: "live",
      },
    ],
  },
  courses: {
    eyebrow: "Courses",
    heading: "Built around your exam date.",
    items: [
      {
        id: "pre-sat-math",
        title: "Pre-SAT Math",
        subtitle: "Build a Strong Foundation for SAT Success",
        summary:
          "The perfect starting point for students who want to master SAT Math from the ground up.",
        badge: "",
        highlights: [
          "Learn SAT Math from the basics",
          "Cover all essential SAT Math topics",
          "Understand concepts logically instead of memorizing formulas",
          "Improve speed and accuracy in problem-solving",
          "Build a foundation for a future 750+ Math score",
          "3 classes per week",
          "2-hour live lessons",
          "1-month program",
          "Small-group learning environment",
        ],
        bestForLabel: "Best for students who",
        bestFor: [
          "Are new to SAT preparation",
          "Need stronger Math fundamentals",
          "Want to improve their SAT Math score",
        ],
        goal: "",
        prices: [{ amount: 300000, note: "1 month" }],
      },
      {
        id: "sat-august-intensive",
        title: "SAT August Intensive",
        subtitle: "60-Day SAT Preparation Program",
        summary: "Designed for students aiming for the August SAT exam.",
        badge: "",
        highlights: [
          "3 Math classes per week",
          "3 English classes per week",
          "1 weekly review session",
          "Daily live lessons (2-3 hours)",
          "Small groups of up to 25 students",
          "Continuous monitoring and progress tracking",
          "Regular mock tests and detailed analysis",
          "All lessons are recorded for later access",
        ],
        bestForLabel: "Requirements",
        bestFor: [
          "Math: Grade 8-9 foundation",
          "English: B1-B2 level recommended",
          "Taught by SAT Math instructors (800/800) and SAT English instructors (710-760/800)",
        ],
        goal: "Opportunity to achieve a 1350+ SAT score with intensive preparation.",
        prices: [
          { amount: 550000, note: "1 subject / 2 months" },
          { amount: 990000, note: "Math + English / 2 months" },
        ],
      },
      {
        id: "sat-september-intensive",
        title: "SAT September Intensive",
        subtitle: "90-Day SAT Preparation Program",
        summary: "Perfect for students targeting the September SAT exam.",
        badge: "",
        highlights: [
          "3 Math classes per week",
          "3 English classes per week",
          "1 weekly review session",
          "Daily live lessons (2-3 hours)",
          "Small groups of up to 25 students",
          "Continuous monitoring and feedback",
          "Weekly mock exams and score analysis",
          "All lessons are recorded for later access",
        ],
        bestForLabel: "Requirements",
        bestFor: [
          "Math: Grade 8-9 foundation",
          "English: B1-B2 level recommended",
          "Taught by SAT Math instructors (800/800) and SAT English instructors (710-760/800)",
        ],
        goal: "Opportunity to achieve a 1350+ SAT score in 3 months.",
        prices: [
          { amount: 850000, note: "1 subject / 3 months" },
          { amount: 1400000, note: "Math + English / 3 months" },
        ],
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

function asObject(value: unknown): Json {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : {};
}

function str(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

/** Scores and prices are always non-negative integers; anything else is a typo. */
function int(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  return fallback;
}

function strList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

/**
 * Lists fall back to the seeded defaults only when the key is missing or the
 * wrong type. An explicitly empty array is a real editorial choice - "we have
 * no published student stories yet" - and is preserved.
 */
function list<T>(value: unknown, parse: (row: Json, index: number) => T, fallback: T[]): T[] {
  if (!Array.isArray(value)) return fallback;
  return value.map((row, i) => parse(asObject(row), i));
}

function slug(value: string, index: number, prefix: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || `${prefix}-${index + 1}`;
}

function parseTeachers(data: unknown): TeachersSection {
  const d = asObject(data);
  const fallback = DEFAULT_CONTENT.teachers;
  return {
    eyebrow: str(d.eyebrow, fallback.eyebrow),
    heading: str(d.heading, fallback.heading),
    items: list(
      d.items,
      (row, i): Teacher => {
        const name = str(row.name, "");
        return {
          id: str(row.id, "") || slug(name, i, "teacher"),
          name,
          role: str(row.role, ""),
          scoreLabel: str(row.scoreLabel, ""),
          photoUrl: str(row.photoUrl, ""),
          blurb: str(row.blurb, ""),
          highlight: str(row.highlight, ""),
        };
      },
      fallback.items,
    ).filter((t) => t.name !== ""),
  };
}

function parseResults(data: unknown): ResultsSection {
  const d = asObject(data);
  const fallback = DEFAULT_CONTENT.results;
  const stats = asObject(d.stats);
  return {
    eyebrow: str(d.eyebrow, fallback.eyebrow),
    heading: str(d.heading, fallback.heading),
    stats: {
      studentCount: int(stats.studentCount, fallback.stats.studentCount),
      averageScore: int(stats.averageScore, fallback.stats.averageScore),
      averageImprovement: int(stats.averageImprovement, fallback.stats.averageImprovement),
      minImprovement: int(stats.minImprovement, fallback.stats.minImprovement),
      maxImprovement: int(stats.maxImprovement, fallback.stats.maxImprovement),
      benchmarkScore: int(stats.benchmarkScore, fallback.stats.benchmarkScore),
      benchmarkLabel: str(stats.benchmarkLabel, fallback.stats.benchmarkLabel),
      benchmarkSource: str(stats.benchmarkSource, fallback.stats.benchmarkSource),
    },
    students: list(
      d.students,
      (row, i): StudentResult => {
        const name = str(row.name, "");
        return {
          id: str(row.id, "") || slug(name, i, "student"),
          name,
          total: int(row.total, 0),
          ebrw: int(row.ebrw, 0),
          math: int(row.math, 0),
          story: str(row.story, ""),
        };
      },
      fallback.students,
    ).filter((s) => s.name !== "" && s.total > 0),
  };
}

function parseCourses(data: unknown): CoursesSection {
  const d = asObject(data);
  const fallback = DEFAULT_CONTENT.courses;
  return {
    eyebrow: str(d.eyebrow, fallback.eyebrow),
    heading: str(d.heading, fallback.heading),
    items: list(
      d.items,
      (row, i): Course => {
        const title = str(row.title, "");
        return {
          id: str(row.id, "") || slug(title, i, "course"),
          title,
          subtitle: str(row.subtitle, ""),
          summary: str(row.summary, ""),
          badge: str(row.badge, ""),
          highlights: strList(row.highlights),
          bestForLabel: str(row.bestForLabel, ""),
          bestFor: strList(row.bestFor),
          goal: str(row.goal, ""),
          prices: list(
            row.prices,
            (price): CoursePrice => ({
              amount: int(price.amount, 0),
              note: str(price.note, ""),
            }),
            [],
          ).filter((p) => p.amount > 0),
        };
      },
      fallback.items,
    ).filter((c) => c.title !== ""),
  };
}

function parseFeatures(data: unknown): FeaturesSection {
  const d = asObject(data);
  const fallback = DEFAULT_CONTENT.features;
  return {
    eyebrow: str(d.eyebrow, fallback.eyebrow),
    heading: str(d.heading, fallback.heading),
    items: list(
      d.items,
      (row, i): Feature => {
        const title = str(row.title, "");
        return {
          id: str(row.id, "") || slug(title, i, "feature"),
          title,
          body: str(row.body, ""),
          status: row.status === "soon" ? "soon" : "live",
        };
      },
      fallback.items,
    ).filter((f) => f.title !== ""),
  };
}

const PARSERS = {
  teachers: parseTeachers,
  results: parseResults,
  courses: parseCourses,
  features: parseFeatures,
} as const;

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * Every editable section, in one query. Never throws: if the table is
 * missing, unreachable, or holds a malformed row, the seeded defaults are
 * returned so the public page still renders.
 */
export async function getSiteContent(): Promise<SiteContent> {
  let rows: { section: string; data: unknown }[] = [];
  try {
    const supabase = createServerSupabaseClient();
    // Bounded by SECTION_KEYS, so this can never approach Supabase's silent
    // ~1000-row cut-off on an unbounded select.
    const { data, error } = await supabase
      .from("site_content")
      .select("section, data")
      .in("section", SECTION_KEYS);
    if (error) throw error;
    rows = data ?? [];
  } catch (error) {
    console.error("[site-content] falling back to seeded defaults:", error);
    return DEFAULT_CONTENT;
  }

  const bySection = new Map(rows.map((r) => [r.section, r.data]));
  return {
    teachers: bySection.has("teachers")
      ? PARSERS.teachers(bySection.get("teachers"))
      : DEFAULT_CONTENT.teachers,
    results: bySection.has("results")
      ? PARSERS.results(bySection.get("results"))
      : DEFAULT_CONTENT.results,
    courses: bySection.has("courses")
      ? PARSERS.courses(bySection.get("courses"))
      : DEFAULT_CONTENT.courses,
    features: bySection.has("features")
      ? PARSERS.features(bySection.get("features"))
      : DEFAULT_CONTENT.features,
  };
}

/**
 * How many questions are actually in the bank, or null if that cannot be
 * established right now.
 *
 * CLAUDE.md quotes 3,290; `npm run verify-bank` counts 3,287. Rather than
 * pick one and let it rot, the page asks the table. Returning null instead of
 * a guess means the copy drops the figure entirely when the count is
 * unavailable - a sentence without a number beats a number that is wrong.
 *
 * `head: true` fetches no rows, so this is a count on the server and is not
 * affected by Supabase's silent ~1000-row cap on unbounded selects.
 */
export async function getQuestionCount(): Promise<number | null> {
  try {
    const supabase = createServerSupabaseClient();
    const { count, error } = await supabase
      .from("questions")
      .select("id", { count: "exact", head: true });
    if (error) throw error;
    return typeof count === "number" ? count : null;
  } catch (error) {
    console.error("[site-content] question count unavailable:", error);
    return null;
  }
}

/**
 * Runs a section through the same parser the public page uses, before it is
 * written. A server action receives whatever the browser sent it, so the
 * admin screens are not trusted to post a well-formed section any more than
 * the database is trusted to hold one.
 *
 * Note the deliberate asymmetry: an explicitly empty list is kept (deleting
 * every teacher is a real thing an admin may want to do), but a section
 * posted with no `items` key at all falls back to the seeded defaults rather
 * than writing an empty page.
 */
export function normalizeSection<K extends SectionKey>(
  key: K,
  data: unknown,
): SiteContent[K] {
  const parse = PARSERS[key] as (input: unknown) => SiteContent[K];
  return parse(data);
}

// ---------------------------------------------------------------------------
// Formatting shared by the public page and the admin screens
// ---------------------------------------------------------------------------

/**
 * 1400000 -> "1 400 000 so'm". Uzbek convention groups with spaces and shows
 * no decimals. ru-RU already groups with a non-breaking space, which is what
 * we want - it stops a price wrapping mid-number on a narrow phone.
 */
export function formatUzs(amount: number): string {
  return `${amount.toLocaleString("ru-RU")} so'm`;
}

/** How far above the benchmark our average sits, e.g. 36 for "+36%". */
export function percentAboveBenchmark(average: number, benchmark: number): number {
  if (benchmark <= 0) return 0;
  return Math.round(((average - benchmark) / benchmark) * 100);
}

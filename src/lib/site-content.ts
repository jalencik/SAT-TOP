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
import { isSafePhotoUrl } from "@/lib/site-content-format";

export type Teacher = {
  id: string;
  name: string;
  role: string;
  scoreLabel: string;
  photoUrl: string;
  blurb: string;
  highlight: string;
};

// "eyebrow", here and in the two sections below, was the line of small capitals
// over the title. Nothing shows it any more and Admin has no field for it. It is
// still read and written back, so saving a section does not change its row.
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
  /** Score before prepping with us. 0 means "not published" - hide the gain. */
  fromScore: number;
  /** Months of prep. 0 means "not published" - hide the prep badge. */
  prepMonths: number;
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
  /**
   * How many days the programme runs, for a cohort that is sold against a
   * specific SAT sitting. 0 or absent means "not a dated cohort" - the summary
   * is then whatever an admin typed and is left alone.
   *
   * Optional because src/components/admin/SiteContentEditor.tsx builds a blank
   * Course literal when an admin adds a row, and that screen has no field for
   * this yet. courseProgramDays() falls back to the length the SUBTITLE
   * already states ("60-Day SAT Preparation Program"), so an admin-added
   * cohort still gets a correct target sitting without one.
   */
  programDays?: number;
};

export type CoursesSection = {
  eyebrow: string;
  heading: string;
  items: Course[];
};

// THERE IS NO `features` SECTION HERE ANY MORE, on purpose.
//
// The feature grid is hardcoded in src/components/landing/Features.tsx -
// "admins should not touch features section, features should stay inherent in
// the website" (the owner's own words), so site-content-admin.ts has no
// saveFeaturesSection and the admin screen has no editor for it. What was
// left behind was a shape nobody rendered: this module still parsed a
// `features` row, and the row in the database still carried the statuses from
// before mocks and Desmos shipped - "Real exam-style mocks: soon", "Built-in
// Desmos calculator: soon" - beside a claim about matching courses to a
// student's weak points that was never built at all.
//
// Nothing served any of it, which is exactly the problem: the next person to
// read that row has no way to tell it is dead, and "the database says the
// mocks are coming soon" is a plausible thing to act on. The shape is gone
// from here and the 20260906191000 migration deletes the row, so there is one
// place to look for what the feature grid says, and it is the component.
export type SiteContent = {
  teachers: TeachersSection;
  results: ResultsSection;
  courses: CoursesSection;
};

export type SectionKey = keyof SiteContent;
export const SECTION_KEYS: SectionKey[] = ["teachers", "results", "courses"];

// ---------------------------------------------------------------------------
// Defaults - keep in sync with what Admin > Landing page shows live. The
// migration seed still says SAT 1560 for Ulug'bek; his score is 1550, and a
// migration that has run is never edited.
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
        scoreLabel: "SAT 1550",
        photoUrl: "/teachers/ulugbek-nishonov-portrait.webp",
        blurb:
          "SAT 1550 with a perfect 800 in Math, and an International Math Olympiadist. A year and a half of teaching, and more than 1,000 students so far.",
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
    // The 15 verified outcomes behind the averages above - name, section
    // split, prep time and their own words, exactly as supplied by the
    // founder (Changes.pdf, pp. 39-44). Every total below is ebrw + math;
    // the aggregate stats above are these 15 rows' own average and range,
    // not a separate claim.
    students: [
      {
        id: "kamolbek-abdujalilov",
        name: "Kamolbek Abdujalilov",
        total: 1500,
        ebrw: 700,
        math: 800,
        fromScore: 1430,
        prepMonths: 2,
        story:
          "Teacher o'zi 1450+ chiqsa kerak deb kutib turgan edim, mana qarang 1500 chiqib qoldi, bunga sababchi siz bo'ldingiz, mingdan ming roziman sizdan, rahmat kattakon, siz ham yorib tashlabsiz, yana bir bor rahmat!",
      },
      {
        id: "jasurbek-daurxonov",
        name: "Jasurbek Daurxonov",
        total: 1480,
        ebrw: 690,
        math: 790,
        fromScore: 1370,
        prepMonths: 3,
        story:
          "Kursda eng yoqqan narsa, o'zim bilan teng darajali o'quvchilar bilan o'qishim bo'ldi, muhit juda ajoyib edi, hamma narsa uchun rahmat ustoz!",
      },
      {
        id: "alijon-baxtiyorov",
        name: "Alijon Baxtiyorov",
        total: 1470,
        ebrw: 690,
        math: 780,
        fromScore: 1340,
        prepMonths: 2,
        story:
          "Sizni yordamiz o'zgacha bu natijamda! Hammaga maslahat beraman, Ulug'bek teacher ni kurslari ham arzon bo'ladi ham sifatli bo'ladi!",
      },
      {
        id: "javodil-toxirov",
        name: "Javodil Toxirov",
        total: 1460,
        ebrw: 760,
        math: 700,
        fromScore: 1370,
        prepMonths: 3,
        story:
          "Ustoz topshirgan kunim hayajon kuchli edi, lekin natijani ko'rib hamma charchoqlar chiqib ketdi. Tavsiyalaringiz va bergan bilimlaringiz uchun rahmat!",
      },
      {
        id: "rustamov-karim",
        name: "Rustamov Karim",
        total: 1460,
        ebrw: 660,
        math: 800,
        fromScore: 1340,
        prepMonths: 2,
        story:
          "Kurslarizni hammaga tavsiya qilaman, kursizda eng yoqqan narsa, o'zim bilan teng darajali o'quvchilar bilan o'qishim bo'ldi, yani siz menga eng yaxshi para topib bergandiz, va darslar zo'r bo'lardi!",
      },
      {
        id: "doniyorbek-rozimatov",
        name: "Doniyorbek Ro'zimatov",
        total: 1440,
        ebrw: 650,
        math: 790,
        fromScore: 1360,
        prepMonths: 2,
        story:
          "Har bir darsdagi mini-testlar va tahlillar imtihonda vaqtni to'g'ri taqsimlashga juda katta yordam berdi. Natija kutilgandek chiqdi!",
      },
      {
        id: "odilbek-mirzaabdullayev",
        name: "Odilbek Mirzaabdullayev",
        total: 1440,
        ebrw: 640,
        math: 800,
        fromScore: 1290,
        prepMonths: 3,
        story:
          "Matematikadan 800 olishni maqsad qilgandim va buni uddaladik! Darslardagi qiyin savollar tahlili imtihonda juda asqatdi.",
      },
      {
        id: "dilshodov-dilxush",
        name: "Dilshodov Dilxush",
        total: 1400,
        ebrw: 620,
        math: 780,
        fromScore: 1280,
        prepMonths: 1,
        story:
          "Shu natijaga erishdim siz bilan 1 oyda! Kurslarizni hammaga tavsiya qilaman, ham arzon ham qimmat kurslardan 1000 marta yaxshi.",
      },
      {
        id: "husniya-nazarova",
        name: "Husniya Nazarova",
        total: 1390,
        ebrw: 600,
        math: 790,
        fromScore: 1250,
        prepMonths: 2,
        story:
          "Ustoz sizni kurslariz chindan bebaxo ekan, mazzazzaaaa qilib o'qidim, english ga ancha qiynaldim, lekin uddaladim, math ga gap bo'lishi mumkin emas shunchaki tariflab bo'lmadi, mana natijam!",
      },
      {
        id: "faxriddin-komiljonov",
        name: "Faxriddin Komiljonov",
        total: 1380,
        ebrw: 610,
        math: 770,
        fromScore: 1310,
        prepMonths: 2,
        story:
          "Har bir xato ustida individual ishlaganimiz imtihon kuni menga katta ishonch berdi. Kurs darslari haqiqatdan ham juda samarali bo'ldi.",
      },
      {
        id: "sitora-alisherova",
        name: "Sitora Alisherova",
        total: 1370,
        ebrw: 570,
        math: 800,
        fromScore: 1220,
        prepMonths: 1,
        story:
          "Teacher men juda xursandman, bergan bilimlarizga rozi bo'ling. Kurs juda bomba bo'ldi, men 800 ololmasam kerak deb o'ylagandim, lekin xudoga shukur 1 oyda 800 natijaga erishdim!",
      },
      {
        id: "ruxsora-fayzullayeva",
        name: "Ruxsora Fayzullayeva",
        total: 1350,
        ebrw: 560,
        math: 790,
        fromScore: 1260,
        prepMonths: 2,
        story:
          "English qismidagi strategiyalar va qiyin matnlar bilan ishlash ko'nikmasi balimni sezilarli darajada oshirishga yordam berdi. Rahmat ustoz!",
      },
      {
        id: "nodirova-aziza",
        name: "Nodirova Aziza",
        total: 1340,
        ebrw: 540,
        math: 800,
        fromScore: 1230,
        prepMonths: 2,
        story:
          "Teacher kattakon rahmat! Bu natijaga erishishim uchun ko'p yordam qildiz, kursizdagi mini guruhlar juda zo'r edi, maqsadli faqat o'qiydiganlar yig'ilgan edi!",
      },
      {
        id: "farida-komilova",
        name: "Farida Komilova",
        total: 1270,
        ebrw: 520,
        math: 750,
        fromScore: 1120,
        prepMonths: 1,
        story:
          "Ustoz men B1-B2 daraja bilan boshlab shunday natijaga 1 oyda erishdim, matematikani 8-sinfgacha bilardim. Rahmat kattakon, bergan bilimlarizga rozi bo'ling!",
      },
      {
        id: "alibek-bekmurodov",
        name: "Alibek Bekmurodov",
        total: 1240,
        ebrw: 470,
        math: 770,
        fromScore: 1150,
        prepMonths: 1,
        story:
          "Kurslariz shunchaki juda zo'r, rahmat kattakon, sizni ham tabriklayman! Ayniqsa matematika darslaridagi metodlar juda oson tushunarli ekan.",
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
        // No month in the name, and no month in the summary. Both used to say
        // "August", which stopped being true the moment the August 22 sitting
        // happened - see applyCourseSittings for how the summary is generated
        // now. The 20260906191000 migration carries the same change to the
        // site_content row that overrides these defaults in production.
        id: "sat-intensive-60-day",
        title: "SAT Intensive — 2 Months",
        subtitle: "60-Day SAT Preparation Program",
        summary: "Designed for students preparing for their next SAT sitting.",
        programDays: 60,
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
        id: "sat-intensive-90-day",
        title: "SAT Intensive — 3 Months",
        subtitle: "90-Day SAT Preparation Program",
        summary: "Designed for students preparing for their next SAT sitting.",
        programDays: 90,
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
          // Dropped to "" unless next/image can actually render it. This is
          // the half of the check that protects the page: next/image THROWS on
          // a host outside images.remotePatterns, and with no error boundary
          // anywhere in src/app that takes down the WHOLE landing page render
          // for every visitor - not just the one teacher card. Teachers.tsx
          // already skips the <Image> entirely when this is "", so a rejected
          // URL costs one photo instead of the site.
          //
          // Enforced here, on the way OUT of the database, rather than only in
          // the editor, so it also holds for a row written before this check
          // existed or edited by hand in Supabase.
          photoUrl: isSafePhotoUrl(str(row.photoUrl, "")) ? str(row.photoUrl, "") : "",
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
          fromScore: int(row.fromScore, 0),
          prepMonths: int(row.prepMonths, 0),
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
          programDays: int(row.programDays, 0),
        };
      },
      fallback.items,
    ).filter((c) => c.title !== ""),
  };
}

// ---------------------------------------------------------------------------
// Dated cohorts
// ---------------------------------------------------------------------------

/** One published SAT sitting, as sat_exam_dates holds it. */
export type ExamSitting = { examDate: string; label: string };

/** Uzbekistan is UTC+5 all year - no DST, so a fixed offset is exact. */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Today in Tashkent as a YYYY-MM-DD key, which is the shape sat_exam_dates uses. */
export function tashkentToday(now: number = Date.now()): string {
  return new Date(now + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(dayKey: string, days: number): string {
  return new Date(Date.parse(`${dayKey}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * How long this cohort runs, in days.
 *
 * Explicit `programDays` first; otherwise the length the subtitle already
 * states in words ("60-Day SAT Preparation Program"). Reading the subtitle is
 * not a guess - it is the admin's own statement of the programme's length,
 * and it means a cohort added through the admin screen, which has no
 * programDays field, still targets the right sitting.
 */
export function courseProgramDays(course: Course): number {
  if (typeof course.programDays === "number" && course.programDays > 0) {
    return Math.round(course.programDays);
  }
  const stated = /(\d{1,3})\s*-?\s*day\b/i.exec(course.subtitle);
  return stated ? Number(stated[1]) : 0;
}

/**
 * The first sitting a cohort starting TODAY could actually prepare a student
 * for: the earliest published date at least `programDays` away.
 *
 * Returns null when the course is not a dated cohort, or when no published
 * sitting is far enough out. Null is the honest answer in both cases - the
 * copy then drops the date rather than naming one it cannot serve, the same
 * way getQuestionCount drops the bank size when it cannot be read.
 */
export function resolveCourseSitting(
  programDays: number,
  today: string,
  sittings: ExamSitting[],
): ExamSitting | null {
  if (programDays <= 0) return null;
  const earliest = addDays(today, programDays);
  return (
    [...sittings]
      .sort((a, b) => a.examDate.localeCompare(b.examDate))
      .find((s) => s.examDate >= earliest) ?? null
  );
}

/**
 * Rewrites the summary of every dated cohort against the real exam calendar.
 *
 * WHY THE SUMMARY IS GENERATED RATHER THAN EDITED. On 2026-09-06 this section
 * was selling a "60-Day SAT Preparation Program... for the August SAT exam"
 * and a 90-day one "targeting the September SAT exam". The August sitting had
 * happened fifteen days earlier and there is no September sitting at all -
 * two of the three paid offers on the highest-traffic public page could not be
 * delivered as described. Nobody typed anything wrong; the copy simply
 * outlived the date it named.
 *
 * A hand-typed exam month is a claim with an expiry date, so for a course that
 * declares a programme length the summary is not an editable field any more:
 * it is derived, on every render, from sat_exam_dates - the same table
 * /sat-imtihon-sanalari renders. An admin who wants the summary back writes
 * the course with no programme length in its subtitle and no programDays.
 */
export function applyCourseSittings(
  section: CoursesSection,
  today: string,
  sittings: ExamSitting[],
): CoursesSection {
  return {
    ...section,
    items: section.items.map((course) => {
      const days = courseProgramDays(course);
      if (days <= 0) return course;
      const sitting = resolveCourseSitting(days, today, sittings);
      return {
        ...course,
        summary: sitting
          ? `Designed for students aiming for the ${sitting.label} SAT exam.`
          : "Designed for students preparing for their next SAT sitting.",
      };
    }),
  };
}

/**
 * The highest SAT TOTAL any listed teacher has published, or null.
 *
 * The homepage sold "mentors who scored 1500+" while the Teachers section on
 * the same page listed a 1470 and an EBRW-only 710+, so a visitor could
 * disprove the claim by scrolling. Any score the page prints now comes from
 * this list, which is the same data the Teachers section reads.
 *
 * A section score is never counted as a total: "SAT EBRW 710+" and "SAT Math
 * 800" are both in the 400-1600 range a total lives in, and reading either as
 * a total would invent a score nobody claimed. Labels naming a section are
 * skipped outright rather than parsed more cleverly.
 */
const SECTION_SCORE = /\b(EBRW|Math|Maths|Reading|Writing|Verbal)\b/i;

export function topMentorScore(teachers: Teacher[]): number | null {
  let best: number | null = null;
  for (const teacher of teachers) {
    const label = teacher.scoreLabel;
    if (!/\bSAT\b/i.test(label) || SECTION_SCORE.test(label)) continue;
    for (const match of label.matchAll(/\d{3,4}/g)) {
      const score = Number(match[0]);
      // The Digital SAT total scale is 400-1600 and always a multiple of 10.
      if (score < 400 || score > 1600 || score % 10 !== 0) continue;
      if (best === null || score > best) best = score;
    }
  }
  return best;
}

const PARSERS = {
  teachers: parseTeachers,
  results: parseResults,
  courses: parseCourses,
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
  // Published sittings, for the dated course cohorts. Read alongside the
  // content rather than typed into them - see applyCourseSittings for why a
  // month name in this copy is a claim with an expiry date. An unreachable
  // table leaves this empty, and the cohorts then say "your next SAT sitting"
  // with no date at all, which is wrong about nothing.
  let sittings: ExamSitting[] = [];
  const today = tashkentToday();
  try {
    // createServerSupabaseClient throws when the env vars are missing, so it
    // stays inside the try along with the queries - this function's contract
    // is that it never throws.
    const supabase = createServerSupabaseClient();
    // Issued together, not one after the other. This is the landing page and
    // the audience is on slow mobile connections; a second sequential round
    // trip to Supabase is latency a student pays for before the page paints.
    const [contentResult, calendarResult] = await Promise.all([
      // Bounded by SECTION_KEYS, so this can never approach Supabase's silent
      // ~1000-row cut-off on an unbounded select.
      supabase.from("site_content").select("section, data").in("section", SECTION_KEYS),
      // Only future sittings, and only confirmed ones: selling a cohort
      // against a date College Board has not confirmed is the same failure in
      // a slower form. Bounded by the calendar itself (7 rows today), so
      // nowhere near that same cap.
      supabase
        .from("sat_exam_dates")
        .select("exam_date, label")
        .eq("is_confirmed", true)
        .gte("exam_date", today)
        .order("exam_date", { ascending: true }),
    ]);
    // The two failures are handled separately on purpose. An unreadable
    // calendar only costs the cohorts their date; an unreadable content table
    // degrades the whole page to the seeded defaults, which is the behaviour
    // this module has always had.
    if (calendarResult.error) {
      console.error(
        "[site-content] exam calendar unavailable, cohorts drop the date:",
        calendarResult.error,
      );
    } else {
      sittings = (calendarResult.data ?? []).map((d) => ({ examDate: d.exam_date, label: d.label }));
    }
    if (contentResult.error) throw contentResult.error;
    rows = contentResult.data ?? [];
  } catch (error) {
    console.error("[site-content] falling back to seeded defaults:", error);
    return {
      ...DEFAULT_CONTENT,
      // Even the seeded defaults must not name a sitting they cannot serve.
      courses: applyCourseSittings(DEFAULT_CONTENT.courses, today, sittings),
    };
  }

  const bySection = new Map(rows.map((r) => [r.section, r.data]));
  const courses = bySection.has("courses")
    ? PARSERS.courses(bySection.get("courses"))
    : DEFAULT_CONTENT.courses;
  return {
    teachers: bySection.has("teachers")
      ? PARSERS.teachers(bySection.get("teachers"))
      : DEFAULT_CONTENT.teachers,
    results: bySection.has("results")
      ? PARSERS.results(bySection.get("results"))
      : DEFAULT_CONTENT.results,
    courses: applyCourseSittings(courses, today, sittings),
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
 * The highest SAT total the published teachers list actually proves, or null.
 *
 * Its own read rather than a prop, for the same reason getQuestionCount above
 * is: the Hero is the one section rendered before the page has resolved
 * anything else, and a claim about mentor scores must come from the same row
 * the Teachers section renders further down, not from a number typed into the
 * component. One tiny row, on a page that is already reading three.
 */
export async function getTopMentorScore(): Promise<number | null> {
  try {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from("site_content")
      .select("data")
      .eq("section", "teachers")
      .maybeSingle();
    if (error) throw error;
    const section = data ? parseTeachers(data.data) : DEFAULT_CONTENT.teachers;
    return topMentorScore(section.items);
  } catch (error) {
    console.error("[site-content] mentor scores unavailable:", error);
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

// formatUzs moved to site-content-format.ts: it is pure, and the admin editor is
// a client component, so importing it from this module dragged the service-role
// Supabase client into the browser bundle. Re-exported here so existing
// server-side importers keep working.
export { formatUzs } from "@/lib/site-content-format";

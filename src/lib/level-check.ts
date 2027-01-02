// THE ONE-MINUTE LEVEL CHECK on the landing page (the owner, Jan 2 2027).
//
// Five questions anyone can answer without signing up, then a rough first
// guess at where the student stands, drawn as a place on the mountain.
//
// THE QUESTIONS ARE OUR OWN, written for this page. No question from the bank
// may stand on a page that is open to everybody (docs/licensing/
// content-policy.md), and none of these came from it.
//
// THE GUESS IS A GUESS and the page says so. Five questions cannot place a
// student within 20 points; they can tell a student who is just starting from
// one who is nearly there. The band is wide on purpose, and the next step the
// page offers is a full mock test, which gives the real estimate.

export type LevelLevel = "easy" | "medium" | "hard";

export type LevelQuestion = {
  id: string;
  subject: "Math" | "Reading and Writing";
  level: LevelLevel;
  prompt: string;
  choices: string[];
  /** Index into choices. */
  answer: number;
  /** One line shown after the answer, in plain words. */
  why: string;
  /** The same line in Uzbek, for /uz. The question itself stays English, as
   * the SAT is (src/lib/i18n/GLOSSARY.md). */
  whyUz: string;
};

export const LEVEL_QUESTIONS: LevelQuestion[] = [
  {
    id: "lc-1",
    subject: "Math",
    level: "easy",
    prompt: "If 3x + 7 = 22, what is the value of x?",
    choices: ["3", "5", "7", "15"],
    answer: 1,
    why: "Take 7 from both sides: 3x = 15, so x = 5.",
    whyUz: "Ikkala tomondan 7 ni ayiring: 3x = 15, demak x = 5.",
  },
  {
    id: "lc-2",
    subject: "Reading and Writing",
    level: "easy",
    prompt:
      "Madina trained every morning for six months. ______ she finished the city race in her best time ever. Which choice completes the text?",
    choices: ["However,", "As a result,", "For example,", "Meanwhile,"],
    answer: 1,
    why: "The second sentence is what the training led to, so \u201cAs a result\u201d fits.",
    whyUz: "Ikkinchi gap mashqning natijasi, shuning uchun \u201cAs a result\u201d to'g'ri keladi.",
  },
  {
    id: "lc-3",
    subject: "Math",
    level: "medium",
    prompt:
      "A taxi charges 8,000 soum to start and 2,500 soum for each kilometre. A ride cost 28,000 soum. How many kilometres long was the ride?",
    choices: ["6", "8", "10", "11.2"],
    answer: 1,
    why: "28,000 \u2212 8,000 = 20,000 soum for the distance, and 20,000 \u00f7 2,500 = 8.",
    whyUz: "28 000 \u2212 8 000 = 20 000 so'm masofa uchun, 20 000 \u00f7 2 500 = 8.",
  },
  {
    id: "lc-4",
    subject: "Reading and Writing",
    level: "medium",
    prompt:
      "At first, other scientists doubted the biologist\u2019s findings. Later studies ______ her results, and today they are widely accepted. Which choice completes the text with the most logical word?",
    choices: ["undermined", "corroborated", "ignored", "postponed"],
    answer: 1,
    why: "The results became accepted, so later studies supported them: \u201ccorroborated\u201d.",
    whyUz: "Natijalar keyin tan olingan, demak keyingi tadqiqotlar ularni tasdiqlagan: \u201ccorroborated\u201d.",
  },
  {
    id: "lc-5",
    subject: "Math",
    level: "hard",
    prompt:
      "The function f is defined by f(x) = x\u00b2 \u2212 6x + k. The graph of y = f(x) touches the x-axis at exactly one point. What is the value of k?",
    choices: ["3", "6", "9", "36"],
    answer: 2,
    why: "One point means the discriminant is 0: 36 \u2212 4k = 0, so k = 9.",
    whyUz: "Bitta nuqta bo'lsa, diskriminant 0 ga teng: 36 \u2212 4k = 0, demak k = 9.",
  },
];

// What a right answer at each level is worth above the floor. The floor is
// where a student who gets none right most likely starts; the ceiling with
// all five right is a little under 1500, because five questions cannot tell
// 1500 from 1600.
const FLOOR = 700;
const WORTH: Record<LevelLevel, number> = { easy: 100, medium: 160, hard: 220 };
const HALF_BAND = 80;

export type LevelResult = {
  correct: number;
  total: number;
  /** The middle of the band. */
  score: number;
  low: number;
  high: number;
  /** 0 at the foot of the mountain (400), 1 on the summit (1600). */
  height: number;
  stage: "base" | "climb" | "ridge" | "summit";
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const to10 = (n: number) => Math.round(n / 10) * 10;

// `picks[i]` is the choice index picked for LEVEL_QUESTIONS[i], or null.
export function levelResult(picks: (number | null)[], questions: LevelQuestion[] = LEVEL_QUESTIONS): LevelResult {
  let score = FLOOR;
  let correct = 0;
  questions.forEach((q, i) => {
    if (picks[i] === q.answer) {
      correct += 1;
      score += WORTH[q.level];
    }
  });
  const mid = clamp(to10(score), 400, 1600);
  const low = clamp(mid - HALF_BAND, 400, 1600);
  const high = clamp(mid + HALF_BAND, 400, 1600);
  const height = clamp((mid - 400) / 1200, 0.04, 1);
  const stage = mid < 900 ? "base" : mid < 1150 ? "climb" : mid < 1350 ? "ridge" : "summit";
  return { correct, total: questions.length, score: mid, low, high, height, stage };
}

// One line on where that is, in the climb's own words.
export function levelLine(r: LevelResult, lang: "en" | "uz" = "en"): string {
  if (lang === "uz") {
    // Plain words, no mountain (GLOSSARY.md: the metaphor stays English).
    switch (r.stage) {
      case "base":
        return "Endi boshlayapsiz. Eng tez qo'shiladigan ballar aynan shu bosqichda.";
      case "climb":
        return "Yaxshi boshlanish. Har kuni mashq qilsangiz, ball tez o'sadi.";
      case "ridge":
        return "Natijangiz yaxshi. Endi qiyin savollar ustida ishlash qoldi.";
      default:
        return "Natijangiz juda yaxshi. Eng qiyin savollarni puxta qilish qoldi.";
    }
  }
  switch (r.stage) {
    case "base":
      return "You are at base camp. Every climb starts here, and the first steps come fastest.";
    case "climb":
      return "You are on the climb, past base camp. Steady daily practice moves you up from here.";
    case "ridge":
      return "You are on the final ridge. The summit is in sight; the hard questions are what is left.";
    default:
      return "You are near the summit. What is left is polish on the hardest questions.";
  }
}

// THE RESULT GOES WITH THE STUDENT INTO THE APP. The level check runs before
// sign-up, so there is no account to save it on. It is kept in one small
// first-party cookie instead - the score and the day, nothing else - and the
// personal plan (src/app/app/plan) starts from it until the first mock gives a
// better number. Read on the server, never sent anywhere.
export const LEVEL_COOKIE = "satop-level";
const LEVEL_COOKIE_DAYS = 120;

export function levelCookieValue(score: number, day: string): string {
  return `${score}.${day}`;
}

export function levelCookieString(score: number, day: string): string {
  return `${LEVEL_COOKIE}=${levelCookieValue(score, day)}; Max-Age=${LEVEL_COOKIE_DAYS * 86400}; Path=/; SameSite=Lax`;
}

export function readLevelCookie(value: string | undefined): { score: number; on: string } | null {
  const m = /^(\d{3,4})\.(\d{4}-\d{2}-\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const score = Number(m[1]);
  if (score < 400 || score > 1600) return null;
  return { score, on: m[2] };
}

// Single source of truth for every number, quote, and price shown on the
// public landing page. If a stat changes, this is the one place to look.

export const VERIFIED_STATS = {
  studentCount: 15,
  averageScore: 1399,
  medianScore: 1400,
  highestScore: 1500,
  lowestScore: 1240,
  averageImprovement: 111,
  medianImprovement: 110,
  minImprovement: 70,
  maxImprovement: 150,
  averageScoreBefore: 1288,
  nationalAverage: 1029,
  nationalAverageSource: "College Board, Class of 2025",
  percentAboveNational: 36,
} as const;

export const TELEGRAM_ADMIN_USERNAME = "SAT_Top_admin";
export const INSTAGRAM_URL = "https://instagram.com/sat.top.uz";

export function buildTelegramLink(message: string): string {
  return `https://t.me/${TELEGRAM_ADMIN_USERNAME}?text=${encodeURIComponent(message)}`;
}

export type Testimonial = {
  name: string;
  scoreBefore: number;
  scoreAfter: number;
  quoteUz: string;
};

// Pending: real names/initials + Uzbek quotes + before/after scores for the
// 15 documented students. Leave empty until the owner sends real quotes —
// never fill this with invented testimonials.
export const TESTIMONIALS: Testimonial[] = [];

export type Teacher = {
  name: string;
  photoUrl: string;
  satScore: number;
  studentsTaught: number;
  verifiedResult: string;
};

// Pending: real teacher photo, name, SAT score, students taught, result.
export const TEACHERS: Teacher[] = [];

export type Course = {
  name: string;
  description: string;
  priceUzs: number;
};

// Pending: real course names, descriptions, and prices in UZS.
export const COURSES: Course[] = [];

export function teacherBookingMessage(teacherName: string): string {
  return `Salom! ${teacherName} o'qituvchisi bilan darsga yozilmoqchiman.`;
}

export function courseEnrollMessage(courseName: string): string {
  return `Salom! "${courseName}" kursiga yozilmoqchiman.`;
}

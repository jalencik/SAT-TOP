// The single place that decides whether a student's answer is correct.
//
// Two callers need this and they are allowed to know very different things:
//   - practice-session.ts marks an answer and sends the correct answer to the
//     browser, because instant feedback is the point of practice.
//   - mock-session.ts scores a module on the server and must NEVER send the
//     correct answer to the browser, because that would be an answer key.
//
// If this logic lived in both, a student's score could disagree with itself
// depending on which screen they were on. It lives here instead.
//
// Plain module on purpose: no "use server", no secrets, no I/O.
// Tested in tests/answer-check.test.ts - change the rules there first.

export type QuestionType = "mcq" | "spr";

// Multiple choice compares a single letter, case-insensitively.
//
// Student-produced response (SPR) is typed free text and used to be compared
// as text too, after trim + lowercase. That is not how the SAT grades, and the
// bank's data made the gap concrete (all 407 SPR rows read on 2026-09-05):
//
//   * 83 rows list alternatives joined by " or " - ".5 or 1/2" - and the
//     leading zero is inconsistent between rows, so ".25" was wrong on a row
//     stored as "0.25 or 1/4" while ".5" was right on one stored as ".5 or 1/2".
//   * 2/8 for 1/4, 7.50 for 7.5, 0.1764 for .1764 - all wrong as text, all
//     accepted by the real exam.
//   * eleven rows are English words: "five sevenths", "7 over 6", "one third",
//     "3,540", "7, 8, or 13". No typed answer could ever match those. Those
//     eleven questions were unwinnable.
//
// So SPR grading is numeric now, following the directions printed on the exam:
// fractions need not be reduced; a non-terminating decimal must be truncated
// or rounded at the fourth digit; no symbols (but a student who types $12
// meant 12, so $ , % and spaces are ignored rather than punished).
//
// The stored answer is never edited to suit this (CLAUDE.md #8, applied to
// answers rather than rendering). Everything the grader understands, it
// understands from the text as it is. Anything it cannot read falls back to
// the old exact-text comparison, so an unforeseen format cannot mark a
// correct student wrong for a NEW reason.
export function isAnswerCorrect(
  questionType: QuestionType,
  given: string,
  correctAnswer: string
): boolean {
  if (questionType === "mcq") {
    return given.trim().toUpperCase() === correctAnswer.trim().toUpperCase();
  }

  const alternatives = splitAlternatives(correctAnswer);
  const student = parseStudentAnswer(given);

  for (const alt of alternatives) {
    const accepted = parseAcceptedAnswer(alt);
    if (accepted === null) {
      // Not a number in any form this file knows. Exact text is the only
      // honest comparison left - and it is exactly what the old code did.
      if (given.trim().toLowerCase() === alt.trim().toLowerCase()) return true;
      continue;
    }
    if (student && matches(student, accepted)) return true;
  }
  return false;
}

// For scripts/verify-bank.ts. The alternatives in a stored answer that the
// grader cannot read as a number - each one is a question where only the
// exact-text fallback stands between a student and a wrong mark. Empty means
// every form is understood. Run after every import; a new format in the bank
// should be found by the QA gate, not by a student.
export function unreadableAnswerForms(correctAnswer: string): string[] {
  return splitAlternatives(correctAnswer).filter((alt) => parseAcceptedAnswer(alt) === null);
}

// ---------------------------------------------------------------------------
// The student's side
// ---------------------------------------------------------------------------

type StudentNumber = {
  value: number;
  // How many digits the student typed after the decimal point, or 0 for an
  // integer or a fraction. This is what decides whether the truncate-or-round
  // rule applies, and at how many places.
  decimals: number;
};

// $ , % and whitespace are formatting, not meaning: "$12", "3,540" and "1 / 2"
// are 12, 3540 and 1/2. Stripping whitespace also means "3 1/2" reads as
// 31/2, which is precisely what the exam does with a mixed number - its
// directions tell students to type 7/2 or 3.5 instead.
function parseStudentAnswer(raw: string): StudentNumber | null {
  const s = raw.replace(/[\s$,%]/g, "");
  if (s === "") return null;

  const fraction = s.match(/^(-?(?:\d+\.?\d*|\.\d+))\/(-?(?:\d+\.?\d*|\.\d+))$/);
  if (fraction) {
    const n = Number(fraction[1]);
    const d = Number(fraction[2]);
    if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return null;
    return { value: n / d, decimals: 0 };
  }

  const decimal = s.match(/^-?(?:\d+\.?(\d*)|\.(\d+))$/);
  if (!decimal) return null;
  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return { value, decimals: (decimal[1] ?? decimal[2] ?? "").length };
}

// ---------------------------------------------------------------------------
// The bank's side
// ---------------------------------------------------------------------------

// "7, 8, or 13" and ".5 or 1/2" are lists. "3,540" is not: a comma with no
// space after it is a thousands separator and stays with its number. The
// Oxford comma before "or" is folded into the "or".
function splitAlternatives(correctAnswer: string): string[] {
  return correctAnswer
    .replace(/,\s+or\s+/gi, " or ")
    .replace(/,\s+/g, " or ")
    .split(/\s+or\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

// "half"/"halves", "third(s)", "quarter(s)"/"fourth(s)", ... "twentieth(s)".
const ORDINAL_WORDS: Record<string, number> = {
  half: 2, halves: 2, third: 3, quarter: 4, fourth: 4, fifth: 5, sixth: 6,
  seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
  thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16,
  seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20,
  hundredth: 100,
};

function wordOrDigits(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token);
  return NUMBER_WORDS[token] ?? null;
}

function ordinal(token: string): number | null {
  const singular = token.endsWith("s") && token !== "halves" ? token.slice(0, -1) : token;
  return ORDINAL_WORDS[singular] ?? ORDINAL_WORDS[token] ?? null;
}

// One alternative from the bank -> a number, or null if this file cannot read
// it. Handles digits, decimals, fractions, "N over M", "the fraction N over M",
// and "<number word> <ordinal>" such as "five sevenths".
function parseAcceptedAnswer(alt: string): number | null {
  const s = alt.trim().toLowerCase().replace(/^the\s+fraction\s+/, "");

  // Digits first - covers every row that was already working.
  const asStudent = parseStudentAnswer(s);
  if (asStudent) return asStudent.value;

  const over = s.match(/^(\S+)\s+over\s+(\S+)$/);
  if (over) {
    const n = wordOrDigits(over[1]);
    const d = wordOrDigits(over[2]);
    if (n === null || d === null || d === 0) return null;
    return n / d;
  }

  const words = s.match(/^([a-z]+)\s+([a-z]+)$/);
  if (words) {
    const n = wordOrDigits(words[1]);
    const d = ordinal(words[2]);
    if (n === null || d === null || d === 0) return null;
    return n / d;
  }

  return null;
}

// ---------------------------------------------------------------------------
// The comparison
// ---------------------------------------------------------------------------

// Floating point: 0.1765 * 10000 is 1765.0000000000002 in JavaScript. Every
// equality here goes through this instead of ===.
const EPSILON = 1e-9;
const same = (a: number, b: number) => Math.abs(a - b) < EPSILON;

// The exam's rule for a decimal that does not fit the answer box: truncate or
// round at the fourth digit. Four is the floor, not the only length - a
// student who types .17647 for 3/17 has done the harder thing, not the wrong
// one. Below four digits, only an exact value counts: .18 for 3/17 is wrong on
// the exam and wrong here, while .25 for 1/4 is exact and needs no padding.
function matches(student: StudentNumber, accepted: number): boolean {
  if (same(student.value, accepted)) return true;
  if (student.decimals < 4) return false;

  const scale = 10 ** student.decimals;
  const truncated = Math.trunc(accepted * scale) / scale;
  const rounded = Math.round(accepted * scale) / scale;
  return same(student.value, truncated) || same(student.value, rounded);
}

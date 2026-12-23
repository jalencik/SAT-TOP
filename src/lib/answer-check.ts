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

import { readExpression, sameExpression } from "@/lib/typed-math";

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
//
// SAT TOP's own math books ask for three more kinds of answer, all of them on
// questions with no choices:
//
//   114t + 20, 5776√3     a formula, compared by what it is worth
//   3, 3, 6 / I and II    several things at once, all of them, in any order
//   Equal                 a word
export function isAnswerCorrect(
  questionType: QuestionType,
  given: string,
  correctAnswer: string
): boolean {
  if (questionType === "mcq") {
    return given.trim().toUpperCase() === correctAnswer.trim().toUpperCase();
  }

  const all = splitList(correctAnswer);
  if (all) return isWholeList(given, all);

  const alternatives = splitAlternatives(correctAnswer);
  const student = parseStudentAnswer(given);

  for (const alt of alternatives) {
    const accepted = parseAcceptedAnswer(alt);
    if (accepted !== null) {
      if (student && matches(student, accepted)) return true;
      continue;
    }
    const formulas = readExpression(alt);
    if (formulas.length > 0) {
      if (isSameFormula(given, student, formulas)) return true;
      continue;
    }
    // Not a number or a formula in any form this file knows. The text itself
    // is the only honest comparison left.
    if (isSameText(given, alt)) return true;
  }
  return false;
}

// For scripts/verify-bank.ts. The alternatives in a stored answer that the
// grader cannot read as a number - each one is a question where only the
// exact-text fallback stands between a student and a wrong mark. Empty means
// every form is understood. Run after every import; a new format in the bank
// should be found by the QA gate, not by a student.
export function unreadableAnswerForms(correctAnswer: string): string[] {
  return splitAlternatives(correctAnswer).filter(
    (alt) => parseAcceptedAnswer(alt) === null && readExpression(alt).length === 0
  );
}

// A DECIMAL COMMA BECOMES A POINT WHILE THE STUDENT TYPES.
//
// Schools here write 3,5. The grader reads a comma as a thousands separator
// and drops it, so "3,5" was graded as 35: a right answer marked wrong, and
// "2,5" accepted for 25. The grading of stored answers stays as it is; the
// box itself turns every comma into a point as it is typed or pasted, so the
// student sees "3.5" before anything is saved, and the line below the box says
// why (DECIMAL_POINT_NOTE). One character for one, so the caret stays put.
//
// Not for a question that wants several numbers with a comma between them
// (answerIsList): there the comma is the answer's own punctuation.
export const DECIMAL_POINT_NOTE = "Use a point for decimals, like 3.5. Don't put a comma or a space in big numbers.";

export function withDecimalPoint(typed: string): string {
  return typed.replace(/,/g, ".");
}

export function answerIsList(correctAnswer: string): boolean {
  return splitList(correctAnswer) !== null;
}

/**
 * What to say under the answer box when a number is not what is asked for.
 * Null for a number, which is every question outside the books. It says how to
 * type and never what: it is on the screen before the student has answered.
 */
export function howToType(correctAnswer: string): string | null {
  if (splitList(correctAnswer)) return "If there is more than one, type them all with a comma between.";
  const forms = splitAlternatives(correctAnswer).filter((alt) => parseAcceptedAnswer(alt) === null);
  if (forms.length === 0) return null;
  return forms.some((alt) => readExpression(alt).length > 0)
    ? "Type a root as sqrt(3), π as pi and a fraction as (a+b)/c. A decimal needs at least four digits."
    : "Answer with a word.";
}

/**
 * The forms worth showing to a student: "5776√3" out of "5776√3 or 10004.33 or
 * 10004", "3.12" out of "3.12 or 78/25", and all three of "41 or 42 or 43". A
 * form that is an earlier one again, or an earlier one cut short, is only
 * listed so that it is marked right when somebody types it. "3.5 or 3" are two
 * answers, though: nobody cuts a number down to one digit.
 */
export function answersToShow(correctAnswer: string): string[] {
  if (splitList(correctAnswer)) return [correctAnswer];
  const forms = splitAlternatives(correctAnswer).map((text) => {
    const number = parseStudentAnswer(text);
    const value = number?.value ?? readExpression(text).find((e) => e.letters.length === 0)?.at({}) ?? null;
    return { text, value, decimals: number?.decimals ?? 0, digits: number?.digits ?? 0 };
  });
  type Form = (typeof forms)[number];
  const isAgain = (short: Form, whole: Form): boolean => {
    if (short.value === null || whole.value === null) return false;
    if (same(short.value, whole.value)) return true;
    return (short.decimals >= 2 || short.digits >= 4) && isCutTo(whole.value, short.value, short.decimals);
  };
  return forms
    .filter((form, i) => !forms.slice(0, i).some((earlier) => isAgain(form, earlier) || isAgain(earlier, form)))
    .map(({ text }) => text);
}

// ---------------------------------------------------------------------------
// The student's side
// ---------------------------------------------------------------------------

type StudentNumber = {
  value: number;
  // How many digits the student typed after the decimal point, or 0 for an
  // integer or a fraction: how many places the answer was cut or rounded to.
  decimals: number;
  // How many digits they typed in all, a zero in front of the point included.
  // This is what decides whether the truncate-or-round rule applies.
  digits: number;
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
    return { value: n / d, decimals: 0, digits: 0 };
  }

  const decimal = s.match(/^-?(?:\d+\.?(\d*)|\.(\d+))$/);
  if (!decimal) return null;
  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return {
    value,
    decimals: (decimal[1] ?? decimal[2] ?? "").length,
    digits: s.replace(/\D/g, "").length,
  };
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

// "3, 3, 6" and "I and II": every one of them is needed. "7, 8, or 13" is not
// such a list - the "or" says any one of them will do.
function splitList(correctAnswer: string): string[] | null {
  if (/\sor\s/i.test(correctAnswer)) return null;
  const items = correctAnswer.split(/,\s+(?:and\s+)?|\s+and\s+/i).map((s) => s.trim());
  return items.length > 1 && items.every(Boolean) ? items : null;
}

// In any order, each one used once. Students separate them with whatever is at
// hand: "3,3,6", "3 3 6", "I & II", "I and II only".
function isWholeList(given: string, items: string[]): boolean {
  const typed = given.replace(/\bonly\b/gi, " ").split(/\s*(?:[,;&]|\band\b|\s)\s*/i).filter(Boolean);
  if (typed.length !== items.length) return false;
  const left = [...items];
  return typed.every((text) => {
    const at = left.findIndex((item) => isAnswerCorrect("spr", text, item));
    if (at === -1) return false;
    left.splice(at, 1);
    return true;
  });
}

function isSameFormula(
  given: string,
  student: StudentNumber | null,
  formulas: ReturnType<typeof readExpression>
): boolean {
  return formulas.some((formula) => {
    // 5776√3 is a number, so 10004.33 is a right way to type it.
    if (student) return formula.letters.length === 0 && matches(student, formula.at({}));
    return readExpression(given).some((typed) => sameExpression(typed, formula));
  });
}

// "Equal", "equal." and "They are equal" are one answer; "not equal" is another.
// Statement II may be typed as 2.
const ROMAN = ["", "i", "ii", "iii", "iv", "v"];

function isSameText(given: string, accepted: string): boolean {
  const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
  if (given.trim().toLowerCase() === accepted.trim().toLowerCase()) return true;
  const wanted = words(accepted);
  const typed = words(given).map((word) => (ROMAN.includes(wanted[0]) ? (ROMAN[Number(word)] ?? word) : word));
  if (wanted.length === 0 || typed.length > wanted.length + 3 || typed.includes("not")) return false;
  return ` ${typed.join(" ")} `.includes(` ${wanted.join(" ")} `);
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
// round at the fourth digit. The fourth digit of the NUMBER, not the fourth
// after the point: the directions printed on the exam give .6666, .6667, 0.666
// and 0.667 as right for 2/3, and .66 and 0.67 as wrong, and 97.33 fills the
// box for 292/3. Four is the floor, not the only length - a student who types
// .17647 for 3/17 has done the harder thing, not the wrong one. Below four
// digits, only an exact value counts: .18 for 3/17 is wrong on the exam and
// wrong here, while .25 for 1/4 is exact and needs no padding.
function matches(student: StudentNumber, accepted: number): boolean {
  if (same(student.value, accepted)) return true;
  return student.digits >= 4 && isCutTo(accepted, student.value, student.decimals);
}

// Whether `short` is `whole` truncated or rounded to that many decimals.
function isCutTo(whole: number, short: number, decimals: number): boolean {
  const scale = 10 ** decimals;
  return same(whole, short) || same(Math.trunc(whole * scale) / scale, short) || same(Math.round(whole * scale) / scale, short);
}

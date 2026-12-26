import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync as readFileRaw } from "node:fs";
import path from "node:path";

// SOURCE-TEXT TESTS MUST NOT DEPEND ON LINE ENDINGS.
//
// This repo is checked out with core.autocrlf=true, so on Windows - which is
// what the owner develops on - git rewrites a file to CRLF the moment it
// touches it. Right now 182 of the 237 files under src/ are CRLF and 55 are
// not, purely according to which ones git has had reason to rewrite.
//
// Most assertions in this file are regexes that do not care. Slicing does. The
// handlePick test below cuts the function body at the first newline-brace-
// newline sequence, and in a CRLF file that sequence carries a carriage return
// the search string does not have. The search fails, the slice runs to the end
// of the file, and the assertion then finds an isCorrect written somewhere
// else entirely - so the suite reports that picking an answer "reveals the
// answer before Check", naming a security bug that does not exist, on a file
// nobody had edited.
//
// Normalising once, at the single point every read in this file goes through,
// costs nothing and makes it behave the same on a fresh Windows clone as it
// does anywhere else.
const readFileSync = (file: string, encoding: "utf8"): string =>
  readFileRaw(file, encoding).split("\r\n").join("\n");
import {
  answerIsList,
  answersToShow,
  DECIMAL_POINT_NOTE,
  howToType,
  isAnswerCorrect,
  unreadableAnswerForms,
  withDecimalPoint,
} from "@/lib/answer-check";

const ROOT = path.resolve(__dirname, "..");

// isAnswerCorrect is the ONE function that decides whether a student is right,
// for practice, mock exams and past papers alike. These tests pin the rules
// of the real Digital SAT's student-produced response (SPR) box - the rules
// printed in the exam's own directions - because the bank stores every answer
// as text and a text comparison is not how the SAT grades:
//
//   * fractions need not be reduced        2/8 is 1/4
//   * a leading zero is optional            .5 is 0.5
//   * trailing zeros are fine               7.50 is 7.5
//   * a non-terminating decimal must be truncated OR rounded at the fourth
//     digit                                 3/17 accepts .1764 and .1765, not .18
//   * no symbols                            but a student typing $12 meant 12
//
// The bank sample that motivated this (all 407 SPR rows read on 2026-09-05):
// 83 rows list several forms joined by " or "; the leading zero is
// inconsistent between rows (".5 or 1/2" beside "0.25 or 1/4"); and eleven
// rows are English words - "five sevenths", "7 over 6", "3,540",
// "7, 8, or 13" - which no typed answer could ever match.

describe("multiple choice", () => {
  test("compares the letter case-insensitively", () => {
    assert.equal(isAnswerCorrect("mcq", "b", "B"), true);
  });
  test("ignores surrounding whitespace", () => {
    assert.equal(isAnswerCorrect("mcq", " C ", "C"), true);
  });
  test("a different letter is wrong", () => {
    assert.equal(isAnswerCorrect("mcq", "A", "B"), false);
  });
});

describe("SPR: forms the bank already lists", () => {
  test("the fraction alternative", () => {
    assert.equal(isAnswerCorrect("spr", "1/2", ".5 or 1/2"), true);
  });
  test("the decimal alternative exactly as stored", () => {
    assert.equal(isAnswerCorrect("spr", "0.25", "0.25 or 1/4"), true);
  });
  test("a plain integer", () => {
    assert.equal(isAnswerCorrect("spr", "403", "403"), true);
  });
  test("a negative alternative", () => {
    assert.equal(isAnswerCorrect("spr", "-30", "30 or -30"), true);
  });
  test("a wrong integer is wrong", () => {
    assert.equal(isAnswerCorrect("spr", "404", "403"), false);
  });
});

describe("SPR: equivalent forms the SAT accepts", () => {
  test("leading zero omitted when the bank has it", () => {
    assert.equal(isAnswerCorrect("spr", ".25", "0.25 or 1/4"), true);
  });
  test("leading zero present when the bank omits it", () => {
    assert.equal(isAnswerCorrect("spr", "0.5", ".5 or 1/2"), true);
  });
  test("an unreduced fraction", () => {
    assert.equal(isAnswerCorrect("spr", "2/8", "0.25 or 1/4"), true);
  });
  test("a trailing zero", () => {
    assert.equal(isAnswerCorrect("spr", "7.50", "7.5 or 15/2"), true);
  });
  test("an integer written with a decimal point", () => {
    assert.equal(isAnswerCorrect("spr", "5.0", "5"), true);
  });
  test("a negative decimal without a leading zero", () => {
    assert.equal(isAnswerCorrect("spr", "-.5", "-0.5"), true);
  });
  test("spaces around the fraction bar", () => {
    assert.equal(isAnswerCorrect("spr", "1 / 2", ".5 or 1/2"), true);
  });
  test("a leading zero on a four-digit truncation the bank stores without one", () => {
    assert.equal(isAnswerCorrect("spr", "0.1764", ".1764 or .1765 or 3/17"), true);
  });
  test("a dollar sign the student typed by habit", () => {
    assert.equal(isAnswerCorrect("spr", "$12", "12"), true);
  });
  test("a thousands comma the student typed", () => {
    assert.equal(isAnswerCorrect("spr", "3,540", "3540"), true);
  });
});

describe("SPR: truncating or rounding at the fourth digit", () => {
  test("truncated at four digits", () => {
    assert.equal(isAnswerCorrect("spr", ".1764", "3/17"), true);
  });
  test("rounded at four digits", () => {
    assert.equal(isAnswerCorrect("spr", ".1765", "3/17"), true);
  });
  test("five digits of truncation is still right", () => {
    assert.equal(isAnswerCorrect("spr", ".17647", "3/17"), true);
  });
  test("three digits is not enough", () => {
    assert.equal(isAnswerCorrect("spr", ".176", "3/17"), false);
  });
  test("two digits is not enough", () => {
    assert.equal(isAnswerCorrect("spr", ".18", "3/17"), false);
  });
  test("two thirds rounded", () => {
    assert.equal(isAnswerCorrect("spr", "0.6667", "2/3"), true);
  });
  test("two thirds truncated", () => {
    assert.equal(isAnswerCorrect("spr", ".6666", "2/3"), true);
  });
  test("two thirds to three places is wrong", () => {
    assert.equal(isAnswerCorrect("spr", ".666", "2/3"), false);
  });
  test("a terminating decimal needs no padding", () => {
    // 1/4 is exactly .25; the four-digit rule is for answers that do not fit.
    assert.equal(isAnswerCorrect("spr", ".25", "1/4"), true);
  });
  test("a negative repeating decimal truncates toward zero", () => {
    assert.equal(isAnswerCorrect("spr", "-.6666", "-2/3"), true);
  });
});

// The table printed on the exam itself, "Examples: Answer / Acceptable ways to
// enter answer / Unacceptable", row by row. The digits are counted as they are
// typed: 0.666 has four and is right, .666 has three and is not.
describe("SPR: the examples in the exam's own directions", () => {
  const rows: [answer: string, right: string[], wrong: string[]][] = [
    ["7/2", ["3.5", "3.50", "7/2"], ["31/2", "3 1/2"]],
    ["2/3", ["2/3", ".6666", ".6667", "0.666", "0.667"], ["0.66", ".66", "0.67", ".67", ".666", ".667"]],
    ["-1/3", ["-1/3", "-.3333", "-0.333"], ["-.33", "-0.33", ".3333"]],
  ];
  for (const [answer, right, wrong] of rows) {
    test(`${answer}: every acceptable way`, () => {
      for (const typed of right) assert.equal(isAnswerCorrect("spr", typed, answer), true, typed);
    });
    test(`${answer}: every unacceptable way`, () => {
      for (const typed of wrong) assert.equal(isAnswerCorrect("spr", typed, answer), false, typed);
    });
  }

  test("a big number has its four digits in front of the point too", () => {
    assert.equal(isAnswerCorrect("spr", "97.33", "292/3"), true);
    assert.equal(isAnswerCorrect("spr", "97.3", "292/3"), false);
  });
});

// SAT TOP's own math books. Every answer here is one that is printed in them.
describe("SPR: a formula is compared by what it is worth", () => {
  const right = (answer: string, ...typed: string[]) => {
    for (const text of typed) assert.equal(isAnswerCorrect("spr", text, answer), true, `${text} for ${answer}`);
  };
  const wrong = (answer: string, ...typed: string[]) => {
    for (const text of typed) assert.equal(isAnswerCorrect("spr", text, answer), false, `${text} for ${answer}`);
  };

  test("in any order, with or without the sign for times", () => {
    right("$114t + 20$", "114t+20", "20 + 114t", "114*t + 20", "2(57t + 10)", "T(114) + 20", "114T + 20");
    wrong("$114t + 20$", "114t - 20", "114 + 20t", "134t", "114x + 20", "114", "t", "");
  });

  test("multiplied out or not, with the letter in front or without", () => {
    right("$c = 100(b - 1)$", "100(b-1)", "100b - 100", "c = 100b-100", "C=100(B−1)");
    right("$f(x) = 205x + 205$", "205x+205", "205(x + 1)", "f(x)=205x+205", "y = 205x+205");
    wrong("$c = 100(b - 1)$", "100b - 1", "100(b+1)");
  });

  test("a fraction, however it is bracketed", () => {
    right("$\\frac{220p}{3} + 240$", "220p/3 + 240", "(220p)/3+240", "240 + 220/3 p", "(220p + 720)/3");
    right("$91 + \\frac{p^2}{16}$", "91 + p^2/16", "91+p²/16", "(p^2 + 1456)/16", "(p/4)^2 + 91");
    right("$q = \\frac{prs}{pr + ps + rs}$", "prs/(pr+ps+rs)", "q=(p*r*s)/(rs + pr + ps)", "1/(1/p + 1/r + 1/s)");
    wrong("$q = \\frac{prs}{pr + ps + rs}$", "(pr+ps+rs)/prs", "prs/pr+ps+rs", "p + r + s");
  });

  test("a root with letters under it", () => {
    const answer = "$x = \\frac{\\sqrt{6y - 7z}}{yz\\sqrt{42}}$";
    right(answer, "sqrt(6y-7z)/(yz sqrt(42))", "√(6y−7z)/(yz√42)", "sqrt((6y-7z)/42)/(yz)", "x = sqrt(6y - 7z)/(y*z*sqrt42)");
    wrong(answer, "sqrt(7z-6y)/(yz sqrt(42))", "(6y-7z)/(42yz)", "sqrt(6y-7z)/(yz)");
  });

  test("a number with a root or pi is right as itself and as a decimal", () => {
    right("5776√3 or 10004.33 or 10004", "5776√3", "5776sqrt(3)", "5776 sqrt 3", "5776*3^(1/2)", "10004.33", "10,004.33", "10004.3", "10004");
    right("12π or 37.70 or 37.69", "12π", "12pi", "12 pi", "pi*12", "37.70", "37.7", "37.69", "37.699");
    right("√3 or 1.73 or 1.732", "√3", "sqrt3", "1.732", "1.73");
    right("297+27√73 or 527.69 or 527.6 or 527.7", "297 + 27√73", "27(11 + sqrt(73))", "527.7");
    wrong("5776√3 or 10004.33 or 10004", "5776", "5776√2", "10005", "5776x");
    wrong("12π or 37.70 or 37.69", "12", "38", "12p");
  });
});

describe("SPR: several things at once", () => {
  test("all of them are needed, in any order", () => {
    for (const typed of ["3, 3, 6", "3,3,6", "6 3 3", "3; 6; 3", "3 and 3 and 6"]) {
      assert.equal(isAnswerCorrect("spr", typed, "3, 3, 6"), true, typed);
    }
    for (const typed of ["3", "6", "3, 6", "3, 6, 6", "3, 3, 6, 6", "336", ""]) {
      assert.equal(isAnswerCorrect("spr", typed, "3, 3, 6"), false, typed);
    }
  });

  test("statements by their number", () => {
    for (const typed of ["I and II", "i, ii", "II & I", "I and II only", "1 and 2", "1,2"]) {
      assert.equal(isAnswerCorrect("spr", typed, "I and II"), true, typed);
    }
    for (const typed of ["I", "II", "I and III", "I, II and III", "III"]) {
      assert.equal(isAnswerCorrect("spr", typed, "I and II"), false, typed);
    }
  });

  test("an answer with \"or\" in it is still any one of them", () => {
    assert.equal(isAnswerCorrect("spr", "8", "7, 8, or 13"), true);
    assert.equal(isAnswerCorrect("spr", "7, 8, 13", "7, 8, or 13"), false);
  });
});

describe("SPR: a word", () => {
  test("small letters, a full stop and a short sentence are all fine", () => {
    for (const typed of ["Equal", "equal", " equal. ", "They are equal", "both equal"]) {
      assert.equal(isAnswerCorrect("spr", typed, "Equal"), true, typed);
    }
    for (const typed of ["not equal", "A", "unequal", "", "0"]) {
      assert.equal(isAnswerCorrect("spr", typed, "Equal"), false, typed);
    }
  });
});

describe("the line under the answer box", () => {
  test("a question that wants a number has none", () => {
    for (const answer of ["7", ".5 or 1/2", "3,540", "five sevenths", "7, 8, or 13", "7 over 6"]) {
      assert.equal(howToType(answer), null, answer);
    }
  });

  test("it says how to type and never gives the answer away", () => {
    for (const answer of ["$114t + 20$", "5776√3 or 10004.33 or 10004", "3, 3, 6", "I and II", "Equal"]) {
      const says = howToType(answer);
      assert.ok(says, answer);
      assert.doesNotMatch(says, /114|20|5776|10004|\b6\b|\bII\b|equal/i);
    }
  });

  test("every form in the books can be read, so the bank's check stays quiet", () => {
    for (const answer of ["$114t + 20$", "5776√3 or 10004.33 or 10004", "$f(x) = 205x + 205$"]) {
      assert.deepEqual(unreadableAnswerForms(answer), []);
    }
  });
});

describe("the forms of an answer a student is shown", () => {
  test("one that is only there to be marked right is not shown", () => {
    const shown: [string, string[]][] = [
      ["5776√3 or 10004.33 or 10004", ["5776√3"]],
      ["3.12 or 78/25", ["3.12"]],
      ["2/3 or 0.6666 or 0.6667 or 0.667", ["2/3"]],
      ["41 or 42 or 43", ["41", "42", "43"]],
      ["-1/3 or -.3333", ["-1/3"]],
      ["$114t + 20$", ["$114t + 20$"]],
      ["Equal", ["Equal"]],
      ["3, 3, 6", ["3, 3, 6"]],
    ];
    for (const [answer, forms] of shown) assert.deepEqual(answersToShow(answer), forms, answer);
  });

  test("two answers that are close to each other are both shown", () => {
    assert.deepEqual(answersToShow("4 or 4.5"), ["4", "4.5"]);
    assert.deepEqual(answersToShow("3.5 or 3"), ["3.5", "3"]);
  });
});

describe("SPR: answers the bank stores as English words", () => {
  test("number word over ordinal", () => {
    assert.equal(isAnswerCorrect("spr", "5/7", "five sevenths"), true);
  });
  test("halves", () => {
    assert.equal(isAnswerCorrect("spr", "3/2", "three halves"), true);
    assert.equal(isAnswerCorrect("spr", "1.5", "three halves"), true);
  });
  test("one half", () => {
    assert.equal(isAnswerCorrect("spr", "1/2", "one half"), true);
    assert.equal(isAnswerCorrect("spr", ".5", "one half"), true);
  });
  test("one third needs four digits as a decimal", () => {
    assert.equal(isAnswerCorrect("spr", "1/3", "one third"), true);
    assert.equal(isAnswerCorrect("spr", ".3333", "one third"), true);
    assert.equal(isAnswerCorrect("spr", ".33", "one third"), false);
  });
  test("one sixth", () => {
    assert.equal(isAnswerCorrect("spr", "0.1666", "one sixth"), true);
    assert.equal(isAnswerCorrect("spr", "0.1667", "one sixth"), true);
  });
  test("one fifth", () => {
    assert.equal(isAnswerCorrect("spr", "0.2", "one fifth"), true);
  });
  test("five halves", () => {
    assert.equal(isAnswerCorrect("spr", "2.5", "five halves"), true);
  });
  test("digits over digits", () => {
    assert.equal(isAnswerCorrect("spr", "7/6", "7 over 6"), true);
  });
  test("'the fraction N over M' with several alternatives", () => {
    const key = "the fraction 10 over 3 or the fraction 15 over 4 or the fraction 25 over 6";
    assert.equal(isAnswerCorrect("spr", "10/3", key), true);
    assert.equal(isAnswerCorrect("spr", "15/4", key), true);
    assert.equal(isAnswerCorrect("spr", "3.75", key), true);
    assert.equal(isAnswerCorrect("spr", "25/6", key), true);
    assert.equal(isAnswerCorrect("spr", "4", key), false);
  });
  test("a comma list of alternatives", () => {
    assert.equal(isAnswerCorrect("spr", "7", "7, 8, or 13"), true);
    assert.equal(isAnswerCorrect("spr", "8", "7, 8, or 13"), true);
    assert.equal(isAnswerCorrect("spr", "13", "7, 8, or 13"), true);
    assert.equal(isAnswerCorrect("spr", "9", "7, 8, or 13"), false);
  });
  test("a thousands comma in the stored answer", () => {
    assert.equal(isAnswerCorrect("spr", "3540", "3,540"), true);
  });
});

describe("SPR: things that are not answers", () => {
  test("empty", () => {
    assert.equal(isAnswerCorrect("spr", "", "5"), false);
    assert.equal(isAnswerCorrect("spr", "   ", "5"), false);
  });
  test("letters", () => {
    assert.equal(isAnswerCorrect("spr", "abc", "5"), false);
  });
  test("division by zero", () => {
    assert.equal(isAnswerCorrect("spr", "1/0", "5"), false);
  });
  test("a bare fraction bar", () => {
    assert.equal(isAnswerCorrect("spr", "/", "5"), false);
    assert.equal(isAnswerCorrect("spr", "5/", "5"), false);
  });
  test("a mixed number typed with a space reads as one fraction, as on the SAT", () => {
    // The exam directions say to enter 3½ as 7/2 or 3.5; "3 1/2" is read as 31/2.
    assert.equal(isAnswerCorrect("spr", "3 1/2", "7/2"), false);
    assert.equal(isAnswerCorrect("spr", "3 1/2", "31/2"), true);
  });
  test("an unparseable stored answer falls back to exact text so nothing regresses", () => {
    assert.equal(isAnswerCorrect("spr", "see diagram", "see diagram"), true);
    assert.equal(isAnswerCorrect("spr", "5", "see diagram"), false);
  });
});

// THE END-OF-SECTION SCORE HAS TO COUNT WHAT THE STUDENT ACTUALLY GOT RIGHT.
//
// Two fields had drifted apart. `isCorrect` means "checked, judged, and now
// revealed" - handlePick deliberately stopped writing it, because writing it
// turned the right option green and disclosed the answer before Check was
// pressed, which is what the owner objected to: "why you are making first
// question as inherent correct and showing me its explanation man, it should
// be concealed."
//
// But the summary's raw score was still counting `isCorrect`, while its
// "have you finished" test counted picks. So a student who answered all
// eleven questions correctly and never pressed Check got a card reading
// 0 / 11 with every tile drawn red - and after a reload, when the server's
// own verdicts came back through initialAttempts, the very same screen read
// 11 / 11. Same work, two opposite scores.
//
// The verdict was already in the browser: handlePick awaits the submit and
// threw the result away. It is kept now in a field the reveal logic does not
// read, so the score can be right without the answer being disclosed.
describe("the past-paper section score matches the work", () => {
  const src = readFileSync(
    path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"),
    "utf8",
  );

  test("the score counts the server's verdict, not the reveal flag", () => {
    assert.match(
      src,
      /const rawScore = questions\.filter\(\(q\) => states\[q\.id\]\?\.serverCorrect === true\)/,
      "the raw score still counts isCorrect, which is only set when Check is pressed",
    );
  });

  test("picking an answer records the verdict without revealing it", () => {
    const pick = src.slice(src.indexOf("async function handlePick"));
    const body = pick.slice(0, pick.indexOf("\n  }\n"));
    assert.match(body, /serverCorrect/, "handlePick still discards the verdict it awaited");
    // The whole point of the concealment fix: this must not come back.
    assert.doesNotMatch(
      body,
      /isCorrect: (true|isCorrect)/,
      "writing isCorrect on the pick reveals the answer before Check",
    );
  });

  test("a resumed section seeds the verdict from the server", () => {
    assert.match(
      src,
      /serverCorrect: a\?\.isCorrect \?\? null/,
      "without this a resumed section scores zero until every question is re-checked",
    );
  });

  test("the summary tiles agree with the score they sit under", () => {
    assert.match(
      src,
      /const correct = states\[q\.id\]\?\.serverCorrect === true;/,
      "the per-question tiles still read the reveal flag, so they contradict the total",
    );
  });
});

// A PICK IS NOT A CHECK, AND ONLY A CHECK MAY REVEAL THE ANSWER.
//
// Past Papers saves an answer the instant it is given (CLAUDE.md
// non-negotiable #5), so tapping an option writes selected_choice AND
// is_correct. Pressing Check is a separate, deliberate act - the student
// asking to be told - and it is the only thing that may disclose the correct
// option and the official rationale.
//
// The server could not tell them apart, so resume read is_correct = true and
// restored the question as "solved, revealed, locked". A student who worked a
// passage the way the printed paper intends - mark every question, check them
// at the end - came back to find the answers already given away for every
// question they happened to get right. Migration 20260907120000 adds
// checked_at; these pin the whole chain.
describe("resuming a past paper never gives the answer away", () => {
  const runner = readFileSync(
    path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"),
    "utf8",
  );
  const lib = readFileSync(path.join(ROOT, "src/lib/past-papers.ts"), "utf8");
  const writer = readFileSync(path.join(ROOT, "src/lib/past-papers-answer.ts"), "utf8");

  test("resume only reveals when the student actually asked", () => {
    assert.match(
      runner,
      /const solvedBefore = a\?\.isCorrect === true && a\.revealed === true && !shownBefore;/,
      "resume still reveals on the stored verdict alone, which a mere pick writes",
    );
  });

  test("an answered-but-unchecked question comes back with its answer and no reveal", () => {
    // Losing their work would be the opposite mistake.
    assert.match(runner, /const pendingPick =/, "an unchecked pick is discarded on resume");
  });

  test("the reveal flag is written only by the paths that reveal", () => {
    // Check (both branches) and "Show answer", through sendCheck, which also
    // sends either of them again when it did not arrive. Never the bare pick,
    // and never the grid-in blur flush, which records an answer without opening
    // the explanation.
    const reveals = runner.match(/submitSequenced\([^)]*,\s*true\)/g) ?? [];
    assert.equal(reveals.length, 1, "a reveal is written in one place, sendCheck");
    const senders = runner.match(/void sendCheck\([^)]*\)/g) ?? [];
    assert.deepEqual(senders.sort(), [
      "void sendCheck(id, shown)",
      "void sendCheck(id, st.selectedChoice)",
      "void sendCheck(id, unsent.choice)",
    ]);
    assert.match(runner, /saveAnswer\(id, draft, true\)/, "the grid-in Check must record a reveal");
    // The pick must not.
    const pick = runner.slice(runner.indexOf("async function handlePick"));
    assert.doesNotMatch(
      pick.slice(0, pick.indexOf("\n  }")),
      /,\s*true\)/,
      "a pick must never record a reveal",
    );
  });

  test("the de-duplicating save treats a reveal as a different write", () => {
    // A blur flush writes the same value WITHOUT revealing. If Check reused
    // that promise it would get the right verdict and never record that the
    // student asked, so the question would resume unrevealed.
    assert.match(runner, /const key = `\$\{value\}::\$\{revealed\}`/);
  });

  test("the column is read back and carried to the client", () => {
    assert.match(lib, /select\("question_id, selected_choice, is_correct, answered_at, checked_at"\)/);
    // Whether it belongs to the answer that stands: tests/past-paper-resume.
    assert.match(lib, /revealed: wasChecked\(row\.answered_at, row\.checked_at\)/);
    // Only ever set, never cleared - the streak counts that day too.
    assert.match(writer, /\.\.\.\(revealed \? \{ checked_at/);
  });
});

describe("the section score card is not an early answer key", () => {
  const runner = readFileSync(
    path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"),
    "utf8",
  ).replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

  test("the score and its tick/cross tiles wait for every question to be checked", () => {
    // answeredCount counts a PICK on purpose - it is the progress number. But
    // the card draws a green tick or red cross per question, which tells a
    // student who marked a whole passage without checking it exactly which
    // answers are wrong while every question is still open.
    assert.match(runner, /const allChecked = questions\.every\(\(q\) => states\[q\.id\]\?\.checked\)/);
    // The score is in two places: with the ticks and crosses under the last
    // question, and as one line on the strip.
    assert.match(
      runner,
      /afterQuestions=\{\s*isLastGroup \? \(\s*<>\s*\{allAnswered && allChecked && \(\s*<section\s+id="paper-result"/,
      "the score card must require allChecked",
    );
    assert.match(
      runner,
      /isLastGroup && allAnswered && allChecked && \(\s*<p[^>]*>\s*<span[^>]*>\s*\{t\("\{correct\} of \{total\} correct", \{ correct: rawScore\b/,
      "the line on the strip must require allChecked",
    );
    assert.equal((runner.match(/\{rawScore\}|correct: rawScore\b/g) ?? []).length, 2, "the score is drawn in a third place");
    assert.match(
      runner,
      /isLastGroup && allAnswered && !allChecked &&/,
      "there must still be something on screen when everything is answered but unchecked",
    );
  });
});

describe("resuming a past paper lands on the question, not the top", () => {
  const runner = readFileSync(
    path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"),
    "utf8",
  );

  test("the resume point is scrolled into view on mount", () => {
    // Choosing the group is most of resume, and all of it for a Reading
    // passage - 10-11 questions on one screen. Math is ONE group of up to 58,
    // so a student who stopped at question 30 came back to question 1 and had
    // to scroll past all their finished work to find their place.
    assert.match(runner, /paper-question-\$\{resumePosition\}/);
    assert.match(runner, /scrollIntoView\(\{ block: "start" \}\)/);
  });

  test("it fires once, not on every group change", () => {
    // Re-running it would yank the page while the student is reading.
    const fn = runner.slice(runner.indexOf("const resumePosition"));
    const effect = fn.slice(0, fn.indexOf("}, []);") + 7);
    assert.match(effect, /\}, \[\]\);$/, "the effect must be mount-only");
    assert.match(effect, /initialIndex === 0\) return;/, "no scroll when already at the top");
  });
});

// A PAPER IS A SITTING, NOT A CATALOGUE OF PASSAGES.
//
// Reading and Math are separate chains - a Reading passage's neighbour is the
// next passage, never the Math test. But a student who finishes the last
// passage of January 2017 should not be sent out to a subject-filtered list
// and made to switch a tab to reach that same sitting's Math.
//
// Measured on the live bank: of six papers, January 2017 USA and October 2017
// USA carry both subjects (5 rw + 1 math each); August 2017, June 2017, May
// 2017 carry only Reading and October 2018 only Math. So this renders on two
// papers and is null on four.
describe("a paper's other subject is reachable from its last section", () => {
  const lib = readFileSync(path.join(ROOT, "src/lib/past-papers.ts"), "utf8");
  const runner = readFileSync(
    path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"),
    "utf8",
  );

  test("the neighbour query finds the other subject in the same paper", () => {
    const fn = lib.slice(lib.indexOf("export async function getSectionNeighbours"));
    // Asked of SUBJECT, not of section. Once Writing and Language was
    // imported, 'rw' stopped naming one test: .neq("section", ...) from a
    // Reading passage would have skipped straight past that sitting's Writing
    // test to Math, because Writing shares Reading's section value.
    assert.match(fn, /\.neq\("subject", section\.subject\)/, "it must look at the OTHER subject");
    assert.match(fn, /\.eq\("past_paper_id", section\.pastPaperId\)/, "and only within this paper");
    assert.match(fn, /otherSubject/);
    // Ordered, so "first" means the earliest printed page rather than whatever
    // Postgres returned first.
    const other = fn.slice(fn.indexOf('.neq("subject"'));
    assert.match(other.slice(0, 260), /\.order\("source_page_start", \{ ascending: true \}\)/);
  });

  test("the within-subject chain is unchanged", () => {
    // The Reading chain must still be Reading-only, or a passage's "next"
    // could become the Math test. Filtered on subject rather than section,
    // because section no longer identifies one test: a Reading passage
    // filtered by section would chain into Writing and Language, and a
    // student on the last Reading passage would be handed page one of a
    // different, shorter exam labelled "Passage 6 of 9".
    const fn = lib.slice(lib.indexOf("export async function getSectionNeighbours"));
    assert.match(fn, /\.eq\("subject", section\.subject\)/);
    assert.doesNotMatch(
      fn,
      /\.eq\("section", section\.section\)/,
      "filtering the chain by section would put Reading and Writing in one run"
    );
  });

  test("Writing and Language is timed as itself, not as Reading", () => {
    // The two tests are not the same shape and are not close: Reading is 65
    // minutes for 52 questions, Writing 35 for 44. Sharing Reading's clock
    // does not merely mislabel a Writing passage, it inflates it by half -
    // an 11-question passage would claim 14 minutes instead of 9 - and a
    // student pacing against that number practises at the wrong speed on the
    // one screen whose job is to feel like the real paper.
    assert.match(lib, /writing: \{ minutes: 35, questions: 44 \}/);
    assert.match(lib, /reading: \{ minutes: 65, questions: 52 \}/);
    assert.match(
      lib,
      /function sectionDurationMinutes\(subject: PastPaperSubject/,
      "the clock must be chosen by subject; 'rw' cannot pick between two tests"
    );
  });

  test("passages are counted within their own test", () => {
    // "Passage 3 of 5" means the third of Reading's five. Counted per paper
    // instead of per subject, a sitting holding both tests numbers them 1..9
    // in one run, so Writing's first passage announces itself as "Passage 6
    // of 9" of a test nobody ever sat.
    const fn = lib.slice(lib.indexOf("export async function listPastPaperSections"));
    assert.match(fn, /unitKey/, "the unit counter must be keyed by subject as well as paper");
    assert.match(fn, /\$\{s\.pastPaperId\}:\$\{s\.subject\}/);
  });

  test("the catalogue never filters by SECTION, because 'rw' is two tests", () => {
    // This used to assert .eq("subject", subject) - that the catalogue filtered
    // server-side. It no longer does, and that reversal is the point: the owner
    // came back with "it is still lagging... specifically in between switching
    // between math reading and writing", so the whole catalogue (42 sections,
    // 16 KB) is now sent once and the subject is chosen in the browser. There
    // is no server-side subject filter left to pin, and
    // tests/past-papers-list.test.ts pins its absence.
    //
    // What this test was really protecting survives untouched: filtering by the
    // SECTION column would put Reading and Writing behind one tab, because 'rw'
    // is the section value for both. That must never come back, wherever the
    // filtering happens.
    const fn = lib.slice(lib.indexOf("export async function listPastPaperSections"));
    assert.doesNotMatch(
      fn.slice(0, fn.indexOf("Promise.all")),
      /\.eq\("section",/,
      "filtering by section would put Reading and Writing behind one tab"
    );
    const list = readFileSync(
      path.join(ROOT, "src/components/practice/PastPapersList.tsx"),
      "utf8"
    );
    assert.match(
      list,
      /s\.subject === subject/,
      "the browser must choose the tab by subject, not by section"
    );
  });

  test("it renders only when there is no next passage", () => {
    // Otherwise it would compete with the passage chain.
    assert.match(runner, /\) : nextSection \? \(/);
    assert.match(runner, /otherSubject && \(/);
    const next = runner.indexOf("nextSection ? (");
    assert.ok(next > -1 && runner.indexOf("otherSubject && (", next) > next, "the other subject must be the fallback");
  });

  test("a single-section subject still shows the nav, without a 1-of-1 counter", () => {
    // A Math section is one unit. Gated on sectionTotal > 1 alone, a student
    // landing there had no route back to the Reading passages at all; and
    // "Passage 1 of 1" is both wrong wording and no information.
    //
    // The nav is the bar at the foot of the paper. It stands straight after the
    // page, with no condition in front of it that could hide the link.
    const drawn = runner.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    assert.match(drawn, /<\/div>\s*<nav aria-label=\{t\("Sections in this paper"\)\}/, "the bar is gone, or behind a condition");
    // The counter is in the title, and only when there is something to count.
    const title = drawn.slice(drawn.indexOf("<h1"), drawn.indexOf("</h1>"));
    assert.match(title, /\{sectionTotal > 1 && `, \$\{unitLine\}`\}/);
    assert.match(drawn, /t\("section \{position\} of \{total\}", unitVars\)/);
    assert.match(drawn, /t\("passage \{position\} of \{total\}", unitVars\)/);
    assert.equal(drawn.split("${unitLine}").length - 1, 1, "the counter is drawn a second time, ungated");
  });
});

// THE RESUME DISCLOSURE WAS ONLY HALF CLOSED.
//
// Yesterday's fix gated `checked` on checked_at, which was right. But the
// initialiser still wrote `isCorrect: a?.isCorrect ?? null` from the server -
// and isCorrect is the REVEAL flag, not a private record:
//
//   PastPaperRunner    solved: states[q.id]?.isCorrect === true
//   PaperSectionView   locked={q.solved || q.gaveUp}
//   PaperSectionView   revealAnswer={q.solved || q.gaveUp ? q.correctAnswer : null}
//
// So a student who marked a whole passage without checking it - the workflow
// the printed paper uses, and the exact one that fix was written for - came
// back to find every question they happened to get right already revealed AND
// locked, with no way to press Check on it. The disclosure went out through a
// different door than the one that was shut.
//
// serverCorrect exists precisely so the score can be right without the answer
// being shown, so it keeps the verdict and isCorrect stays null until asked.
describe("resume does not reveal through isCorrect either", () => {
  const runner = readFileSync(
    path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"),
    "utf8",
  );

  test("isCorrect is set from the reveal decision, never straight from the server", () => {
    assert.doesNotMatch(
      runner,
      /isCorrect: a\?\.isCorrect \?\? null,/,
      "this hands the reveal flag the server's verdict, which discloses on resume",
    );
    assert.match(
      runner,
      /isCorrect: solvedBefore \? true : missedBefore \? false : null,/,
      "isCorrect must follow solvedBefore/missedBefore, not the raw column",
    );
  });

  test("serverCorrect still carries the true verdict for the score", () => {
    assert.match(runner, /serverCorrect: a\?\.isCorrect \?\? null,/);
    assert.match(runner, /states\[q\.id\]\?\.serverCorrect === true\)\.length/);
  });

  test("the reveal chain is still the one being guarded", () => {
    // If solved ever stops deriving from isCorrect, the guard above moves.
    assert.match(runner, /solved: states\[q\.id\]\?\.isCorrect === true/);
    const view = readFileSync(path.join(ROOT, "src/components/practice/PaperSectionView.tsx"), "utf8");
    assert.match(view, /locked=\{q\.solved \|\| q\.gaveUp\}/);
    assert.match(view, /revealAnswer=\{q\.solved \|\| q\.gaveUp \? q\.correctAnswer : null\}/);
  });
});

// P2 + D4 + E10: a decimal typed with a comma was graded as a whole number.
// The box now turns the comma into a point as it is typed; grading of stored
// answers is unchanged.
describe("a decimal comma becomes a point while it is typed", () => {
  test("every comma becomes a point, one character for one", () => {
    assert.equal(withDecimalPoint("3,5"), "3.5");
    assert.equal(withDecimalPoint(",5"), ".5");
    assert.equal(withDecimalPoint("-0,25"), "-0.25");
    assert.equal(withDecimalPoint("12"), "12");
    assert.equal(withDecimalPoint("3,5").length, "3,5".length, "the caret would move");
  });

  test("what the student then sees is graded as the decimal they meant", () => {
    assert.equal(isAnswerCorrect("spr", withDecimalPoint("3,5"), "3.5"), true);
    assert.equal(isAnswerCorrect("spr", withDecimalPoint("3,5"), "7/2"), true);
    assert.equal(isAnswerCorrect("spr", withDecimalPoint("2,5"), "25"), false);
  });

  test("a question that wants several numbers keeps its commas", () => {
    assert.equal(answerIsList("3, 3, 6"), true);
    assert.equal(answerIsList("7, 8, or 13"), false);
    assert.equal(answerIsList("3.5"), false);
  });

  test("the grading of stored answers did not change", () => {
    assert.equal(isAnswerCorrect("spr", "3,540", "3540"), true);
  });

  test("every answer box uses the same rule and says why", () => {
    const body = readFileSync(path.join(__dirname, "..", "src/components/practice/QuestionBody.tsx"), "utf8");
    const paper = readFileSync(path.join(__dirname, "..", "src/components/practice/PaperSectionView.tsx"), "utf8");
    for (const src of [body, paper]) {
      assert.match(src, /withDecimalPoint\(value\)/);
      assert.match(src, /setSelectionRange\(start, end\)/);
      assert.match(src, /DECIMAL_POINT_NOTE/);
    }
    assert.match(body, /!sprTakesList && value\.includes\(","\)/);
    assert.match(DECIMAL_POINT_NOTE, /point/);
  });
});

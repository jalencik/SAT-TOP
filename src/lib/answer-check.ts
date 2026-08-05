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

export type QuestionType = "mcq" | "spr";

// Multiple choice compares a single letter, case-insensitively.
//
// Student-produced response (SPR) is typed free text, and the bank stores every
// accepted form of an answer joined by " or " - e.g. "0.5 or 1/2". A student
// only has to match one of them.
export function isAnswerCorrect(
  questionType: QuestionType,
  given: string,
  correctAnswer: string
): boolean {
  if (questionType === "mcq") {
    return given.trim().toUpperCase() === correctAnswer.trim().toUpperCase();
  }
  const accepted = correctAnswer.split(" or ").map((s) => s.trim().toLowerCase());
  return accepted.includes(given.trim().toLowerCase());
}

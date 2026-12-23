// What a save that did not arrive does to one question of a past paper.
//
// Plain functions, no "use server" and no React: the runner asks them, and the
// tests can run them.

export type FailedPaperSave = "ignore" | "choose-again" | "send-again";

// A tap saves the pick, and Check sends the same pick once more, marked as
// checked. Both can be on their way at the same time on a slow connection, so
// a failure has to know what the student has done since:
//
//   a newer tap       that tap has a save of its own, and only that one counts.
//   the tap, checked  Check's save carries the same answer and goes out right
//                     behind it. It decides.
//   the tap alone     nothing holds the answer: it leaves the screen, and the
//                     student chooses again.
//   Check             the verdict stays on screen (opening the question again
//                     would let the student guess), and one tap sends it again.
export function failedPaperSave(save: {
  kind: "pick" | "check";
  // Which tap on this question the save belongs to; 0 is an answer from an
  // earlier visit.
  tap: number;
  latestTap: number;
  // The tap Check was pressed on, if it was.
  checkedTap: number | undefined;
}): FailedPaperSave {
  if (save.tap !== save.latestTap) return "ignore";
  if (save.kind === "check") return "send-again";
  return save.checkedTap === save.tap ? "ignore" : "choose-again";
}

// WAS THIS ANSWER CHECKED, OR AN EARLIER ONE?
//
// past_paper_attempts keeps one row per question: the answer that stands, when
// it was given (answered_at), and when the student last asked to be told
// (checked_at). Another pick replaces the answer and moves answered_at, and
// leaves checked_at where the last Check put it. So the asking belongs to the
// answer only when it did not come before it. Without this, a student who
// missed, picked another option and left came back to that pick already judged.
//
// checked_at itself is not cleared by a pick: the streak reads it too.
export function wasChecked(answeredAt: string | null, checkedAt: string | null): boolean {
  if (checkedAt === null) return false;
  if (answeredAt === null) return true;
  return Date.parse(checkedAt) >= Date.parse(answeredAt);
}

// "SHOW THE ANSWER" IS ASKING TO BE TOLD, LATER THAN THE LAST ANSWER.
//
// Check saves an answer and the asking as one moment. Showing the answer gives
// no new answer, so only checked_at moves: a row asked about well after it was
// answered is one the student gave up on. That says it without a column of its
// own. A second is far more than Check's two times were ever apart (they were
// read one after the other until December 2026), and the save adds it, so even
// a quick press is told apart.
export const SHOWN_AFTER_MS = 1000;

export function wasShown(answeredAt: string | null, checkedAt: string | null): boolean {
  if (answeredAt === null || checkedAt === null) return false;
  return Date.parse(checkedAt) - Date.parse(answeredAt) >= SHOWN_AFTER_MS;
}

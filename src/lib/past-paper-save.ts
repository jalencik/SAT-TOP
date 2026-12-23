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

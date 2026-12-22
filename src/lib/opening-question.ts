import "server-only";
import { getQuestionBundle, type QuestionBundle } from "@/lib/practice-session";

// THE FIRST QUESTION OF A SITTING, READ WITH THE PAGE.
//
// All three practice pages (the question bank, Saved and Mistakes, and the
// books) already know on the server which question opens the sitting. Reading it
// there puts the question in the HTML, instead of "Loading…" and one more round
// trip after the whole route's JavaScript has arrived - on a cheap phone the
// longest wait in the practice flow.

// HOW LONG A PAGE WAITS FOR IT BEFORE IT STOPS WAITING.
//
// The read is part of the page's render, so a read that hung - a stalled
// database connection - held the whole page, top bar and all, until the
// platform's own timeout and then the error page. 4s is many times a normal
// read from the server and far inside the 15s QuestionScreen allows its own
// request (QUESTION_LOAD_TIMEOUT_MS), so past it the page renders with no
// seed and the screen asks for the question itself, with its own timeout and
// its own Try again card.
const OPENING_QUESTION_WAIT_MS = 4_000;

// NEVER THROWS. A failed read here must not put "This page did not load" over
// the whole run: with no seed the screen asks for the question itself, with
// its own Try again and Skip. A question on the student's live mock comes back
// as { locked: true } rather than as an error, and is left to the screen the
// same way - it has a card that says so. This is the same server action the
// screen calls, so it sends this student nothing the client read would not -
// the same user-scoped reads, the same guard.
//
// EVERY FAILURE IS LOGGED. The student sees nothing go wrong - the screen
// simply fetches the question itself - so the Netlify function log is the one
// place a broken server read (a schema change, a permission error) shows up at
// all. A lock is not a failure and is not logged, so an error line means a
// read failed or hung. The question id only; nothing about the student.
export async function readOpeningQuestion(questionId: string): Promise<QuestionBundle | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.error(
        `[practice] opening question ${questionId} took over ${OPENING_QUESTION_WAIT_MS}ms on the server; the page renders without it and the screen asks for it`
      );
      resolve(null);
    }, OPENING_QUESTION_WAIT_MS);
  });
  const read = getQuestionBundle(questionId).catch((error: unknown) => {
    console.error(
      `[practice] opening question ${questionId} was not read on the server; the screen asks for it:`,
      error
    );
    return null;
  });
  try {
    const reply = await Promise.race([read, gaveUp]);
    return reply && "locked" in reply ? null : reply;
  } finally {
    // Cleared once the race is decided, so a read that answered in time never
    // also logs that it ran out of time.
    if (timer) clearTimeout(timer);
  }
}

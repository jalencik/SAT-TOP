// WHEN MAY A QUEUED EXAM WRITE BE DROPPED?
//
// Only when the entry under its key is still the very write that was sent.
//
// src/lib/exam-autosave.ts keeps one pending write per question. If the student
// changes an answer while the previous request is in flight, enqueue() puts a
// NEW object under the same key. Dropping by key alone would throw that newer
// answer away unsent and leave the server holding the older one - and a module
// is scored on what the server holds.
//
// The saved branch of the flush loop always checked this. The REFUSED branch
// did not, on the stated ground that "a newer choice for a closed module would
// be refused too" - true while every refusal depended only on the module
// (module_closed, not_in_module). It stopped being true on 2026-09-30, when the
// server began refusing a malformed answer by its VALUE: a grid-in "1a" is
// refused, but the "12" typed a moment later is perfectly good. An independent
// reviewer found the refused "1a" deleting the queued "12". Both branches now
// go through this one rule, so they cannot drift apart again.
//
// A plain module so the rule can be run in a test: exam-autosave.ts is a client
// hook that imports server actions and cannot be loaded under node.
export function settleQueuedWrite<K, W>(queue: Map<K, W>, key: K, sent: W): boolean {
  if (queue.get(key) !== sent) return false;
  queue.delete(key);
  return true;
}

// A MODULE IS NEVER HANDED IN WHILE ONE OF ITS ANSWERS IS ONLY ON THE PHONE.
//
// Submit used to await flush() and then close the module, but flush() returns
// normally when a request fails, with the failed write and everything behind
// it still queued. On a connection that drops one request and lets the next
// through, the module was scored without answers given in time, and those
// answers were then refused as late and deleted from the phone for good.
//
// So the answers that are still waiting decide. With time left, a module is
// handed in only once none are waiting; the student keeps the module and can
// press Submit again. When the time is over, it is handed in as it stands: the
// server would refuse anything later anyway, and holding on helps nobody.
//
// Only answers count. A waiting "mark for review" changes no score, and a
// module must not be held open for one.
export function countUnsentAnswers(writes: Iterable<{ kind: string }>): number {
  let count = 0;
  for (const write of writes) if (write.kind === "answer") count++;
  return count;
}

export function mayHandIn({ unsentAnswers, timeUp }: { unsentAnswers: number; timeUp: boolean }): boolean {
  return timeUp || unsentAnswers === 0;
}

// Pressing Submit or Leave sends the waiting answers first, for a few seconds,
// before anything is decided. One flush stops at the first failed request, so
// one try is not enough on the connections this is for: try again after a
// short pause until they are all sent or the time for it is up. Returns how
// many answers are still waiting at the end. The pause and the clock are
// passed in so the rule can be run in a test.
export async function sendWaitingAnswers(
  flush: () => Promise<number>,
  {
    budgetMs,
    pauseMs,
    now = () => Date.now(),
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  }: {
    budgetMs: number;
    pauseMs: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  }
): Promise<number> {
  const deadline = now() + budgetMs;
  let unsent = await flush();
  while (unsent > 0 && now() + pauseMs < deadline) {
    await sleep(pauseMs);
    unsent = await flush();
  }
  return unsent;
}

// What the student is told when answers are still waiting. One sentence, used
// by the check page and by both leave dialogs, so the two can never disagree
// about what is safe and where.
export function unsentAnswersLine(unsent: number): string {
  return unsent === 1
    ? "1 answer has not reached us yet. It is safe on this phone."
    : `${unsent} answers have not reached us yet. They are safe on this phone.`;
}

// WHAT THE SCREEN SHOWS IS WHAT THE SERVER HOLDS, WITH THIS PHONE'S WAITING
// ANSWERS LAID OVER IT.
//
// A reload used to draw the exam from the server's answers alone, while the
// answers still waiting in this phone's queue were only sent, never shown. The
// student saw them as blank, was put on the first "unanswered" one and did
// them again on a running clock. A waiting write is always newer than what the
// server sent (it is removed from the queue once the server has it), so it
// wins.
export type QueuedWrite =
  // pickedAt: this device's clock when the answer was given. Only its
  // difference from this device's clock at sending is ever used.
  | { kind: "answer"; questionId: string; choice: string; pickedAt?: number }
  | { kind: "mark"; questionId: string; marked: boolean };

export type ShownAnswer = { choice: string | null; marked: boolean };

export function overlayQueuedAnswers(
  answers: ReadonlyMap<string, ShownAnswer>,
  writes: Iterable<QueuedWrite>
): Map<string, ShownAnswer> {
  const shown = new Map(answers);
  for (const write of writes) {
    const was = shown.get(write.questionId) ?? { choice: null, marked: false };
    shown.set(
      write.questionId,
      write.kind === "answer" ? { ...was, choice: write.choice } : { ...was, marked: write.marked }
    );
  }
  return shown;
}

// Where a module opens: its first question with no answer, or question 1 when
// every one is answered (the student is almost certainly heading for review).
export function firstUnansweredIndex(
  questionIds: readonly string[],
  answers: ReadonlyMap<string, { choice: string | null }>
): number {
  const at = questionIds.findIndex((id) => !answers.get(id)?.choice);
  return at === -1 ? 0 : at;
}

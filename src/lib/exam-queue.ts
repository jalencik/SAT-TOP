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

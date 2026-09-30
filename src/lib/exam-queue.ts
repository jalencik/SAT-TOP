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

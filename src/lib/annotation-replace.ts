// SAVING A HIGHLIGHT IS TWO WRITES, AND THE SECOND ONE CAN EAT THE FIRST.
//
// When a new selection overlaps existing marks, the browser widens it to the
// union of all of them and sends their ids as `replaceIds`. The server then
// upserts the merged mark and deletes the ones it absorbed.
//
// That was safe while the write was always a fresh INSERT with a fresh id.
// Migration 20260906220000 added a unique index on
// (user_id, question_id, target, start_offset, end_offset) and the save
// started passing `onConflict` on those columns, so an upsert whose span
// exactly equals a row it absorbed is now an UPDATE of that row - and
// RETURNING hands back that row's own id, which is still in `replaceIds`.
// The delete that follows then removes the row that was just written.
//
// The span matches exactly whenever the new selection lies inside (or equals)
// one existing mark, because widening to the union of {itself, that mark} is
// that mark. Selecting a word inside a highlighted sentence to recolour it is
// exactly that, and it is a thing students do constantly.
//
// It is invisible when it happens: the runner repaints from local state, so
// the mark stays on screen, with its note, until the next reload.
//
// One line, in one place, used by all three annotation surfaces - the question
// bank, past papers, and the mock exam - because the shape was identical in
// all three and a fix in one of them is not a fix.
export function idsToDelete(replaceIds: readonly string[], writtenId: string): string[] {
  return replaceIds.filter((id) => id !== writtenId);
}

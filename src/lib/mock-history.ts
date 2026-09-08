// WHICH FINISHED ATTEMPT A MOCK CARD LINKS TO.
//
// listMocks surfaces exactly ONE session per mock and lets an in_progress
// attempt win it, so the card's button can always offer "Resume". That is the
// right rule for the button and the wrong rule for the result: the card's
// "View results" link keyed off the same surfaced session, so pressing "Take
// again" - which inserts a fresh in_progress session - removed the only route
// in the entire application to the score of a 2h14m exam the student had
// already sat. Nothing was deleted; the row simply became unreachable.
//
// So the button and the link are chosen separately, and this chooses the link.
//
// A plain module rather than a function inside mock-session.ts: that file is
// "use server", which may only export async functions, and a rule this fiddly
// deserves to be exercised directly rather than through the database.
export type MockSessionRef = {
  id: string;
  status: "in_progress" | "submitted" | "expired";
  // WHEN THIS ATTEMPT ACTUALLY FINISHED - max(mock_session_modules.submitted_at).
  //
  // NOT mock_sessions.started_at, which this used to order by. Measured on the
  // live database on 2026-09-08: of 22 finished attempts, ZERO had started_at
  // set - nothing writes it when a session closes. So every finished attempt
  // tied at "no timestamp", the answer fell through to the id tie-break, and
  // because uuids carry no time "View last result" pointed at whichever attempt
  // happened to have the largest uuid. Seven students on the live database
  // already have two or three finished attempts at the same mock, so this was
  // wrong for real people, not in theory.
  finishedAt: string | null;
};

// Sessions are the student's own - every caller reads them filtered by
// user_id (CLAUDE.md non-negotiable #3) - so there is no ownership decision
// left to make here, only an ordering one.
export function pickLastFinished(sessions: readonly MockSessionRef[]): MockSessionRef | null {
  let best: MockSessionRef | null = null;
  let bestKey = -Infinity;

  for (const session of sessions) {
    if (session.status === "in_progress") continue;

    // An attempt closed by the expiry sweep before any module was submitted has
    // no finish time. It is finished and it is linkable, but it must never
    // outrank a real sitting, so it sorts as the oldest thing here rather
    // than as NaN - which would compare false against everything and make the
    // result depend on array order.
    const key = session.finishedAt ? Date.parse(session.finishedAt) : -Infinity;
    const usable = Number.isNaN(key) ? -Infinity : key;

    if (best === null || usable > bestKey) {
      best = session;
      bestKey = usable;
      continue;
    }
    // Same instant, two rows. Ids are uuids and carry no time, so this is not
    // a claim about which came first - only a tie-break that always resolves
    // the same way, so a card cannot show one result on this load and the
    // other on the next. It must stay a genuine LAST resort: when this was
    // reachable for every finished attempt (see finishedAt above) it silently
    // became the whole ordering.
    if (usable === bestKey && session.id > best.id) best = session;
  }

  return best;
}

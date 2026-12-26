// A RUN LEFT OPEN IS NOT A RUN BEING WORKED ON (Dec 26, the owner's screenshot:
// the clock of a Question Bank set read "45h"). The clock was the wall time
// since the run began, so a set opened on Wednesday and picked up on Friday
// resumed two days in. Now, if the student has been away from the run for
// longer than IDLE_GAP_MS, the clock stops at their last move (last_seen_at,
// written on every move between questions) and carries on from there.
const IDLE_GAP_MS = 10 * 60 * 1000;

export function elapsedSecondsSince(
  startedAt: string,
  pausedMs: number,
  lastSeenAt?: string | null,
  now = Date.now()
): number {
  const seen = lastSeenAt ? new Date(lastSeenAt).getTime() : NaN;
  const end = Number.isFinite(seen) && now - seen > IDLE_GAP_MS ? seen : now;
  const raw = end - new Date(startedAt).getTime() - pausedMs;
  return Math.max(0, Math.floor(raw / 1000));
}

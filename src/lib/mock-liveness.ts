// Is a student actually sitting this mock exam right now?
//
// Pure, and in its own file for the same reason strike-policy.ts is: the
// answer decides whether practice mode hands over an answer key, it has four
// distinct states that are easy to get wrong, and a rule that important should
// be testable with real inputs rather than by reading the code that uses it.
//
// THE BUG THIS EXISTS TO PREVENT. `mock_sessions.status = 'in_progress'` is
// not a statement about a student sitting an exam. It is set the instant a
// mock is OPENED - the session row is inserted with the first module queued,
// before any clock starts - and it is only ever cleared by finishing. So
// tapping a mock to see what it is and pressing "Leave for now" leaves a row
// that says in_progress for ever.
//
// Measured on the live database on 2026-09-06, all 8 in_progress sessions:
//
//     2  had never started a single module   (opened, looked at, left)
//     6  last touched 15.5h to 703.9h ago    (abandoned mid-exam)
//     0  had a module whose clock was running
//
// Each was locking its owner out of that mock's 147 bank questions in
// practice, permanently: 441 of 3,287 questions, the oldest lock 29 days old.
// The student saw a load-failure screen blaming their connection, with only a
// "Try again" that failed identically for ever.

export type ModuleTiming = {
  started_at?: string | null;
  submitted_at?: string | null;
  expires_at?: string | null;
};

// Generous against a 2h14m exam on purpose. A student who finishes Module 1
// late at night and comes back in the morning is still sitting the same exam
// and must not be handed its answer key in between. Past this the attempt is
// abandoned by any honest reading, reconcile() times it out the moment they do
// come back, and their practice has to work again.
export const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;

function at(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/**
 * True only while the exam is genuinely underway.
 *
 * `modules` is every mock_session_modules row for ONE session.
 *
 *   never begun      -> false. No module has a started_at, so the student has
 *                       not seen a single question of this mock. Blocking
 *                       practice here buys nothing: someone who wanted to read
 *                       ahead would simply not open the mock first.
 *   clock running    -> true.  A module is started, unsubmitted, unexpired.
 *   between modules  -> true, while recent. No clock ticks after a module is
 *                       submitted and before the next is started, but the
 *                       student is mid-exam and may resume.
 *   abandoned        -> false. Begun, but untouched for ABANDONED_AFTER_MS.
 */
export function isExamLive(modules: readonly ModuleTiming[], now: number): boolean {
  const begun = modules.some((m) => at(m.started_at) !== null);
  if (!begun) return false;

  const ticking = modules.some(
    (m) => at(m.started_at) !== null && at(m.submitted_at) === null && (at(m.expires_at) ?? 0) > now
  );
  if (ticking) return true;

  const lastTouched = modules.reduce(
    (latest, m) => Math.max(latest, at(m.started_at) ?? 0, at(m.submitted_at) ?? 0),
    0
  );
  return now - lastTouched < ABANDONED_AFTER_MS;
}

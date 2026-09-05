// The mock exam's focus rule, as a pure state machine.
//
// WHAT THE RULE IS. A student who leaves a running module gets a warning;
// the third departure ends the module. That much is the owner's original
// spec and is unchanged.
//
// WHAT CHANGED, AND WHY. Every event used to count the instant it fired.
// On a laptop that is a student alt-tabbing to look something up. On the
// phones this audience actually sits the exam on, the very same events -
// blur, visibilitychange - fire for things that are not cheating and not
// even a choice: an incoming call, the screen locking on its timeout, the
// notification shade being pulled down, a delivery SMS. Three of those and
// the module ended at zero with nothing recoverable. For 13-18 year olds on
// phones that is a real, common way to lose an exam you were not cheating on.
//
// The owner's decision (2026-09-06): keep the three-strike rule, but only
// count a departure the student actually sustained. Come back within a few
// seconds and nothing happened.
//
// WHY IT IS A SEPARATE MODULE. The old rule lived inside a useCallback in
// ExamScreen, tangled with refs, timers, fullscreen requests and React
// state, and so could not be tested at all - which is a bad property for the
// code that decides whether a student's exam ends. Everything here takes
// `now` as an argument and holds no timer, so tests/strike-policy.test.ts can
// drive the whole rule with plain numbers. The screen keeps the timers and
// the DOM listeners; this keeps the decision.

/**
 * How long a student may be away before it counts against them.
 *
 * Five seconds. Long enough to cover the interruptions above - a call
 * declined, a shade pulled down and pushed back, a lock screen dismissed -
 * and far too short to read a question, look up an answer, and return. The
 * test pins it to a 3-8s band so a future change has to be a deliberate one.
 */
export const INTERRUPTION_GRACE_MS = 5000;

/** How many sustained departures end the module. */
export const STRIKE_LIMIT = 3;

export type StrikeOutcome = {
  /** True only when this call actually charged a strike. */
  strike: boolean;
  /** Strikes charged so far, including this one. */
  count: number;
  /** True when this strike reached STRIKE_LIMIT and the module must end. */
  terminate: boolean;
};

export type StrikeTracker = {
  /**
   * The student left. Safe to call for every event a single departure
   * produces - a blur, a visibilitychange and a fullscreenchange all fire
   * milliseconds apart for one app switch, and only the first starts the
   * clock. Calling it again while already away does NOT restart the grace
   * window, which is what stops a burst of events from hiding a real
   * departure behind a rolling reset.
   */
  depart(nowMs: number): void;
  /**
   * The student came back. Charges a strike only if they were away for at
   * least INTERRUPTION_GRACE_MS and that departure has not already been
   * charged by commitIfOverdue.
   */
  return(nowMs: number): StrikeOutcome;
  /**
   * Charge the current departure if the grace window has already elapsed and
   * the student is still away.
   *
   * This exists because a return event is not guaranteed. Escaping fullscreen
   * leaves the tab visible and focused, so no focus/visibility pair is coming.
   * A phone left on another app fires nothing until it is switched back. The
   * exam screen arms a timer on departure and calls this; it also calls it on
   * return, because a backgrounded tab's timers are throttled or frozen
   * outright on Android and the timer cannot be trusted to have fired.
   * Idempotent per departure.
   */
  commitIfOverdue(nowMs: number): StrikeOutcome;
  /** Whether the student is currently away. */
  readonly isAway: boolean;
  /** Strikes charged so far. */
  readonly count: number;
};

const NOT_AWAY = -1;

export function createStrikeTracker(): StrikeTracker {
  // When the current departure began, or NOT_AWAY.
  let departedAt = NOT_AWAY;
  // Whether the current departure has already been charged. Set by
  // commitIfOverdue so the return that eventually follows does not charge the
  // same absence a second time.
  let charged = false;
  let count = 0;

  function idle(): StrikeOutcome {
    return { strike: false, count, terminate: false };
  }

  function charge(): StrikeOutcome {
    count += 1;
    charged = true;
    return { strike: true, count, terminate: count >= STRIKE_LIMIT };
  }

  return {
    depart(nowMs: number) {
      if (departedAt !== NOT_AWAY) return;
      departedAt = nowMs;
      charged = false;
    },

    return(nowMs: number) {
      if (departedAt === NOT_AWAY) return idle();
      const away = nowMs - departedAt;
      const alreadyCharged = charged;
      departedAt = NOT_AWAY;
      charged = false;
      if (alreadyCharged) return idle();
      if (away < INTERRUPTION_GRACE_MS) return idle();
      return charge();
    },

    commitIfOverdue(nowMs: number) {
      if (departedAt === NOT_AWAY || charged) return idle();
      if (nowMs - departedAt < INTERRUPTION_GRACE_MS) return idle();
      return charge();
    },

    get isAway() {
      return departedAt !== NOT_AWAY;
    },
    get count() {
      return count;
    },
  };
}

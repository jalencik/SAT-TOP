// WHY THE OWNER KEPT SEEING FRAMEWORK GIBBERISH.
//
// The admin modules are full of carefully worded refusals:
//
//     throw new Error("That question belongs to a different section.");
//     throw new Error("Can't delete this question - students have already answered it.");
//     throw new Error(`${ROLE_LABELS[role]} can only edit ${label} past-paper questions.`);
//
// and every admin component catches them with `e instanceof Error ? e.message`.
// In development that works and reads beautifully. In production none of those
// sentences ever arrive: Next.js strips the message from an error thrown out
// of a server action before it reaches the browser, precisely so an app cannot
// leak internals by accident. What the owner gets instead is the masked
// placeholder or a minified React error - and he cannot read code, so a screen
// that says that is a screen that says "broken", with no idea what he did
// wrong or what to do next.
//
// Next's own guidance is the fix: "model expected errors as return values
// rather than using try/catch blocks or throwing errors". A returned value
// always survives the round trip. A thrown one is not meant to.
//
// So this file draws the line between the two kinds of failure:
//
//   AdminRefusal  - the app working correctly and declining. The message was
//                   written FOR the owner and is safe to show him.
//   anything else - a bug, an outage, a constraint nobody anticipated. The
//                   details go to the server log where they are useful; the
//                   owner gets a sentence, never a Postgres constraint name.
//
// This module is deliberately NOT "use server". Such a module may only export
// async functions, and it would publish this class as an HTTP endpoint besides.
// Same reasoning as src/lib/exam-containment.ts.

// `note` is for an action that did something besides what was asked: one
// sentence for the owner about it. Most actions have none.
export type AdminResult = { ok: true; note?: string } | { ok: false; message: string };

/**
 * A refusal whose message is written for a human and is safe to show them.
 *
 * Throwing is still the right shape INSIDE these modules - the guards are deep
 * in helper functions and an early return would have to be threaded back up
 * through every caller. What changes is that the throw stops at the action
 * boundary, where runAdminAction turns it into a value.
 */
export class AdminRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminRefusal";
  }
}

const UNEXPECTED =
  "Something went wrong on our side and nothing was changed. Try again, and if it keeps happening send a bug report.";

/**
 * Runs an admin action's body and turns its outcome into a value the browser
 * can actually read.
 *
 * Deliberately says "nothing was changed" only in the unexpected branch, and
 * that is a promise this can keep: every action wrapped in this either
 * completes its writes or refuses before making any.
 */
export async function runAdminAction(body: () => Promise<string | void>): Promise<AdminResult> {
  try {
    const note = await body();
    return typeof note === "string" ? { ok: true, note } : { ok: true };
  } catch (error) {
    if (error instanceof AdminRefusal) {
      return { ok: false, message: error.message };
    }
    // Not swallowed - written where the server logs and the owner's own
    // /app/admin/errors screen can find it. Only the WORDING is replaced,
    // because a raw Postgres message names tables and constraints and is worse
    // than useless to the person reading it.
    console.error("[admin] action failed unexpectedly:", error);
    return { ok: false, message: UNEXPECTED };
  }
}

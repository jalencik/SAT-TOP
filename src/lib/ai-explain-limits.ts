// The only place the AI ceiling numbers are written down.
//
// Kept in a plain module rather than beside the server action because a
// "use server" module may only export async functions - a constant there fails
// the build. This file is imported by BOTH the server (which enforces the
// numbers) and the client panels (which only describe them), so the two can
// never disagree about what the limit is.
//
// THE RULE THESE NUMBERS EXIST TO KEEP: free tiers only, $0, nothing may ever
// bill the owner. Groq's free tier has no card attached to it - going over it
// returns HTTP 429, it does not produce an invoice. These caps sit well
// underneath that wall so the platform stops itself long before Groq has to.
//
// Every AI call in the app - Explain, Ask and Activate's word checks - counts
// towards the platform's two numbers at the foot of this file. A student has
// two allowances under them: one for questions, one for words.

// Per student, per minute.
//
// Nobody reads an explanation in thirty seconds, so 2 is still faster than
// genuine use; it exists to make a held-down button or a fetch loop useless.
//
// LOWERED FROM 4 TO 2 on 2026-09-06. The old number was chosen against Groq's
// per-minute REQUEST limit, and the comment here said so. That was the wrong
// limit to size against: the free tier's binding ceiling is 6,000 TOKENS per
// minute, account-wide (recorded in src/lib/groq.ts, which caps every
// completion at MAX_OUTPUT_TOKENS = 400 for the same reason). Tokens, not
// requests, is what one student can exhaust for everybody.
//
// The arithmetic, from the caps in src/lib/ai-explain.ts rather than a guess.
// One call sends, at most: a 1,200-character passage, an 800-character
// question, a 4,000-character official rationale and a ~700-character system
// prompt. That is ~6,700 characters, and English runs about four characters to
// the token, so ~1,700 tokens in - plus up to 400 out. Call it 2,100 tokens
// for a worst-case call on a long Reading passage.
//
//   at 4/minute   one student = up to 8,400 tokens = MORE than the entire
//                 account's minute. One person on one phone could 429 every
//                 other student on the platform, by hand, without trying.
//   at 2/minute   one student = up to 4,200, which fits inside 6,000 with
//                 room left. Two is the largest allowance with that property,
//                 which is why it is 2 and not 3.
//
// Typical calls are far smaller than the worst case (~800 tokens all in), so
// in ordinary use several students still run side by side inside one minute.
// And a 429 is a handled outcome, not a crash: the student is told to try
// again in a moment and keeps the official written rationale they already had.
//
// What this does NOT cost a student: explanations are cached per question, and
// the cache is checked BEFORE the budget (see ai-explain.ts), so re-reading
// one, or reading one another student already unlocked, is free and never
// touches this number.
export const AI_PER_USER_PER_MINUTE = 2;

// Per student, per day. Resets at midnight in Tashkent (see ai-budget.ts) -
// every student is in one timezone, and rolling the allowance over at 5am
// local would be confusing for no benefit.
//
// Explanations are cached per question, so re-reading one costs nothing and
// never touches this; 12 means 12 questions a student was the FIRST person
// ever to ask about, in a single day. Nobody studying honestly meets that.
//
// Lowered from 20 when the global ceiling was raised for a 300-student
// launch. The two numbers are a ratio, not two independent knobs: at 20 of
// 200 a single account could take a TENTH of the platform's day, so ten
// students - or one person with ten sign-ups - could switch the feature off
// for everybody before lunch. At 12 of 1,500 the worst one account can do is
// 0.8%, which is the property that actually matters.
export const AI_PER_USER_PER_DAY = 12;

// WORDS HAVE AN ALLOWANCE OF THEIR OWN (the owner's decision, 23 December 2026).
//
// The two numbers above were worked out for explanations. An explanation is
// kept and shared, so an honest student rarely pays for one. A word check never
// is: every card is a new call. Out of the shared 12, a round of 20 words could
// not be finished with its scores, and one round switched Explain off until
// tomorrow.
//
// A day holds exactly one full round, and the round is dealt from the same
// number, so the two cannot drift apart.
export const ACTIVATE_ROUND_WORDS = 20;
export const AI_WORD_CHECKS_PER_DAY = ACTIVATE_ROUND_WORDS;

// Sized like AI_PER_USER_PER_MINUTE, against the account's 6,000 tokens a
// minute. A word check sends at most about 2,900 characters (~730 tokens) and
// may take 700 back (MAX_OUTPUT_TOKENS in groq.ts), so 1,430 at worst: four
// fit, five do not. A student who types the meaning seldom meets it, and one
// who does loses nothing: the card stays closed until the check goes through.
export const AI_WORD_CHECKS_PER_MINUTE = 4;

// Will the same check work again in a moment? If so the student should wait
// with the meaning still hidden. If not, waiting is no help today.
export function passesInAMoment(reason: string): boolean {
  return reason !== "user_day" && reason !== "global_day" && reason !== "not_configured";
}

// Every student, together, per day. THIS is the number that protects the owner.
//
// Per-user limits do nothing against someone who signs up 500 accounts. This
// row is shared by the whole platform: when it is spent the AI path switches
// off for everyone until tomorrow, and every screen falls back to the official
// written rationale, which exists for 100% of questions. Nothing a student
// needs in order to learn sits behind this.
//
// RAISED FROM 200 TO 1,500 on 2026-09-06, for the first real intake.
//
// 200 was sized for the sentence that used to sit here: "10 launch students".
// The owner is about to invite up to 300. The arithmetic that number now has
// to survive: if a quarter of 300 students touch the AI on a given day and
// each spends five calls, that is 375 - so 200 would be gone by mid-morning
// and the feature would read as broken to everyone who arrived after it,
// every single day. 1,500 carries 300 students comfortably and leaves room to
// roughly triple the intake before this needs looking at again.
//
// WHY RAISING IT DOES NOT PUT THE OWNER AT RISK, which is the only reason the
// old number was defensible:
//
//   * The Groq account is on the free tier with NO CARD ATTACHED. Exceeding a
//     free-tier quota returns HTTP 429. It cannot produce an invoice. That is
//     a property of the account, not of this constant.
//   * There is no retry anywhere in ai-budget.ts or any caller (see its
//     header). One attempt, then fall back. A refused call is not re-sent.
//   * When this ceiling IS hit, the AI path switches off for the rest of the
//     day and every screen falls back to the official written rationale,
//     which exists for 100% of questions. Nothing a student needs in order to
//     learn has ever been behind this.
//   * Worst case if the account were ever moved to a paid tier by accident:
//     at the same per-request size the old comment costed at under $0.30 for
//     200, 1,500 is roughly $2.25 in a day. Still nowhere near the runaway
//     bill this cap exists to make impossible.
//
// HOW TO CHANGE IT: this one line. It is the only place the ceiling is
// written, the server enforces it and the client panels describe it from the
// same constant, so they cannot drift.
export const AI_GLOBAL_PER_DAY = 1500;

// THE CEILING THAT MATTERS ON LAUNCH NIGHT, and the one that was missing.
//
// The three limits above are a daily budget and a per-student burst guard.
// None of them is a PLATFORM burst guard, so nothing bounded how many students
// could ask at the same instant. 1,500 a day is 1,500 in one minute as far as
// this module was concerned.
//
// Groq's rate limit is account-wide, not per-user - src/lib/groq.ts's own note
// puts the free tier at roughly two concurrent students. Inviting 300 students
// at once is precisely the event that produces fifty taps of "Explain more
// simply" inside one minute. Without this, they do not get refused by us; they
// get refused by Groq, all at once, unpredictably, and the damage spreads:
// Vocabulary's Activate grading shares the same account and starts failing too,
// for students who were nowhere near the explain button.
//
// 30 a minute is deliberately generous against a 1,500 day (50 minutes of
// sustained peak) and deliberately far above the free tier's real concurrency.
// It is not sized to Groq's capacity - it is a circuit breaker that keeps a
// spike from taking the whole AI surface down, and turns an unpredictable
// provider failure into the same graceful refusal a student already sees, with
// the official rationale still on screen underneath it.
//
// This adds no capacity. Actual capacity is a paid Groq tier, which is the
// owner's call.
// WHAT THIS NUMBER ACTUALLY BUYS, stated because it is not one-to-one.
//
// This counts GRANTS - one ledger row per student tap. groq.ts may spend up to
// MAX_MODELS_PER_CALL upstream requests on a single grant when a model has gone
// bad and the chain falls through, so the real worst case upstream is this
// number times that cap: 30 x 2 = 60 requests a minute, not 30. The cap exists
// so that multiplier is bounded and known rather than however many models
// happen to be in the list.
export const AI_GLOBAL_PER_MINUTE = 30;

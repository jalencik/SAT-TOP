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
// Every AI call in the app - "Explain step by step" and "Ask AI" alike - is
// counted against the same three numbers. One student's spending and the whole
// platform's spending are the same budget viewed at two scales.

// Per student, per minute.
//
// Nobody reads an explanation in fifteen seconds, so 4 is already faster than
// genuine use; it exists to make a held-down button or a fetch loop useless.
// It also keeps the account under Groq's own per-minute request limit: seven
// students all going flat out at once still sit inside it.
export const AI_PER_USER_PER_MINUTE = 4;

// Per student, per day. Resets at midnight in Tashkent (see ai-budget.ts) -
// every student is in one timezone, and rolling the allowance over at 5am
// local would be confusing for no benefit.
//
// Generous on purpose. Explanations are cached per question, so re-reading one
// costs nothing and never touches this; 20 means 20 questions a student was the
// FIRST person ever to ask about, in a single day. It also caps a single
// account at a tenth of the platform's daily allowance, so no one student - or
// one stolen session - can starve the other nine.
export const AI_PER_USER_PER_DAY = 20;

// Every student, together, per day. THIS is the number that protects the owner.
//
// Per-user limits do nothing against someone who signs up 500 accounts. This
// row is shared by the whole platform: when it is spent the AI path switches
// off for everyone until tomorrow, and every screen falls back to the official
// written rationale, which exists for 100% of questions. Nothing a student
// needs in order to learn sits behind this.
//
// 200 is far above real demand (10 launch students, and most questions are
// already cached) and far below Groq's free daily quota, so the app refuses
// long before the provider has to. As a sanity check on the worst case: if the
// account were ever moved off the free tier by accident, 200 requests of this
// size is under $0.30 of usage in a day, not the $1,000 the owner is afraid of.
export const AI_GLOBAL_PER_DAY = 200;

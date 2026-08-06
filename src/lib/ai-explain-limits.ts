// Kept out of ai-explain.ts because a "use server" module may only export
// async functions - a plain constant there fails the build. Same reason
// src/lib/support-topics.ts exists next to src/lib/support.ts.
//
// This file is imported by BOTH the server action (which enforces the limit)
// and the client panel (which only describes it). The enforcement is the
// server's; the number here is shared so the two can never disagree about
// what to call it.
export const DAILY_LIMIT = 3;

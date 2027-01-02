import { CLIMB_LENGTH, climbDay } from "@/lib/climb-day";

// THE SCORE PROMISE (SAT TOP Pro), as far as the app can see it: how far a
// student is towards it. Whether it is kept - and its words - are the owner's:
// the promise stays hidden from students until the owner switches it on in
// Admin > SAT TOP Pro with terms written there. DRAFT_PROMISE_TERMS below only
// fills that box the first time, for the owner to change and approve.

export type PromiseMock = { title: string; lastResultSessionId: string | null; lastScore: number | null; lastFinishedAt: string | null };

export type PromiseProgress = {
  climbDone: number;
  climbOf: number;
  mocksDone: number;
  mocksTotal: number;
  firstScore: number | null;
  lastScore: number | null;
  allDone: boolean;
};

export function promiseProgress(input: { streakDays: number; practicedToday: boolean; mocks: PromiseMock[] }): PromiseProgress {
  const climb = climbDay(input.streakDays, input.practicedToday);
  const finished = input.mocks
    .filter((m) => m.lastResultSessionId && m.lastFinishedAt)
    .sort((a, b) => (a.lastFinishedAt! < b.lastFinishedAt! ? -1 : 1));
  const scored = finished.filter((m) => m.lastScore !== null);
  const mocksDone = finished.length;
  const mocksTotal = input.mocks.length;
  return {
    climbDone: climb.done,
    climbOf: CLIMB_LENGTH,
    mocksDone,
    mocksTotal,
    firstScore: scored[0]?.lastScore ?? null,
    lastScore: scored.at(-1)?.lastScore ?? null,
    allDone: climb.done >= CLIMB_LENGTH && mocksTotal > 0 && mocksDone >= mocksTotal,
  };
}

export const DRAFT_PROMISE_TERMS = `DRAFT - for the owner to read, change and approve. Students cannot see this.

SAT TOP Score Promise

If you are a SAT TOP Pro student, and you
1. finish all 30 days of the 30-day climb, and
2. finish every mock test on SAT TOP, all four modules of each,
and your estimated score on your last SAT TOP mock is not higher than on your first, SAT TOP gives you one more month of Pro for free.

- "Score" means the estimated total on SAT TOP's own mock tests, not an official College Board score.
- Your first and last mocks count only if they were taken at least 30 days apart.
- Every mock must be taken in one sitting with focus mode on. A module ended by focus mode does not count.
- Ask for it in Messages within 14 days of your last mock. A teacher checks your record and replies.
- One extra month per student. It has no cash value and cannot be exchanged for money.
- SAT TOP may change these terms. The terms in place when you started Pro apply to you.`;

// Kept out of community.ts because a "use server" module may only export
// async functions - a plain constant there fails the build (same reason
// support-topics.ts exists next to support.ts).

// Enforced server-side in postMessage() (src/lib/community.ts) via a DB
// check constraint too - see community_messages_body_length in the
// migration. The client-side counter in CommunityChat.tsx imports this same
// constant so the two never drift apart.
export const COMMUNITY_MAX_MESSAGE_LENGTH = 500;

// "reject a new message if the same user posted within the last 3 seconds"
// (spec). Passed into the community_claim_post_slot() DB function so the
// number lives in exactly one place in the app code even though the atomic
// check itself runs in Postgres.
export const COMMUNITY_RATE_LIMIT_SECONDS = 3;

// Shown in place of the composer when the viewer is blocked, and as the
// error under it if a block lands mid-session (postMessage throws this
// exact string). Deliberately not punitive - "clear, non-punitive-sounding
// explanation... not a silent failure" (spec): the student keeps every
// other part of the platform, this is scoped to Community only.
export const COMMUNITY_BLOCKED_MESSAGE =
  "A staff member has paused your ability to post in Community. You can still read here and use the rest of SAT TOP normally. If you think this is a mistake, reach out through Messages.";

// The live-update cursor, as the query gets it. It comes from the browser, so
// it must be a plain timestamp and never a filter expression. It is passed on
// exactly as given: the database keeps microseconds, and a round trip through
// a JavaScript Date cut them to milliseconds, which made the newest message on
// screen later than its own cursor and "new" again at every poll.
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

export function pollCursor(afterIso: string): string {
  if (!TIMESTAMP.test(afterIso) || !Number.isFinite(Date.parse(afterIso))) throw new Error("Bad cursor.");
  return afterIso;
}

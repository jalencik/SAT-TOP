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

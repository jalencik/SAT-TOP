"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { requireRole } from "@/lib/require-role";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { sendEmail } from "@/lib/email";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import {
  COMMUNITY_BLOCKED_MESSAGE,
  COMMUNITY_MAX_MESSAGE_LENGTH,
  COMMUNITY_RATE_LIMIT_SECONDS,
  pollCursor,
} from "@/lib/community-constants";
// Constants, not components - see the header of that file for why the five
// categories live beside the UI rather than in community-constants.ts, and
// why they cannot live in this file at all.
import {
  isReportCategory,
  reportCategoryLabel,
  type ReportCategory,
  type ReportStatus,
} from "@/components/community/report-categories";

// One shared room, all four staff roles read and moderate it - same set as
// support.ts's STAFF_ROLES, kept as its own local array for the same reason
// (nothing here needs to route by subject).
const STAFF_ROLES: Role[] = ["developer", "owner", "math_mentor", "english_mentor"];

const MESSAGE_PAGE_SIZE = 100;

// markMessagesRead's two guards on the id list it is handed. Both exist
// because that function is a "use server" export, which is to say a public
// HTTP endpoint that will accept whatever array it is given.
//
// The ceiling is generous - a viewer who has left the room open all evening
// legitimately has the server page's 100 plus everything Realtime has pulled
// in since - and is only there to stop one call turning into a PostgREST URL
// with fifty thousand ids in it.
const MAX_MARK_READ_IDS = 500;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// markMessagesRead's throttle, and the numbers are set against what the CLIENT
// can legitimately do rather than against a guess.
//
// CommunityChat flushes its seen-set on a 3-second timer and only when the set
// is non-empty, so one honest tab cannot exceed 20 calls a minute however hard
// its reader scrolls. 30 leaves room for timer jitter and for a student with
// the room open in two tabs, and still sits roughly 40x below what a script
// pointed at this endpoint would do.
//
// The daily ceiling is what actually stops a slow grind: 2,000 accepted calls
// is more than eleven hours of continuous scrolling at the full per-minute
// rate, and no real reader comes close.
//
// A refusal here costs a read receipt, nothing else. That is the whole reason
// this endpoint can afford a limit tight enough to be worth having.
const READ_RECEIPT_WINDOW_SECONDS = 60;
const READ_RECEIPT_MAX_PER_MINUTE = 30;
const READ_RECEIPT_MAX_PER_DAY = 2000;

export type CommunityMessage = {
  id: string;
  // null once deleted - normal rendering never sees the real text again.
  body: string | null;
  authorId: string;
  authorName: string;
  // Set for staff senders ("Math Mentor", "Developer", ...), null for
  // students - mirrors support.ts's SupportMessage.senderRoleLabel.
  authorRoleLabel: string | null;
  isMine: boolean;
  createdAt: string;
  deleted: boolean;
  // Only ever non-zero when isMine - see getReadCounts() for why counts for
  // other people's messages are never computed, let alone shipped down.
  readCount: number;
};

type MessageRow = {
  id: string;
  author_id: string;
  body: string | null;
  created_at: string;
  deleted_at: string | null;
};

export async function listMessages(): Promise<CommunityMessage[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data, error } = await supabase
    .from("community_messages")
    .select("id, author_id, body, created_at, deleted_at")
    .order("created_at", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE);
  if (error) throw error;
  // oldest first for a chat reading top-to-bottom
  return hydrateMessages(supabase, ((data ?? []) as MessageRow[]).slice().reverse(), userId);
}

// Only what arrived after `afterIso`. This is CommunityChat's live-update
// read - it used to be triggered by a browser Realtime event and is now the
// poll itself, since the anon-key subscription that fired those events was
// also what made the whole room readable without an account (migration
// 20260906190000 and src/lib/supabase/browser.ts). Either way it is not
// router.refresh(), which
// re-rendered the whole /app layout and page (profile sync, unread count,
// the full message list with its author and read-receipt lookups) once per
// viewer per message posted. In a busy room that is a fan-out of full page
// renders, all landing on the same second; this is one small indexed read of
// the handful of rows that are actually new.
export async function listMessagesSince(afterIso: string): Promise<CommunityMessage[]> {
  const userId = await getCurrentUserId();
  // The cursor comes from the browser: it must be a real timestamp, not a
  // filter expression. Anything else is refused rather than passed on, and a
  // good one goes on untouched (pollCursor says why).
  const cursor = pollCursor(afterIso);
  const supabase = createServerSupabaseClient();

  const { data, error } = await supabase
    .from("community_messages")
    .select("id, author_id, body, created_at, deleted_at")
    .gt("created_at", cursor)
    .order("created_at", { ascending: true })
    .limit(MESSAGE_PAGE_SIZE);
  if (error) throw error;
  return hydrateMessages(supabase, (data ?? []) as MessageRow[], userId);
}

// Rows -> what the chat renders: author names and staff labels, plus read
// counts for the viewer's own messages. Shared by both list functions so the
// two can never disagree about how a message looks.
async function hydrateMessages(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  rows: MessageRow[],
  userId: string
): Promise<CommunityMessage[]> {
  if (rows.length === 0) return [];

  // One extra query, not a join - same style as support.ts's staff-role
  // resolution and admin.ts's account merges. At most MESSAGE_PAGE_SIZE
  // distinct authors.
  const authorIds = [...new Set(rows.map((m) => m.author_id as string))];

  // Read counts for the viewer's own messages only (spec: "the sender can
  // see 'Read by 3'").
  //
  // A failure here is swallowed, as it was before this used an aggregate: the
  // count under a message is a nicety, and a room that refuses to render
  // because one optional number could not be fetched is far worse than a room
  // that shows no counts. getReadCounts() below is the opposite - it exists
  // only to fetch counts, so there it is an error worth reporting.
  const myIds = rows.filter((m) => m.author_id === userId).map((m) => m.id as string);
  const counting: Promise<Record<string, number>> =
    myIds.length > 0 ? readCountsFor(supabase, myIds).catch(() => ({})) : Promise.resolve({});

  // The names and the counts together. The counts used to wait for the names,
  // a trip to the database for nothing: both are asked for from `rows` alone.
  const [{ data: profiles }, readCounts] = await Promise.all([
    supabase.from("profiles").select("id, name, role").in("id", authorIds),
    counting,
  ]);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));

  return rows.map((m) => {
    const profile = profileById.get(m.author_id as string);
    const role = profile?.role as Role | undefined;
    const deleted = !!m.deleted_at;
    return {
      id: m.id as string,
      body: deleted ? null : (m.body as string),
      authorId: m.author_id as string,
    // NO EMAIL FALLBACK HERE, and none in the read receipts below either.
    // Both used to read `profile?.name || profile?.email || "SAT TOP user"`, so a
    // student whose profile carried no name had their real email address printed
    // above their message, to the whole room. It is one shared room for every
    // student on the platform, all aged 13-18.
    //
    // The null-name path is ordinary, not exotic: src/lib/profile.ts builds the
    // name from Clerk's firstName/lastName and stores null when both are absent,
    // and nothing in this repo requires either to be collected. Measured on the
    // live database on 2026-09-06: 9 of 24 profiles had no name - 37.5%. None of
    // them had posted yet, which is the only reason no address had been shown.
    //
    // The email column is no longer selected at all on either path, so it cannot
    // be reintroduced by a careless `||` later. listBlockedUsers further down
    // still reads it deliberately: that one is behind requireRole(STAFF_ROLES) and
    // exists so staff can tell two students apart.
      authorName: profile?.name || "SAT TOP user",
      authorRoleLabel: role && STAFF_ROLES.includes(role) ? ROLE_LABELS[role] : null,
      isMine: m.author_id === userId,
      createdAt: m.created_at as string,
      deleted,
      readCount: readCounts[m.id as string] ?? 0,
    };
  });
}

// "Read by N" for a set of messages the caller has ALREADY proved belong to
// the viewer. One GROUP BY in Postgres, not a fold in Node.
//
// This used to select every read-receipt row for those messages and count them
// here. That looked bounded - it is filtered to one page of the viewer's own
// messages - but a receipt row exists per message PER READER, so at 300
// students one page of 100 messages is up to 30,000 rows. Supabase caps an
// unbounded select at 1,000 without saying so, which means the fold did not
// fail past that point, it quietly under-counted; and hydrateMessages runs on
// every render while getReadCounts is polled every 8 seconds per open tab.
// See migration 20260906170000 and, for the identical fix on answer counts,
// question_choice_counts in 20260905120000.
async function readCountsFor(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  messageIds: string[]
): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("community_message_read_counts", {
    p_message_ids: messageIds,
  });
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const row of (data ?? []) as { message_id: string; n: number | string }[]) {
    // bigint arrives as a string through PostgREST.
    counts[row.message_id] = Number(row.n);
  }
  return counts;
}

export type CommunityStatus = { blocked: boolean; reason: string | null };

export async function getMyCommunityStatus(): Promise<CommunityStatus> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("community_blocks")
    .select("reason")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return { blocked: !!data, reason: data?.reason ?? null };
}

// Text only, by construction: this only ever accepts a string and only ever
// inserts { author_id, body }. There is no attachment/image field on
// community_messages (see the migration) for a client to smuggle data
// through even if it bypassed CommunityChat.tsx and called this directly.
// RETURNS the refusal instead of throwing it, and that distinction is the
// whole point of this shape.
//
// React STRIPS the message off any error thrown out of a server action in a
// production build - the client receives "An error occurred in the Server
// Components render" or a bare "Minified React error #xxx" with a digest.
// So every carefully worded sentence below - "Write a message first",
// "You're sending messages too fast", the blocked-from-Community
// explanation - was written for a student and then thrown away before it
// reached one. What they actually saw was a React error code.
//
// It is not a bug in the catch on the other side: CommunityChat reads
// err.message correctly and always did. The text simply never survives the
// wire. Returning it as a value is the only way it can, which is the shape
// src/lib/ai-explain.ts already uses for the same reason.
//
// Genuine faults - a dead database, a failed insert - still throw. Those are
// not messages for a student, and the error boundary and
// src/instrumentation.ts should keep seeing them.
export type PostMessageResult =
  | { ok: true }
  | { ok: false; kind: "empty" | "too_long" | "blocked" | "rate_limited"; message: string };

export async function postMessage(body: string): Promise<PostMessageResult> {
  const userId = await getCurrentUserId();
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, kind: "empty", message: "Write a message first." };
  if (trimmed.length > COMMUNITY_MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      kind: "too_long",
      message: `Messages are limited to ${COMMUNITY_MAX_MESSAGE_LENGTH} characters.`,
    };
  }

  const supabase = createServerSupabaseClient();

  const { data: block, error: blockErr } = await supabase
    .from("community_blocks")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (blockErr) throw blockErr;
  if (block) return { ok: false, kind: "blocked", message: COMMUNITY_BLOCKED_MESSAGE };

  // Atomic, server-timestamped rate limit - see community_claim_post_slot()
  // in the migration for why this is a DB function and not a
  // check-then-insert done here.
  const { data: allowed, error: rateErr } = await supabase.rpc("community_claim_post_slot", {
    p_user_id: userId,
    p_interval_seconds: COMMUNITY_RATE_LIMIT_SECONDS,
  });
  if (rateErr) throw rateErr;
  if (!allowed) {
    return {
      ok: false,
      kind: "rate_limited",
      message: "You're sending messages too fast. Wait a few seconds and try again.",
    };
  }

  const { error } = await supabase.from("community_messages").insert({ author_id: userId, body: trimmed });
  if (error) throw error;

  revalidatePath("/app/community");
  revalidatePath("/app/admin/community");
  return { ok: true };
}

// Soft delete - keeps the row (read receipts and community_blocks never
// reference it, but there is no reason to break the id) and hides the real
// body from every normal reader. Matches the soft-delete-not-hard-delete
// convention this codebase otherwise doesn't have a precedent for yet (see
// admin.ts for the general "every admin action re-checks the role itself"
// shape this follows).
//
// body is cleared here, not just filtered out by listMessages(). That was
// originally because the table carried an open `using (true)` read policy for
// Realtime, so text left in place stayed permanently fetchable straight off
// the public anon key. Migration 20260906190000 dropped that policy - nothing
// but the service-role key reads this table now - so the reason has changed
// rather than disappeared: a moderator clicking Delete means the words are
// gone, and the strongest version of that is the words being gone. See
// 20260809140000_null_community_message_body_on_delete.sql, which also
// dropped body's NOT NULL constraint so this update can succeed.
// Hands back a value rather than throwing, for the reason unblockUser below
// gives and admin-result.ts's header states as measured fact: a refusal thrown
// out of a server action is stripped in a production build, so every sentence
// on this path - requireRole's "You do not have permission to do that." most
// of all - reached the moderator as framework text. The guard itself has not
// moved: it is still the first line of the Impl, which is what makes this a
// staff-only endpoint.
export async function deleteMessage(messageId: string): Promise<AdminResult> {
  return runAdminAction(() => deleteMessageImpl(messageId));
}

async function deleteMessageImpl(messageId: string): Promise<void> {
  const { userId } = await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("community_messages")
    .update({ deleted_at: new Date().toISOString(), deleted_by: userId, body: null })
    .eq("id", messageId);
  if (error) throw error;

  // The reports this answers are closed here too, and that matters more than
  // it looks. This is the Delete button sitting on every message in the room -
  // the fast, obvious one a moderator hits the moment they scroll past
  // something bad. deleteReportedMessage() in the queue already did this;
  // this one did not, so a message deleted the natural way left its report
  // sitting at status open forever. The pending badge kept counting it, the
  // queue kept showing "Open - message deleted", and staff learn within a week
  // that the badge lies and stop looking at it. A moderation queue nobody
  // trusts is not a moderation queue.
  await resolveReportsFor(supabase, messageId, "action_taken", userId);

  revalidatePath("/app/community");
  revalidatePath("/app/admin/community");
}

// Batched on purpose - CommunityChat.tsx accumulates the messages that have
// actually been on screen and flushes them on a 3-second timer, never one
// request per message.
//
// "On screen" is load-bearing and used not to be. This was called with every
// message the browser had LOADED, so opening the room reported a hundred
// messages nobody had scrolled to as read, and "Read by 7" meant "delivered to
// 7". The observer that fixed it lives in CommunityChat.tsx; what changed on
// this side is only that the batches are now smaller and mean something.
//
// THE IDS ARE NOT TRUSTED, and this is the one function here where that
// matters in a way the others do not. A read receipt is written for the
// CALLER, so there is no way to forge one in somebody else's name - but it is
// COUNTED under the message's AUTHOR ("Read by 7"). A student who called this
// directly with every id they could guess or scrape was therefore editing a
// number displayed on another student's screen, including for messages they
// had never opened and for messages a moderator had just deleted. The rule the
// UI already follows is now enforced here as well: a receipt is only written
// for a message that exists, is still visible, and belongs to somebody else.
//
// A caller's own ids are dropped rather than rejected, because the legitimate
// client can race a router.refresh() and send one; the list is a batch, not a
// transaction, and one stale id must not lose the other ninety-nine.
export async function markMessagesRead(messageIds: string[]): Promise<void> {
  const userId = await getCurrentUserId();
  // Shape first, so a non-uuid id fails the filter here instead of failing the
  // whole query in Postgres and losing the batch it travelled with.
  const ids = [...new Set(messageIds)]
    .filter((id) => typeof id === "string" && UUID_PATTERN.test(id))
    .slice(0, MAX_MARK_READ_IDS);
  if (ids.length === 0) return;
  const supabase = createServerSupabaseClient();

  // THROTTLED, like every other student-callable write here. This one was not,
  // and it is the most callable of the lot: the browser fires it on its own
  // several times a minute, so its id is in the bundle and its shape is
  // obvious from watching the network tab for ten seconds. Unthrottled it is a
  // free 500-row upsert per request, repeatable as fast as a phone can ask.
  //
  // Claimed BEFORE the scope query, deliberately - the same ordering
  // reportMessage() uses and for the same reason. Claiming afterwards would
  // let a caller sending 500 junk or already-read ids run the lookup every
  // time and never spend a slot, which is a limit that only the honest client
  // pays.
  //
  // EVERY REFUSAL PATH BELOW RETURNS RATHER THAN THROWING, and that is the
  // difference between this limit and the one on bug reports. A bug report
  // that is refused has a student waiting on an answer and a paid email
  // channel to protect, so it fails closed and says so. Nobody asked for a
  // read receipt: the browser did, in the background, on behalf of a student
  // who is reading. The worst honest outcome of a refusal is that "Read by 6"
  // stays "Read by 5" for a while. Throwing would push a minified React error
  // into a room full of teenagers over a number that does not matter, and
  // would make the client's catch roll the ids back and try them again next
  // tick - a refusal that manufactures a retry storm out of a rate limit.
  const { data: claimed, error: claimError } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: userId,
    p_kind: "community_read_receipt",
    p_short_window_secs: READ_RECEIPT_WINDOW_SECONDS,
    p_max_in_short: READ_RECEIPT_MAX_PER_MINUTE,
    p_day_window_secs: 24 * 60 * 60,
    p_max_in_day: READ_RECEIPT_MAX_PER_DAY,
  });
  if (claimError) {
    // Logged, not raised. The room must render and send with a broken
    // throttle; it must not write through one it could not read.
    console.error("[community] could not claim a read-receipt slot:", claimError);
    return;
  }
  if (claimed !== true) return;

  const { data: markable, error: scopeError } = await supabase
    .from("community_messages")
    .select("id")
    .in("id", ids)
    .is("deleted_at", null)
    .neq("author_id", userId);
  if (scopeError) throw scopeError;
  const allowed = (markable ?? []).map((m) => m.id as string);
  if (allowed.length === 0) return;

  const rows = allowed.map((id) => ({ message_id: id, user_id: userId }));
  // ignoreDuplicates -> ON CONFLICT DO NOTHING: read_at is a first-read
  // timestamp, never bumped forward by viewing the same message again.
  const { error } = await supabase
    .from("community_message_reads")
    .upsert(rows, { onConflict: "message_id,user_id", ignoreDuplicates: true });
  if (error) throw error;
}

// Sender-only, matching listMessages()'s readCount - a caller can pass any
// ids it likes (e.g. everything currently on screen); anything not
// authored by the caller is silently dropped rather than erroring, so a
// stale id (their own message got deleted a moment ago) just degrades to
// "no count" instead of breaking the poll.
export async function getReadCounts(messageIds: string[]): Promise<Record<string, number>> {
  const userId = await getCurrentUserId();
  const ids = [...new Set(messageIds)].filter(Boolean);
  if (ids.length === 0) return {};
  const supabase = createServerSupabaseClient();

  const { data: mine, error: mineErr } = await supabase
    .from("community_messages")
    .select("id")
    .in("id", ids)
    .eq("author_id", userId);
  if (mineErr) throw mineErr;
  const myIds = (mine ?? []).map((m) => m.id as string);
  if (myIds.length === 0) return {};

  return readCountsFor(supabase, myIds);
}

export type ReadReceipt = { userId: string; name: string; readAt: string };

// Who read a message and when, for the "tap 'Read by N' to see who"
// expansion - sender-only, same boundary as getReadCounts().
export async function getReadReceiptDetail(messageId: string): Promise<ReadReceipt[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: message, error: mErr } = await supabase
    .from("community_messages")
    .select("author_id")
    .eq("id", messageId)
    .maybeSingle();
  if (mErr) throw mErr;
  if (!message || message.author_id !== userId) return [];

  const { data: reads, error } = await supabase
    .from("community_message_reads")
    .select("user_id, read_at")
    .eq("message_id", messageId)
    .order("read_at", { ascending: true });
  if (error) throw error;
  if (!reads || reads.length === 0) return [];

  const readerIds = reads.map((r) => r.user_id as string);
  const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", readerIds);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return reads.map((r) => {
    const profile = byId.get(r.user_id as string);
    return {
      userId: r.user_id as string,
      name: profile?.name || "SAT TOP user",
      readAt: r.read_at as string,
    };
  });
}

// Community-only pause, not a platform ban - the student keeps everything
// else. Restricted to targets who are currently students so a moderation
// click can never accidentally silence another staff member.
export async function blockUser(targetUserId: string, reason: string): Promise<AdminResult> {
  return runAdminAction(() => blockUserImpl(targetUserId, reason));
}

async function blockUserImpl(targetUserId: string, reason: string): Promise<void> {
  const { userId } = await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const { data: target, error: tErr } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", targetUserId)
    .maybeSingle();
  if (tErr) throw tErr;
  if (!target || target.role !== "student") {
    // AdminRefusal, not Error: this sentence was written to be read, and only
    // the refusal branch of runAdminAction passes a message through unchanged.
    // A plain Error would come back as the generic "something went wrong",
    // which is true but says nothing about what the moderator did.
    throw new AdminRefusal("Only students can be blocked from Community.");
  }

  const trimmedReason = reason.trim();
  const { error } = await supabase.from("community_blocks").upsert(
    {
      user_id: targetUserId,
      blocked_by: userId,
      reason: trimmedReason || null,
      blocked_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) throw error;

  revalidatePath("/app/community");
  revalidatePath("/app/admin/community");
}

// Hands back a value like the four moderation actions further down, and for
// the identical reason (see the ModerationResult header): a refusal thrown out
// of a server action is stripped in a production build. AdminResult rather than
// this file's own ModerationResult because the caller is an admin-panel
// control, not the room - the two types are the same shape.
export async function unblockUser(targetUserId: string): Promise<AdminResult> {
  return runAdminAction(() => unblockUserImpl(targetUserId));
}

async function unblockUserImpl(targetUserId: string): Promise<void> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("community_blocks").delete().eq("user_id", targetUserId);
  if (error) throw error;
  revalidatePath("/app/community");
  revalidatePath("/app/admin/community");
}

export type BlockedStudent = {
  userId: string;
  name: string;
  email: string;
  blockedAt: string;
  blockedByLabel: string;
  reason: string | null;
};

export async function listBlockedUsers(): Promise<BlockedStudent[]> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const { data: blocks, error } = await supabase
    .from("community_blocks")
    .select("user_id, blocked_at, blocked_by, reason")
    .order("blocked_at", { ascending: false });
  if (error) throw error;
  if (!blocks || blocks.length === 0) return [];

  const ids = [...new Set([...blocks.map((b) => b.user_id as string), ...blocks.map((b) => b.blocked_by as string)])];
  const { data: profiles } = await supabase.from("profiles").select("id, name, email, role").in("id", ids);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return blocks.map((b) => {
    const student = byId.get(b.user_id as string);
    const staff = byId.get(b.blocked_by as string);
    const staffRole = staff?.role as Role | undefined;
    return {
      userId: b.user_id as string,
      name: student?.name || student?.email || "Unknown student",
      email: student?.email ?? "unknown",
      blockedAt: b.blocked_at as string,
      blockedByLabel: staffRole ? ROLE_LABELS[staffRole] : "Staff",
      reason: (b.reason as string | null) ?? null,
    };
  });
}

// Backs the "Community" card on /app/admin (both the full grid and the
// mentor-scoped overview) - same shape as the openThreads/openReports
// counts already shown there.
// openReports is the number the card actually needs. The summary was written
// before reporting existed and returned only a message total and a blocked
// count - neither of which ever asks for attention - so the Community card was
// the one card on the admin home that could not light up. Messages and Bug
// reports both highlight on their open count; this makes Community the third.
export async function getCommunityAdminSummary(): Promise<{
  totalMessages: number;
  blockedCount: number;
  openReports: number;
}> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const [
    { count: totalMessages, error: mErr },
    { count: blockedCount, error: bErr },
    // The RPC returns a value, not a header count - and bigint arrives as a
    // string through PostgREST, so it is coerced below.
    { data: openReports, error: rErr },
  ] = await Promise.all([
    supabase.from("community_messages").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("community_blocks").select("user_id", { count: "exact", head: true }),
    // DISTINCT MESSAGES, not report rows - the same number the badge and the
    // queue show. Three students reporting one slur is ONE thing to moderate,
    // and counting rows made the owner's dashboard read 3 where the queue read
    // 1, with nothing on either screen saying which to believe. This RPC is
    // what countOpenCommunityReports already uses.
    supabase.rpc("community_open_report_message_count"),
  ]);
  if (mErr) throw mErr;
  if (bErr) throw bErr;
  if (rErr) throw rErr;

  return {
    totalMessages: totalMessages ?? 0,
    blockedCount: blockedCount ?? 0,
    openReports: Number(openReports ?? 0),
  };
}

// ---------------------------------------------------------------------------
// REPORTING, AND THE QUEUE THAT ANSWERS IT
// ---------------------------------------------------------------------------
// Everything below exists because the room had Delete and Block for staff and
// nothing else: no way for a student to raise a hand, no queue, no flag, and
// staff reading the same feed in the same order as everybody else. See
// migration 20260906210000 for the tables and for the slur in the owner's own
// screenshot of the live room.
//
// EVERY ONE OF THESE IS A PUBLIC HTTP ENDPOINT whose id ships in the browser
// bundle, so each moderation function re-checks the role in the function
// itself via requireRole(STAFF_ROLES) - not in the page, not in the layout,
// not once at the top of the section. The one student-callable function,
// reportMessage(), checks nothing about roles and returns nothing about
// anybody: it is a write, and it is the only door a student has here.

// The flood guard passed to community_claim_report_slot(). Six in a minute is
// comfortably above the honest worst case - a student meeting a spam burst and
// reporting four messages in a row - and far below anything a script would do.
const REPORT_WINDOW_SECONDS = 60;
const REPORT_MAX_IN_WINDOW = 6;
// One screen of the queue. The RPC caps itself at 500 regardless; this is the
// number the staff screen actually asks for.
const REPORT_QUEUE_LIMIT = 100;

// Returned as a VALUE, never thrown, for exactly the reason postMessage()
// above documents at length: React strips the message off anything thrown out
// of a server action in a production build, so a student would see a minified
// React error code where a sentence was written for them.
export type ReportMessageResult =
  | { ok: true }
  | { ok: false; kind: "unavailable" | "own_message" | "bad_category" | "rate_limited"; message: string };

/**
 * A student reports somebody else's message. Student-callable by design.
 *
 * IDEMPOTENT BY CONSTRAINT, not by a disabled button: the insert is ON
 * CONFLICT DO NOTHING against unique (message_id, reporter_id), so a second
 * report of the same message by the same student creates no row and cannot
 * move the count a moderator is about to act on. It also answers exactly the
 * same way as the first one did - "thanks, staff will look at it" - because
 * "you already reported this" is information about a previous action, and the
 * calm acknowledgement is the whole of what the reporter gets to know.
 *
 * A BLOCKED STUDENT MAY STILL REPORT. A block pauses posting; it is not a
 * reason to take away someone's ability to say that a message is abusive.
 */
export async function reportMessage(messageId: string, category: string): Promise<ReportMessageResult> {
  const userId = await getCurrentUserId();

  // Shape first, for the same reason markMessagesRead() checks it: a non-uuid
  // id sent straight to PostgREST fails the whole query in Postgres, and the
  // error a student would see for a typo'd id is indistinguishable from the
  // database being down.
  if (typeof messageId !== "string" || !UUID_PATTERN.test(messageId)) {
    return { ok: false, kind: "unavailable", message: "That message is no longer in the room." };
  }
  if (!isReportCategory(category)) {
    return { ok: false, kind: "bad_category", message: "Choose a reason first." };
  }

  const supabase = createServerSupabaseClient();

  const { data: message, error: mErr } = await supabase
    .from("community_messages")
    .select("author_id, deleted_at")
    .eq("id", messageId)
    .maybeSingle();
  if (mErr) throw mErr;
  // Already deleted, or never existed. Both are "there is nothing here to
  // report", and neither tells the caller which - a report endpoint that
  // distinguishes them is an oracle for guessing message ids.
  if (!message || message.deleted_at) {
    return { ok: false, kind: "unavailable", message: "That message is no longer in the room." };
  }
  if (message.author_id === userId) {
    return { ok: false, kind: "own_message", message: "You can't report your own message." };
  }

  // Claimed BEFORE the insert, so a caller hammering this endpoint with ids
  // that turn out to be duplicates still runs out of slots. The cost is that a
  // student who double-taps spends two of six; the UI does not let them, and
  // the alternative is a flood guard that a duplicate walks straight past.
  const { data: allowed, error: rateErr } = await supabase.rpc("community_claim_report_slot", {
    p_user_id: userId,
    p_window_seconds: REPORT_WINDOW_SECONDS,
    p_max_in_window: REPORT_MAX_IN_WINDOW,
  });
  if (rateErr) throw rateErr;
  if (!allowed) {
    return {
      ok: false,
      kind: "rate_limited",
      message: "You've sent a few reports just now. Wait a minute, then report the next one.",
    };
  }

  const { error } = await supabase
    .from("community_message_reports")
    .upsert(
      { message_id: messageId, reporter_id: userId, category },
      { onConflict: "message_id,reporter_id", ignoreDuplicates: true }
    );
  if (error) throw error;

  // The staff screen only. Deliberately NOT revalidatePath("/app/community"):
  // reporting must not re-render the room out from under the reporter, and
  // nothing about the room's own contents changed.
  revalidatePath("/app/admin/community");

  notifyStaffOfReport(category);
  return { ok: true };
}

// The whole moderation loop was pull-only: a report landed in the queue and
// nothing anywhere pushed a human towards it. Bug reports and support messages
// both email staff the moment a student writes in; a report of harassment or a
// slur sat silent until somebody happened to open an /app page and notice the
// badge. For a room of teenagers that gap is the difference between "removed in
// ten minutes" and "removed tomorrow, after everyone saw it".
//
// WHAT THIS EMAIL DELIBERATELY DOES NOT CONTAIN. Not the message text, not the
// author, not the reporter. The queue at /app/admin/community already shows all
// of that to staff who are signed in and role-checked; putting it in an email
// copies a student's words and a reporter's identity into an inbox, a mail
// server and a phone notification, none of which are covered by anything this
// app controls. The category and a link are enough to make someone open the
// queue, which is the entire job.
//
// Same inbox chain as support.ts, on purpose: no new environment variable for
// the owner to discover and set before moderation notifications start working.
const MODERATION_INBOX =
  process.env.SUPPORT_EMAIL?.trim() || process.env.BUG_REPORT_EMAIL?.trim() || null;

function notifyStaffOfReport(category: ReportCategory): void {
  if (!MODERATION_INBOX) {
    console.warn(
      "[community] neither SUPPORT_EMAIL nor BUG_REPORT_EMAIL is set - the report " +
        "was saved and is in the queue at /app/admin/community, but no notification was sent."
    );
    return;
  }

  // Not awaited, for the same reason bug-reports.ts does not await its own: the
  // report is already stored, which is what the student's confirmation depends
  // on. A slow Resend must not hold their spinner open.
  void sendEmail({
    to: MODERATION_INBOX,
    subject: "[SAT TOP] A community message was reported",
    text: [
      `Category: ${reportCategoryLabel(category)}`,
      `Reported: ${new Date().toISOString()}`,
      "",
      "The message, who posted it and the moderation controls are in the queue:",
      "/app/admin/community",
      "",
      "The message text is deliberately not included in this email.",
    ].join("\n"),
  }).catch((error) => {
    // void without a catch is an unhandled rejection. The report is in the
    // queue either way; this only loses the nudge.
    console.error("[community] report notification email failed:", error);
  });
}

export type ReportedMessage = {
  messageId: string;
  // null once deleted, exactly like CommunityMessage.body - a moderator who
  // has already deleted a message does not get the words back.
  body: string | null;
  deleted: boolean;
  authorId: string;
  authorName: string;
  authorRoleLabel: string | null;
  // Whether Block is offered at all. community_blocks is students-only (see
  // blockUser), so offering it against a mentor would be a button that always
  // fails.
  authorIsStudent: boolean;
  authorBlocked: boolean;
  postedAt: string;
  reporterCount: number;
  openCount: number;
  lastReportAt: string;
  // Folded from the report rows, most-reported category first.
  categories: { category: ReportCategory; label: string; count: number }[];
  status: ReportStatus;
};

type QueueRow = {
  message_id: string;
  reporter_count: number | string;
  open_count: number | string;
  last_report_at: string;
  categories: string[] | null;
  status: string;
};

/**
 * The moderation queue. Staff only, re-checked here.
 *
 * WHO REPORTED A MESSAGE IS NOT RETURNED and is not read from the database at
 * all - community_report_queue() aggregates it away in Postgres. A moderator
 * needs the message, the count and the reasons in order to decide; the names
 * of the students who spoke up would only travel across four staff accounts
 * and make reporting something that can be traced back to a 14-year-old.
 */
export async function listReportedMessages(): Promise<ReportedMessage[]> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const { data, error } = await supabase.rpc("community_report_queue", { p_limit: REPORT_QUEUE_LIMIT });
  if (error) throw error;
  const rows = (data ?? []) as QueueRow[];
  if (rows.length === 0) return [];

  const messageIds = rows.map((r) => r.message_id);
  const { data: messages, error: mErr } = await supabase
    .from("community_messages")
    .select("id, author_id, body, created_at, deleted_at")
    .in("id", messageIds);
  if (mErr) throw mErr;
  const messageById = new Map(((messages ?? []) as MessageRow[]).map((m) => [m.id, m]));

  // Two extra queries, not a join - the same shape hydrateMessages() uses, and
  // both are bounded by one page of the queue.
  const authorIds = [...new Set(((messages ?? []) as MessageRow[]).map((m) => m.author_id))];
  const [{ data: profiles }, { data: blocks }] = await Promise.all([
    supabase.from("profiles").select("id, name, role").in("id", authorIds),
    supabase.from("community_blocks").select("user_id").in("user_id", authorIds),
  ]);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const blockedIds = new Set((blocks ?? []).map((b) => b.user_id as string));

  return rows.flatMap((row) => {
    const message = messageById.get(row.message_id);
    // A report whose message row is gone entirely (the FK cascades on delete,
    // so this means the row was hard-deleted out of band). Nothing to show.
    if (!message) return [];
    const profile = profileById.get(message.author_id);
    const role = profile?.role as Role | undefined;
    const deleted = !!message.deleted_at;

    // Fold the category list into counts, most reported first.
    const counts = new Map<string, number>();
    for (const c of row.categories ?? []) counts.set(c, (counts.get(c) ?? 0) + 1);

    return [
      {
        messageId: row.message_id,
        body: deleted ? null : message.body,
        deleted,
        authorId: message.author_id,
        // Same no-email-fallback rule as hydrateMessages(): a student with no
        // name on their profile is "SAT TOP user", never their email address.
        // 37.5% of profiles had no name when that was measured. This screen is
        // staff-only, so the exposure is smaller than the room's - but the
        // reason to print somebody's email here is smaller still.
        authorName: profile?.name || "SAT TOP user",
        authorRoleLabel: role && STAFF_ROLES.includes(role) ? ROLE_LABELS[role] : null,
        authorIsStudent: role === "student",
        authorBlocked: blockedIds.has(message.author_id),
        postedAt: message.created_at,
        // bigint arrives as a string through PostgREST.
        reporterCount: Number(row.reporter_count),
        openCount: Number(row.open_count),
        lastReportAt: row.last_report_at,
        categories: [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([category, count]) => ({
            category: category as ReportCategory,
            label: reportCategoryLabel(category),
            count,
          })),
        status: row.status as ReportStatus,
      },
    ];
  });
}

// Staff-facing refusals come back as values too. Same reason as the student
// ones: "Only students can be blocked from Community." is a sentence somebody
// needs to read, and thrown out of a server action it arrives as a minified
// React error code.
export type ModerationResult = { ok: true } | { ok: false; message: string };

// Resolves EVERY report on one message together, and records who decided and
// when. Not exported - it is a helper, and an exported one would be a fifth
// endpoint doing what the four below already guard.
async function resolveReportsFor(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  messageId: string,
  status: Exclude<ReportStatus, "open">,
  staffId: string
): Promise<void> {
  const { error } = await supabase
    .from("community_message_reports")
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: staffId })
    // Only the ones still open. A message that was dismissed last week and
    // reported again today keeps that history instead of having it rewritten
    // by today's decision.
    .eq("message_id", messageId)
    .eq("status", "open");
  if (error) throw error;
}

/**
 * Mark reviewed, or dismiss. Staff only, re-checked here.
 *
 * The status is not trusted: it arrives from the browser and is narrowed to
 * the two values this action is allowed to set. 'action_taken' is deliberately
 * not one of them - that is set by the two functions that actually take the
 * action, so the queue cannot claim something was done that was not.
 */
export async function setReportStatus(messageId: string, status: string): Promise<ModerationResult> {
  const { userId } = await requireRole(STAFF_ROLES);
  if (typeof messageId !== "string" || !UUID_PATTERN.test(messageId)) {
    return { ok: false, message: "That message is no longer in the room." };
  }
  if (status !== "reviewed" && status !== "dismissed") {
    return { ok: false, message: "Unknown action." };
  }

  const supabase = createServerSupabaseClient();
  await resolveReportsFor(supabase, messageId, status, userId);
  revalidatePath("/app/admin/community");
  revalidatePath("/app", "layout");
  return { ok: true };
}

/**
 * Delete the reported message AND close its reports in one action, because
 * they are one decision. Staff only, re-checked here AND again inside
 * deleteMessage() - which stays the single implementation of what "delete"
 * means (soft delete, body nulled), so this can never drift from the Delete
 * button in the room.
 */
export async function deleteReportedMessage(messageId: string): Promise<ModerationResult> {
  const { userId } = await requireRole(STAFF_ROLES);
  if (typeof messageId !== "string" || !UUID_PATTERN.test(messageId)) {
    return { ok: false, message: "That message is no longer in the room." };
  }

  // deleteMessage hands back a result now instead of throwing. Looked at, not
  // discarded: an ignored failure would close the report and turn the card
  // green over a delete that never happened, which is the exact lie the
  // reports-resolving change further up was made to stop.
  const deleted = await deleteMessage(messageId);
  if (!deleted.ok) return { ok: false, message: deleted.message };
  const supabase = createServerSupabaseClient();
  await resolveReportsFor(supabase, messageId, "action_taken", userId);
  revalidatePath("/app/admin/community");
  revalidatePath("/app", "layout");
  return { ok: true };
}

/**
 * Block the author of a reported message from posting, and close its reports.
 * Staff only, re-checked here.
 *
 * The students-only rule is NOT re-implemented: blockUser() below is called
 * with the id this function resolved from the message, and it enforces that
 * rule itself against a fresh read of the target's role. The check repeated
 * here exists only so staff get a readable sentence instead of a thrown error
 * - it is not the thing keeping a mentor from being silenced.
 */
export async function blockReportedAuthor(messageId: string, reason: string): Promise<ModerationResult> {
  const { userId } = await requireRole(STAFF_ROLES);
  if (typeof messageId !== "string" || !UUID_PATTERN.test(messageId)) {
    return { ok: false, message: "That message is no longer in the room." };
  }

  const supabase = createServerSupabaseClient();
  const { data: message, error } = await supabase
    .from("community_messages")
    .select("author_id")
    .eq("id", messageId)
    .maybeSingle();
  if (error) throw error;
  if (!message) return { ok: false, message: "That message is no longer in the room." };
  if (message.author_id === userId) return { ok: false, message: "You can't block yourself." };

  const { data: target } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", message.author_id)
    .maybeSingle();
  if (!target || target.role !== "student") {
    return { ok: false, message: "Only students can be blocked from Community." };
  }

  // BLOCKING THE AUTHOR DOES NOT UNSAY WHAT THEY SAID.
  //
  // This is the strongest-looking control in the queue, and it used to close
  // the report, turn the card green and clear the badge while leaving the
  // reported message sitting in the room for every student to read. Blocking
  // stops the author posting AGAIN; on its own it does nothing about the post
  // that was reported, which is the thing the moderator was looking at.
  //
  // Deleting first, and deliberately: deleteMessage also resolves the report,
  // so if the block below were to fail the message is already gone and the
  // report is closed honestly. The other order could close a report whose
  // message is still visible - exactly the state this fixes.
  const deleted = await deleteMessage(messageId);
  if (!deleted.ok) return { ok: false, message: deleted.message };
  const blocked = await blockUser(message.author_id as string, reason);
  if (!blocked.ok) {
    // Not blocked.message. The message really is gone by now, so the generic
    // "nothing was changed" sentence that wraps an unexpected failure would be
    // a false statement on the one screen the owner uses to see what happened.
    return {
      ok: false,
      message:
        "The message was deleted, but that student was not blocked. Try Block again, and if it happens twice tell your developer.",
    };
  }
  await resolveReportsFor(supabase, messageId, "action_taken", userId);
  revalidatePath("/app/admin/community");
  revalidatePath("/app", "layout");
  return { ok: true };
}

/**
 * How many messages are waiting on a moderator - the number behind the staff
 * badge in the sidebar and the mobile bar.
 *
 * Staff only, like every other read here: this is a fact about the moderation
 * queue, and a student has no business learning it. src/app/app/layout.tsx
 * calls it only when the viewer is staff, so the throw is the devtools path,
 * not a path a real page takes.
 */
export async function countOpenCommunityReports(): Promise<number> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("community_open_report_message_count");
  if (error) throw error;
  // bigint arrives as a string through PostgREST.
  return Number(data ?? 0);
}

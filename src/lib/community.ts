"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { requireRole } from "@/lib/require-role";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import {
  COMMUNITY_BLOCKED_MESSAGE,
  COMMUNITY_MAX_MESSAGE_LENGTH,
  COMMUNITY_RATE_LIMIT_SECONDS,
} from "@/lib/community-constants";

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
  // filter expression. Anything else is refused rather than passed on.
  if (!Number.isFinite(Date.parse(afterIso))) throw new Error("Bad cursor.");
  const supabase = createServerSupabaseClient();

  const { data, error } = await supabase
    .from("community_messages")
    .select("id, author_id, body, created_at, deleted_at")
    .gt("created_at", new Date(afterIso).toISOString())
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
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, name, role")
    .in("id", authorIds);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));

  // Read counts for the viewer's own messages only (spec: "the sender can
  // see 'Read by 3'").
  //
  // A failure here is swallowed, as it was before this used an aggregate: the
  // count under a message is a nicety, and a room that refuses to render
  // because one optional number could not be fetched is far worse than a room
  // that shows no counts. getReadCounts() below is the opposite - it exists
  // only to fetch counts, so there it is an error worth reporting.
  const myIds = rows.filter((m) => m.author_id === userId).map((m) => m.id as string);
  const readCounts: Record<string, number> =
    myIds.length > 0 ? await readCountsFor(supabase, myIds).catch(() => ({})) : {};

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
export async function deleteMessage(messageId: string): Promise<void> {
  const { userId } = await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("community_messages")
    .update({ deleted_at: new Date().toISOString(), deleted_by: userId, body: null })
    .eq("id", messageId);
  if (error) throw error;
  revalidatePath("/app/community");
  revalidatePath("/app/admin/community");
}

// Batched on purpose - CommunityChat.tsx calls this once with every
// currently-loaded, not-mine, not-yet-read message id (on mount, whenever
// the loaded list changes, and on a periodic interval as a backstop), never
// once per message.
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
export async function blockUser(targetUserId: string, reason: string): Promise<void> {
  const { userId } = await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const { data: target, error: tErr } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", targetUserId)
    .maybeSingle();
  if (tErr) throw tErr;
  if (!target || target.role !== "student") {
    throw new Error("Only students can be blocked from Community.");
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

export async function unblockUser(targetUserId: string): Promise<void> {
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
export async function getCommunityAdminSummary(): Promise<{ totalMessages: number; blockedCount: number }> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const [{ count: totalMessages, error: mErr }, { count: blockedCount, error: bErr }] = await Promise.all([
    supabase.from("community_messages").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("community_blocks").select("user_id", { count: "exact", head: true }),
  ]);
  if (mErr) throw mErr;
  if (bErr) throw bErr;

  return { totalMessages: totalMessages ?? 0, blockedCount: blockedCount ?? 0 };
}

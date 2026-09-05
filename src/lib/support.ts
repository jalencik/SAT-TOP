"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { SUPPORT_TOPICS } from "@/lib/support-topics";
import { requireRole } from "@/lib/require-role";
import { ROLE_LABELS, type Role } from "@/lib/roles";

// Every staff role shares one inbox - the topics students pick from
// (available courses, lesson quality, website feedback, free consultation)
// don't split by subject, so there is nothing to route a Math Mentor's
// thread away from an English Mentor's. All four can see and reply to any
// thread; only Developer/Owner get the rest of the admin panel.
const STAFF_ROLES: Role[] = ["developer", "owner", "math_mentor", "english_mentor"];

// Neither the code nor the table put any bound on a support message: no
// length cap, no spacing between posts. Community has both (see
// community-constants.ts and community_claim_post_slot); these are the same
// two guards for the private inbox. 4,000 characters is a long letter;
// three seconds between posts is imperceptible to a person and fatal to a
// loop. Checked in code here - a DB constraint would be the belt to this
// suspender and is queued as a migration.
const MAX_SUPPORT_MESSAGE_CHARS = 4000;
const SUPPORT_POST_SPACING_MS = 3000;

function checkMessageLength(body: string): void {
  if (body.length > MAX_SUPPORT_MESSAGE_CHARS) {
    throw new Error(`Messages are limited to ${MAX_SUPPORT_MESSAGE_CHARS.toLocaleString("en-US")} characters.`);
  }
}

async function checkPostSpacing(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string
): Promise<void> {
  const since = new Date(Date.now() - SUPPORT_POST_SPACING_MS).toISOString();
  const { count, error } = await supabase
    .from("support_messages")
    .select("id", { count: "exact", head: true })
    .eq("author_id", userId)
    .gt("created_at", since);
  if (error) throw error;
  if ((count ?? 0) > 0) throw new Error("You're sending messages too fast. Wait a few seconds and try again.");
}

export type SupportMessage = {
  id: string;
  body: string;
  fromAdmin: boolean;
  // Who actually sent it, e.g. "Math Mentor" - null for the student's own
  // messages, which the thread view labels "You" instead.
  senderRoleLabel: string | null;
  createdAt: string;
  // Already written on every row (see replyToThread/getThreadMessages
  // below) but never returned to a caller until now - lets a staff reply
  // show a "Seen" mark once the student has actually opened the thread.
  readByUser: boolean;
};

export type SupportThread = {
  id: string;
  topic: string;
  status: "open" | "closed";
  lastMessageAt: string;
  createdAt: string;
};

export async function startThread(topic: string, body: string): Promise<{ threadId: string }> {
  const userId = await getCurrentUserId();
  const trimmed = body.trim();
  if (!trimmed) throw new Error("Write a message first.");
  // topic comes from the client, so it is checked against the real list rather
  // than written straight into the admin inbox.
  if (!(SUPPORT_TOPICS as readonly string[]).includes(topic)) {
    throw new Error("Pick one of the listed topics.");
  }
  checkMessageLength(trimmed);
  const supabase = createServerSupabaseClient();
  await checkPostSpacing(supabase, userId);

  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    .insert({ user_id: userId, topic })
    .select("id")
    .single();
  if (tErr) throw tErr;

  const { error: mErr } = await supabase
    .from("support_messages")
    .insert({ thread_id: thread.id, author_id: userId, from_admin: false, body: trimmed, read_by_user: true });
  if (mErr) throw mErr;

  revalidatePath("/app/messages");
  return { threadId: thread.id };
}

export async function replyToThread(threadId: string, body: string): Promise<void> {
  const userId = await getCurrentUserId();
  const trimmed = body.trim();
  if (!trimmed) return;
  checkMessageLength(trimmed);
  const supabase = createServerSupabaseClient();
  await checkPostSpacing(supabase, userId);

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  const isStaff = STAFF_ROLES.includes(profile?.role as Role);

  // A student may only post into their own thread; staff may post anywhere.
  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    .select("id, user_id")
    .eq("id", threadId)
    .maybeSingle();
  if (tErr) throw tErr;
  if (!thread) throw new Error("Conversation not found");
  if (!isStaff && thread.user_id !== userId) throw new Error("Conversation not found");

  // from_admin predates the mentor roles and is now shorthand for "posted by
  // staff, not the student" - renaming the column would touch every reader
  // of support_messages for no behavioural change.
  const { error } = await supabase.from("support_messages").insert({
    thread_id: threadId,
    author_id: userId,
    from_admin: isStaff,
    body: trimmed,
    read_by_user: !isStaff,
  });
  if (error) throw error;

  await supabase
    .from("support_threads")
    .update({ last_message_at: new Date().toISOString(), status: "open" })
    .eq("id", threadId);

  revalidatePath("/app/messages");
  revalidatePath("/app/admin/messages");
}

export async function listMyThreads(): Promise<SupportThread[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("support_threads")
    .select("id, topic, status, last_message_at, created_at")
    .eq("user_id", userId)
    .order("last_message_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((t) => ({
    id: t.id,
    topic: t.topic,
    status: t.status,
    lastMessageAt: t.last_message_at,
    createdAt: t.created_at,
  }));
}

export async function getThreadMessages(threadId: string): Promise<SupportMessage[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  const isStaff = STAFF_ROLES.includes(profile?.role as Role);
  const { data: thread } = await supabase
    .from("support_threads")
    .select("user_id")
    .eq("id", threadId)
    .maybeSingle();
  if (!thread) return [];
  if (!isStaff && thread.user_id !== userId) return [];

  const { data, error } = await supabase
    .from("support_messages")
    .select("id, body, from_admin, author_id, created_at, read_by_user")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  if (!isStaff) {
    await supabase
      .from("support_messages")
      .update({ read_by_user: true })
      .eq("thread_id", threadId)
      .eq("from_admin", true);
  }

  // One extra query, not a join, so the read path stays a plain PostgREST
  // select - resolving which staff role sent each message needs their
  // current role, and there are at most a handful of distinct senders in a
  // support thread.
  const staffAuthorIds = [...new Set((data ?? []).filter((m) => m.from_admin).map((m) => m.author_id as string))];
  const { data: staffProfiles } =
    staffAuthorIds.length > 0
      ? await supabase.from("profiles").select("id, role").in("id", staffAuthorIds)
      : { data: [] as { id: string; role: Role }[] };
  const roleById = new Map((staffProfiles ?? []).map((p) => [p.id, p.role as Role]));

  return (data ?? []).map((m) => ({
    id: m.id,
    body: m.body,
    fromAdmin: m.from_admin,
    senderRoleLabel: m.from_admin ? ROLE_LABELS[roleById.get(m.author_id as string) ?? "owner"] : null,
    createdAt: m.created_at,
    readByUser: m.read_by_user,
  }));
}

export async function countUnreadForUser(): Promise<number> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data: threads } = await supabase.from("support_threads").select("id").eq("user_id", userId);
  const ids = (threads ?? []).map((t) => t.id as string);
  if (ids.length === 0) return 0;
  const { count, error } = await supabase
    .from("support_messages")
    .select("id", { count: "exact", head: true })
    .in("thread_id", ids)
    .eq("from_admin", true)
    .eq("read_by_user", false);
  if (error) throw error;
  return count ?? 0;
}

export type AdminThread = SupportThread & {
  studentName: string | null;
  studentEmail: string;
  lastMessage: string;
};

export async function listAllThreads(): Promise<AdminThread[]> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  const { data: threads, error } = await supabase
    .from("support_threads")
    .select("id, user_id, topic, status, last_message_at, created_at")
    .order("last_message_at", { ascending: false });
  if (error) throw error;
  if (!threads || threads.length === 0) return [];

  const userIds = [...new Set(threads.map((t) => t.user_id as string))];
  const { data: profiles } = await supabase.from("profiles").select("id, name, email").in("id", userIds);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  const { data: messages } = await supabase
    .from("support_messages")
    .select("thread_id, body, created_at")
    .in(
      "thread_id",
      threads.map((t) => t.id)
    )
    .order("created_at", { ascending: false });
  const latest = new Map<string, string>();
  for (const m of messages ?? []) {
    if (!latest.has(m.thread_id as string)) latest.set(m.thread_id as string, m.body as string);
  }

  return threads.map((t) => {
    const profile = byId.get(t.user_id as string);
    return {
      id: t.id,
      topic: t.topic,
      status: t.status,
      lastMessageAt: t.last_message_at,
      createdAt: t.created_at,
      studentName: profile?.name ?? null,
      studentEmail: profile?.email ?? "unknown",
      lastMessage: latest.get(t.id as string) ?? "",
    };
  });
}

export async function setThreadStatus(threadId: string, status: "open" | "closed"): Promise<void> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("support_threads").update({ status }).eq("id", threadId);
  if (error) throw error;
  revalidatePath("/app/admin/messages");
}

// Called on every load of the admin thread-detail page, including the
// router.refresh() a staff reply already triggers - so a thread staff just
// personally answered is immediately marked read too, without replyToThread
// itself needing to know about this column.
export async function markThreadReadByStaff(threadId: string): Promise<void> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("support_threads")
    .update({ last_read_by_staff_at: new Date().toISOString() })
    .eq("id", threadId);
  if (error) throw error;
}

// Real unread count, not the open/closed proxy the admin dashboard used to
// show: a thread counts as unread once its last message lands after the
// last time any staff member opened it (or no staff member ever has).
export async function countUnreadThreadsForStaff(): Promise<number> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("support_threads")
    .select("last_message_at, last_read_by_staff_at");
  if (error) throw error;
  return (data ?? []).filter(
    (t) => !t.last_read_by_staff_at || new Date(t.last_message_at) > new Date(t.last_read_by_staff_at)
  ).length;
}

"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { SUPPORT_TOPICS } from "@/lib/support-topics";

export type SupportMessage = {
  id: string;
  body: string;
  fromAdmin: boolean;
  createdAt: string;
};

export type SupportThread = {
  id: string;
  topic: string;
  status: "open" | "closed";
  lastMessageAt: string;
  createdAt: string;
};

async function requireAdmin(): Promise<string> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (error) throw error;
  if (data?.role !== "admin") throw new Error("Admin access required");
  return userId;
}

export async function startThread(topic: string, body: string): Promise<{ threadId: string }> {
  const userId = await getCurrentUserId();
  const trimmed = body.trim();
  if (!trimmed) throw new Error("Write a message first.");
  // topic comes from the client, so it is checked against the real list rather
  // than written straight into the admin inbox.
  if (!(SUPPORT_TOPICS as readonly string[]).includes(topic)) {
    throw new Error("Pick one of the listed topics.");
  }
  const supabase = createServerSupabaseClient();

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
  const supabase = createServerSupabaseClient();

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  const isAdmin = profile?.role === "admin";

  // A student may only post into their own thread; an admin may post anywhere.
  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    .select("id, user_id")
    .eq("id", threadId)
    .maybeSingle();
  if (tErr) throw tErr;
  if (!thread) throw new Error("Conversation not found");
  if (!isAdmin && thread.user_id !== userId) throw new Error("Conversation not found");

  const { error } = await supabase.from("support_messages").insert({
    thread_id: threadId,
    author_id: userId,
    from_admin: isAdmin,
    body: trimmed,
    read_by_user: !isAdmin,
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
  const { data: thread } = await supabase
    .from("support_threads")
    .select("user_id")
    .eq("id", threadId)
    .maybeSingle();
  if (!thread) return [];
  if (profile?.role !== "admin" && thread.user_id !== userId) return [];

  const { data, error } = await supabase
    .from("support_messages")
    .select("id, body, from_admin, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  if (profile?.role !== "admin") {
    await supabase
      .from("support_messages")
      .update({ read_by_user: true })
      .eq("thread_id", threadId)
      .eq("from_admin", true);
  }

  return (data ?? []).map((m) => ({
    id: m.id,
    body: m.body,
    fromAdmin: m.from_admin,
    createdAt: m.created_at,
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
  await requireAdmin();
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
  await requireAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("support_threads").update({ status }).eq("id", threadId);
  if (error) throw error;
  revalidatePath("/app/admin/messages");
}

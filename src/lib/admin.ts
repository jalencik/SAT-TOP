"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";

// Every action here is reachable directly as a server-action endpoint, not
// just through the /app/admin layout's page guard - so each one re-checks
// the role itself instead of trusting the caller came through admin UI.
async function requireAdmin(): Promise<string> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (error) throw error;
  if (data?.role !== "admin") throw new Error("Admin access required");
  return userId;
}

export type AdminAccount = {
  id: string;
  email: string;
  name: string | null;
  role: "member" | "admin";
  createdAt: string;
};

export async function listAccounts(): Promise<AdminAccount[]> {
  await requireAdmin();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, name, role, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((p) => ({
    id: p.id,
    email: p.email,
    name: p.name,
    role: p.role,
    createdAt: p.created_at,
  }));
}

export async function setAccountRole(userId: string, role: "member" | "admin"): Promise<void> {
  const adminId = await requireAdmin();
  if (userId === adminId && role === "member") {
    throw new Error("You can't revoke your own admin access.");
  }
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("profiles")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) throw error;
  revalidatePath("/app/admin/accounts");
}

export type BugReportUrgency = "urgent" | "important" | "annoying";
export type BugReportStatus = "open" | "resolved";

export type AdminBugReport = {
  id: string;
  reporterEmail: string;
  reporterName: string | null;
  description: string;
  urgency: BugReportUrgency;
  attachmentUrl: string | null;
  status: BugReportStatus;
  createdAt: string;
};

export async function listBugReports(): Promise<AdminBugReport[]> {
  await requireAdmin();
  const supabase = createServerSupabaseClient();
  const { data: reports, error } = await supabase
    .from("bug_reports")
    .select("id, user_id, description, urgency, attachment_url, status, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;

  const userIds = [...new Set((reports ?? []).map((r) => r.user_id as string))];
  const { data: profiles, error: pErr } =
    userIds.length > 0
      ? await supabase.from("profiles").select("id, email, name").in("id", userIds)
      : { data: [] as { id: string; email: string; name: string | null }[], error: null };
  if (pErr) throw pErr;
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (reports ?? []).map((r) => {
    const reporter = byId.get(r.user_id as string);
    return {
      id: r.id,
      reporterEmail: reporter?.email ?? "unknown",
      reporterName: reporter?.name ?? null,
      description: r.description,
      urgency: r.urgency,
      attachmentUrl: r.attachment_url,
      status: r.status,
      createdAt: r.created_at,
    };
  });
}

export async function setBugReportStatus(id: string, status: BugReportStatus): Promise<void> {
  await requireAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("bug_reports").update({ status }).eq("id", id);
  if (error) throw error;
  revalidatePath("/app/admin/bug-reports");
}

"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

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
  examDate: string | null;
  answered: number;
  correct: number;
  accuracyPercent: number | null;
  lastActiveAt: string | null;
};

export async function listAccounts(): Promise<AdminAccount[]> {
  await requireAdmin();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, name, role, created_at, exam_date")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const profiles = data ?? [];
  if (profiles.length === 0) return [];

  // One pass over every attempt, folded per user - cheaper and simpler than a
  // per-student query, and paginated because this table grows without bound.
  const attempts = await fetchAllRows<{
    user_id: string;
    is_correct: boolean | null;
    answered_at: string | null;
  }>((from, to) =>
    supabase.from("question_attempts").select("user_id, is_correct, answered_at").range(from, to)
  );

  const stats = new Map<string, { answered: number; correct: number; lastActiveAt: string | null }>();
  for (const a of attempts) {
    if (!a.answered_at) continue;
    const row = stats.get(a.user_id) ?? { answered: 0, correct: 0, lastActiveAt: null };
    row.answered++;
    if (a.is_correct) row.correct++;
    if (!row.lastActiveAt || a.answered_at > row.lastActiveAt) row.lastActiveAt = a.answered_at;
    stats.set(a.user_id, row);
  }

  return profiles.map((p) => {
    const s = stats.get(p.id) ?? { answered: 0, correct: 0, lastActiveAt: null };
    return {
      id: p.id,
      email: p.email,
      name: p.name,
      role: p.role,
      createdAt: p.created_at,
      examDate: p.exam_date,
      answered: s.answered,
      correct: s.correct,
      accuracyPercent: s.answered === 0 ? null : Math.round((s.correct / s.answered) * 100),
      lastActiveAt: s.lastActiveAt,
    };
  });
}

// Admins can correct a student's display name and target exam date from the
// panel - the two fields students most often get wrong at signup.
export async function updateAccountDetails(
  userId: string,
  details: { name: string | null; examDate: string | null }
): Promise<void> {
  await requireAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      name: details.name?.trim() || null,
      exam_date: details.examDate || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (error) throw error;
  revalidatePath("/app/admin/accounts");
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

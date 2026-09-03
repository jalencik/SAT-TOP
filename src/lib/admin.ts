"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { requireStaffAdmin } from "@/lib/require-admin";
import { requireRole } from "@/lib/require-role";
import { isAdminLevel, type Role } from "@/lib/roles";

// The same set requireStaffAdmin() allows. Spelled out here because
// updateAccountDetails needs the caller's ROLE, not just their id, and
// requireStaffAdmin returns only the id.
const STAFF_ADMIN_ROLES: Role[] = ["developer", "owner", "math_mentor", "english_mentor"];

// Every action here is reachable directly as a server-action endpoint, not
// just through the /app/admin layout's page guard - so each one re-checks the
// role itself instead of trusting the caller came through admin UI. The check
// lives in @/lib/require-admin because it cannot be exported from a
// "use server" file without becoming an endpoint of its own.
//
// Accounts and bug reports are staff-wide (requireStaffAdmin: Developer,
// Owner, Math Mentor, English Mentor) - only setAccountRole below stays
// Developer-only via requireRole directly, because assigning roles is the
// one thing not even Owner gets.

export type AdminAccount = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  createdAt: string;
  examDate: string | null;
  answered: number;
  correct: number;
  accuracyPercent: number | null;
  lastActiveAt: string | null;
};

export async function listAccounts(): Promise<AdminAccount[]> {
  await requireStaffAdmin();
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
  // The .order("id") is required, not cosmetic: fetchAllRows pages with
  // .range(), which is OFFSET/LIMIT, and OFFSET without an ORDER BY has no
  // defined row order in Postgres - a row can be returned on two pages while
  // another is never returned at all, which here would silently inflate one
  // student's answered/correct counts and drop another's. id is the primary
  // key, so it is unique across every user's rows and the paging is stable.
  const attempts = await fetchAllRows<{
    user_id: string;
    is_correct: boolean | null;
    answered_at: string | null;
  }>((from, to) =>
    supabase.from("question_attempts").select("user_id, is_correct, answered_at").order("id").range(from, to)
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

// Staff can correct a student's display name and target exam date from the
// panel - the two fields students most often get wrong at signup. Not role
// assignment, not the landing page, not course content, so mentors get this
// too (requireStaffAdmin) even though the accounts page hides the role
// dropdown from them (canEditRole in accounts/page.tsx).
export async function updateAccountDetails(
  userId: string,
  details: { name: string | null; examDate: string | null }
): Promise<void> {
  const { role: callerRole } = await requireRole(STAFF_ADMIN_ROLES);
  const supabase = createServerSupabaseClient();

  // Whose row is being edited matters, not just who is asking.
  //
  // requireStaffAdmin() alone let either mentor pass, and userId comes
  // straight from the argument - so a mentor could call this with a
  // DEVELOPER's id (visible to them in listAccounts, on a page they can
  // already open) and rewrite that person's display name and exam date. No
  // privilege is gained by it, but defacing a staff row is not something the
  // "correct a student's typo" feature is for.
  //
  // Mirrors the target check community.ts blockUser already does: read the
  // target's role first, and let a mentor touch students only. Developer and
  // owner keep the full reach they had - they are the roles that legitimately
  // administer staff.
  if (!isAdminLevel(callerRole)) {
    const { data: target, error: targetErr } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (targetErr) throw targetErr;
    if (!target || target.role !== "student") {
      throw new Error("Mentors can only edit student accounts.");
    }
  }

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

// Rank changes are Developer-only. Not Owner, not either mentor - the
// person who owns the app decided that ("owner gets everything except
// assigning roles"), so nobody the accounts table can promote to Owner can
// ever grant itself or anyone else more access than the Developer gave it
// in the first place.
export async function setAccountRole(userId: string, role: Role): Promise<void> {
  const { userId: developerId } = await requireRole(["developer"]);
  if (userId === developerId && role !== "developer") {
    throw new Error("You can't revoke your own developer access.");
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
  await requireStaffAdmin();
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

  // Attachments live in a private bucket, so what is stored is an object key,
  // not a URL. Admins get a link that expires; a screenshot of a student's
  // screen should not sit on a permanent public address. Rows created before
  // the bucket was locked down still hold a full URL - those are passed
  // through unchanged so old reports keep working.
  const signedByPath = new Map<string, string>();
  const keys = (reports ?? [])
    .map((r) => r.attachment_url as string | null)
    .filter((v): v is string => !!v && !v.startsWith("http"));
  if (keys.length > 0) {
    const { data: signed } = await supabase.storage
      .from("bug-report-attachments")
      .createSignedUrls(keys, 60 * 60);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedByPath.set(item.path, item.signedUrl);
    }
  }

  return (reports ?? []).map((r) => {
    const reporter = byId.get(r.user_id as string);
    const stored = r.attachment_url as string | null;
    return {
      id: r.id,
      reporterEmail: reporter?.email ?? "unknown",
      reporterName: reporter?.name ?? null,
      description: r.description,
      urgency: r.urgency,
      attachmentUrl: stored ? (signedByPath.get(stored) ?? stored) : null,
      status: r.status,
      createdAt: r.created_at,
    };
  });
}

export async function setBugReportStatus(id: string, status: BugReportStatus): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("bug_reports").update({ status }).eq("id", id);
  if (error) throw error;
  revalidatePath("/app/admin/bug-reports");
}

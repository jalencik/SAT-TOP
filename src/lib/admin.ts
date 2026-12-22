"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";
import { requireRole } from "@/lib/require-role";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { isAdminLevel, type Role } from "@/lib/roles";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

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

export type AccountsPage = {
  accounts: AdminAccount[];
  // Matching profiles across every page, for "showing 1-50 of 9,812".
  total: number;
  page: number;
  pageSize: number;
  query: string;
};

// Not exported: a "use server" module may only export async functions (the
// build refuses anything else). The page reads pageSize off the result.
const ACCOUNTS_PAGE_SIZE = 50;

// One page of the roster, with per-student totals for THAT page only.
//
// This used to fetch every profile (which Supabase silently caps at 1,000
// rows, so the roster would have simply stopped at the thousandth student)
// and then page through EVERY attempt row in the database to fold totals in
// JavaScript - on each load of the accounts page. Fine at 24 students; a
// full-table read of a million rows at 10,000. Now: one page of profiles with
// an exact count, and one GROUP BY (admin_account_stats, migration
// 20260905120000) over just those students' attempts, on the user_id index.
export async function listAccounts(options?: { page?: number; query?: string }): Promise<AccountsPage> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();

  const page = Math.max(1, Math.floor(Number(options?.page) || 1));
  const query = (options?.query ?? "").trim().slice(0, 100);
  const from = (page - 1) * ACCOUNTS_PAGE_SIZE;

  let request = supabase
    .from("profiles")
    .select("id, email, name, role, created_at, exam_date", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + ACCOUNTS_PAGE_SIZE - 1);
  if (query) {
    // The search term is interpolated into a PostgREST filter string, so the
    // characters that actually have meaning there are removed. The set used to
    // include `.` and `_`, which is what stopped this box finding anybody by
    // email - and email is the only thing that reliably identifies a student,
    // because 9 of 24 profiles have no name at all.
    //
    // Searching "aziz.karimov@gmail.com" became "aziz karimov gmail com" and
    // matched nothing. So the one search on the accounts screen could not find
    // the one field every account definitely has.
    //
    // Why each is safe to keep:
    //   .  PostgREST splits `column.operator.value` on the FIRST two dots only,
    //      so any dot inside the value is ordinary text.
    //   _  is a single-character LIKE wildcard, so it matches slightly more
    //      than typed - including the literal underscore. For a staff search
    //      box that is a wider net, not a wrong one.
    // What still goes: % (multi-character wildcard), , ( ) which end or nest
    // the or=(...) list, and the backslash.
    const safe = query.replace(/[%,()\\]/g, " ").replace(/\s+/g, " ").trim();
    if (safe) request = request.or(`email.ilike.%${safe}%,name.ilike.%${safe}%`);
  }
  const { data, error, count } = await request;
  if (error) throw error;
  const profiles = data ?? [];
  const total = count ?? profiles.length;
  if (profiles.length === 0) return { accounts: [], total, page, pageSize: ACCOUNTS_PAGE_SIZE, query };

  const { data: statRows, error: statError } = await supabase.rpc("admin_account_stats", {
    p_user_ids: profiles.map((p) => p.id),
  });
  if (statError) throw statError;

  const stats = new Map<string, { answered: number; correct: number; lastActiveAt: string | null }>();
  for (const row of (statRows ?? []) as {
    user_id: string;
    answered: number | string;
    correct: number | string;
    last_active_at: string | null;
  }[]) {
    // bigint arrives as a string through PostgREST.
    stats.set(row.user_id, {
      answered: Number(row.answered),
      correct: Number(row.correct),
      lastActiveAt: row.last_active_at,
    });
  }

  const accounts = profiles.map((p) => {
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

  return { accounts, total, page, pageSize: ACCOUNTS_PAGE_SIZE, query };
}

// The three numbers at the top of the accounts page (and on the admin home),
// counted in SQL by admin_accounts_summary rather than by fetching every
// profile row - see listAccounts for why that stopped being an option.
export async function getAccountsSummary(): Promise<{ registered: number; staff: number; active: number }> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("admin_accounts_summary");
  if (error) throw error;
  const row = ((data ?? []) as { registered: number | string; staff: number | string; active: number | string }[])[0];
  return {
    registered: Number(row?.registered ?? 0),
    staff: Number(row?.staff ?? 0),
    active: Number(row?.active ?? 0),
  };
}

// Staff can correct a student's display name and target exam date from the
// panel - the two fields students most often get wrong at signup. Not role
// assignment, not the landing page, not course content, so mentors get this
// too (requireStaffAdmin) even though the accounts page hides the role
// dropdown from them (canEditRole in accounts/page.tsx).
// RETURNED, NOT THROWN. Next strips a thrown server-action message in
// production and replaces it with generic framework text, so a mentor editing
// a mentor saw "An error occurred in the Server Components render" instead of
// "Mentors can only edit student accounts." This module diagnosed that class
// itself in admin-result.ts and then never used the cure; these two actions
// are the only refusals here a staff member can actually reach through the UI.
export async function updateAccountDetails(
  userId: string,
  details: { name: string | null; examDate: string | null }
): Promise<AdminResult> {
  return runAdminAction(() => updateAccountDetailsImpl(userId, details));
}

async function updateAccountDetailsImpl(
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
      throw new AdminRefusal("Mentors can only edit student accounts.");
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
export async function setAccountRole(userId: string, role: Role): Promise<AdminResult> {
  return runAdminAction(() => setAccountRoleImpl(userId, role));
}

async function setAccountRoleImpl(userId: string, role: Role): Promise<void> {
  const { userId: developerId } = await requireRole(["developer"]);
  if (userId === developerId && role !== "developer") {
    throw new AdminRefusal("You can't revoke your own developer access.");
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
  // PAGED, because this screen is the owner's entire diagnostic surface.
  //
  // PostgREST caps an unbounded select at 1000 rows and reports no error, so
  // the 1001st report onwards simply would not exist as far as this screen is
  // concerned. Ordered created_at DESC the rows lost are the OLDEST - the
  // direction that hides an unresolved report rather than a fresh one. The
  // number on the admin home is counted in Postgres, so it would still be
  // right, and this list would be short of it without saying why.
  //
  // The id tiebreak is load-bearing, not decoration: .range() pages a SORT,
  // not a snapshot, so two reports created in the same millisecond have an
  // undefined order between one page request and the next, and a row can come
  // back twice or never. The primary key breaks every tie.
  type ReportRow = {
    id: string;
    user_id: string;
    description: string;
    urgency: BugReportUrgency;
    attachment_url: string | null;
    status: BugReportStatus;
    created_at: string;
  };
  const reports = await fetchAllRows<ReportRow>((from, to) =>
    supabase
      .from("bug_reports")
      .select("id, user_id, description, urgency, attachment_url, status, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to)
  );

  const userIds = [...new Set(reports.map((r) => r.user_id))];
  // Same cap, same silence. Losing rows here would blank the reporter's name
  // rather than the report, which reads on screen as a report from nobody.
  const profiles =
    userIds.length > 0
      ? await fetchAllRows<{ id: string; email: string; name: string | null }>((from, to) =>
          supabase
            .from("profiles")
            .select("id, email, name")
            .in("id", userIds)
            .order("id")
            .range(from, to)
        )
      : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));

  // Attachments live in a private bucket, so what is stored is an object key,
  // not a URL. Admins get a link that expires; a screenshot of a student's
  // screen should not sit on a permanent public address. Rows created before
  // the bucket was locked down still hold a full URL - those are passed
  // through unchanged so old reports keep working.
  const signedByPath = new Map<string, string>();
  const keys = reports
    .map((r) => r.attachment_url)
    .filter((v): v is string => !!v && !v.startsWith("http"));
  if (keys.length > 0) {
    const { data: signed } = await supabase.storage
      .from("bug-report-attachments")
      .createSignedUrls(keys, 60 * 60);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) signedByPath.set(item.path, item.signedUrl);
    }
  }

  return reports.map((r) => {
    const reporter = byId.get(r.user_id);
    const stored = r.attachment_url;
    return {
      id: r.id,
      reporterEmail: reporter?.email ?? "unknown",
      reporterName: reporter?.name || null,
      description: r.description,
      urgency: r.urgency,
      attachmentUrl: stored ? (signedByPath.get(stored) ?? stored) : null,
      status: r.status,
      createdAt: r.created_at,
    };
  });
}

// The bug-reports screen is the owner's whole diagnostic surface, so this is
// one of the controls he taps on his worst days - and until now it was one of
// the four left throwing. See src/lib/admin-result.ts: a thrown message is
// deleted on its way out of a server action in production, so being refused
// here looked identical to the panel being broken.
export async function setBugReportStatus(id: string, status: BugReportStatus): Promise<AdminResult> {
  return runAdminAction(() => setBugReportStatusImpl(id, status));
}

async function setBugReportStatusImpl(id: string, status: BugReportStatus): Promise<void> {
  await requireStaffAdmin();
  // The status arrives from the browser and this export is a public endpoint,
  // so it is narrowed to the two values the column allows rather than passed
  // through - the same reason community.ts's setReportStatus narrows its own.
  // Raw, an unknown value came back as a Postgres check-constraint message.
  if (status !== "open" && status !== "resolved") throw new AdminRefusal("Unknown status.");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("bug_reports").update({ status }).eq("id", id);
  if (error) throw error;
  revalidatePath("/app/admin/bug-reports");
}

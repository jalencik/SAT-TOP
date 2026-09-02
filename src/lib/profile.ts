"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import type { Role } from "@/lib/roles";

// How the student wants OFFICIAL EXAM FIGURES drawn - graphs, diagrams,
// tables of data. Nothing to do with the site theme (ThemeToggle /
// <html data-theme>), which is why it is a second column rather than a mode
// of the first: a student can want a dark app and white figures, or the
// reverse, and plenty do.
//
// "light" is the default and means the figure sits on the white card it ships
// on. "dark" flips it. It is a STUDENT-SET preference and never automatic:
// the flip is an inversion, and inverting a scatterplot moves its colours, so
// nobody but the student gets to decide that trade (see globals.css,
// "STUDENT-CHOSEN DARK FIGURES").
export type FigureTheme = "light" | "dark";

export type Profile = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: Role;
  examDate: string | null;
  targetScore: number | null;
  figureTheme: FigureTheme;
};

function parseEmailList(envVar: string | undefined): string[] {
  return (envVar ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

// No Clerk webhook to configure: every /app request upserts the signed-in
// user's profile row from their current Clerk data.
//
// Two env vars bootstrap roles, checked in this order. Their NAMES predate
// the Developer/Owner split and were deliberately left alone rather than
// renamed - renaming would mean adding a new var to every worktree's
// .env.local and to Netlify's production env before the next deploy, for a
// purely cosmetic gain:
//   OWNER_EMAILS  grants "developer" (not the "owner" role - see roles.ts).
//                 Re-asserted on EVERY sync, not just the first. Developer
//                 is the one role the site owner - who cannot read code or
//                 debug - must never be able to lock themselves out of by a
//                 mis-click in the admin panel. To actually change who owns
//                 the app, edit this env var (locally and on Netlify); the
//                 admin accounts table cannot override it.
//   ADMIN_EMAILS  grants "owner" (the second tier: full panel minus
//                 assigning roles) on the first sync only, same timing as
//                 before. After that, role changes only happen through the
//                 admin accounts table, gated to Developer only.
export async function syncCurrentProfile(): Promise<Profile> {
  // auth() verifies the session token locally - no network. currentUser()
  // fetches the profile from Clerk's API, which is a round trip on EVERY /app
  // page load. Found by hammering the app: when those calls fail, the entire
  // dashboard, profile, settings, vocabulary and messages pages returned 500,
  // because a fetch failure here throws through the whole render.
  //
  // Identity still comes from auth(); only the display fields (name, email,
  // avatar) need Clerk. Those are already mirrored into public.profiles, so a
  // Clerk blip now falls back to the stored row instead of white-screening a
  // student mid-session on bad mobile data. Nothing here weakens the gate:
  // no userId still means no profile.
  const { userId } = await auth();
  if (!userId) throw new Error("syncCurrentProfile called with no signed-in user");

  let user: Awaited<ReturnType<typeof currentUser>> = null;
  try {
    user = await currentUser();
  } catch (error) {
    console.warn("[profile] Clerk currentUser() failed; falling back to the stored row:", error);
  }

  if (!user) {
    const supabase = createServerSupabaseClient();
    const { data: stored } = await supabase
      .from("profiles")
      .select("id, email, name, avatar_url, role, exam_date, target_score, figure_theme")
      .eq("id", userId)
      .maybeSingle();
    if (stored) {
      return {
        id: stored.id,
        email: stored.email,
        name: stored.name,
        avatarUrl: stored.avatar_url,
        role: stored.role,
        examDate: stored.exam_date,
        targetScore: stored.target_score,
        figureTheme: stored.figure_theme === "dark" ? "dark" : "light",
      };
    }
    // A first-ever sign-in during a Clerk outage has nothing to fall back to.
    throw new Error("Could not load your profile. Please try again in a moment.");
  }

  const email = user.primaryEmailAddress?.emailAddress ?? "";
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || null;
  const avatarUrl = user.imageUrl ?? null;

  const supabase = createServerSupabaseClient();
  // This error is NOT discardable. A failed read returns data: null, which is
  // indistinguishable from "this user has no profile row yet" - and the role
  // computed just below then falls back to 'student' for anyone whose email is
  // not in OWNER_EMAILS/ADMIN_EMAILS. The upsert underneath WRITES that over
  // the stored role. So an owner, math_mentor or english_mentor who loads any
  // /app page during a transient Supabase blip is silently and permanently
  // demoted to student, and only a developer can put it back. (OWNER_EMAILS
  // self-heals on the next load; the two mentor roles have nothing to heal
  // from.) Failing loudly is the safe direction here - the upsert below
  // already throws on error, so a caller that genuinely cannot reach the
  // database ends up in the same place either way, just without corrupting a
  // role on the way there.
  const { data: existing, error: existingError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (existingError) throw existingError;

  const ownerEmails = parseEmailList(process.env.OWNER_EMAILS);
  const adminEmails = parseEmailList(process.env.ADMIN_EMAILS);
  const lowerEmail = email.toLowerCase();
  const role: Role = ownerEmails.includes(lowerEmail)
    ? "developer"
    : (existing?.role as Role | undefined) ?? (adminEmails.includes(lowerEmail) ? "owner" : "student");

  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, email, name, avatar_url: avatarUrl, role, updated_at: new Date().toISOString() },
      { onConflict: "id" }
    )
    .select("id, email, name, avatar_url, role, exam_date, target_score, figure_theme")
    .single();
  if (error) throw error;

  return {
    id: data.id,
    email: data.email,
    name: data.name,
    avatarUrl: data.avatar_url,
    role: data.role,
    examDate: data.exam_date,
    targetScore: data.target_score,
    // The column is NOT NULL DEFAULT 'light', so this can only ever be one of
    // the two. Narrowed rather than cast because the row arrives as a plain
    // string and the rest of the app switches on this value.
    figureTheme: data.figure_theme === "dark" ? "dark" : "light",
  };
}

export type ExamDateOption = {
  examDate: string;
  label: string;
  isConfirmed: boolean;
  // Last day to register with College Board. Null when we do not know it.
  // Worth carrying next to the date: a student who misses this does not sit
  // the exam they have been preparing for, and nothing else in the app tells
  // them.
  registrationDeadline: string | null;
};

// Only future sittings are offered - a countdown to a date that has already
// passed is noise on the dashboard.
export async function listExamDates(): Promise<ExamDateOption[]> {
  const supabase = createServerSupabaseClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("sat_exam_dates")
    .select("exam_date, label, is_confirmed, registration_deadline")
    .gte("exam_date", today)
    .order("exam_date", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((d) => ({
    examDate: d.exam_date,
    label: d.label,
    isConfirmed: d.is_confirmed,
    registrationDeadline: d.registration_deadline,
  }));
}

// Student-set target SAT date, shown as a countdown on the Dashboard. Not
// tied to any real registration system - just a personal goal-post.
export async function setExamDate(examDate: string | null): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("profiles")
    .update({ exam_date: examDate, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) throw error;
  revalidatePath("/app");
  revalidatePath("/app/profile");
}

// Student-set target SAT score, shown alongside the exam-date countdown on
// the Dashboard. The 400-1600 range is also enforced by
// profiles_target_score_range (20260808150000_add_target_score_to_profiles.sql)
// - checked here too so a bad value never round-trips to the database only to
// bounce back as an opaque Postgres error.
export async function setTargetScore(targetScore: number | null): Promise<void> {
  if (targetScore !== null && (targetScore < 400 || targetScore > 1600)) {
    throw new Error("Target score must be between 400 and 1600.");
  }
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("profiles")
    .update({ target_score: targetScore, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) throw error;
  revalidatePath("/app");
  revalidatePath("/app/profile");
}

// Student-set "dark figures" preference. Stored per account, not only in the
// browser, so a student who sets it on their phone still gets it in a school
// computer lab - the students this is for are the ones who told us the white
// figure card burns at night, and asking them to find the switch again on
// every device is how a fix stops being a fix.
//
// The 'light' / 'dark' pair is also enforced by profiles_figure_theme_check
// (20260903090000_past_paper_annotations_scores_and_figure_theme.sql). Checked
// here too, the same way setTargetScore checks its range, so a bad value fails
// with a sentence instead of an opaque Postgres constraint error.
export async function setFigureTheme(figureTheme: FigureTheme): Promise<void> {
  if (figureTheme !== "light" && figureTheme !== "dark") {
    throw new Error("Figure theme must be 'light' or 'dark'.");
  }
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("profiles")
    .update({ figure_theme: figureTheme, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) throw error;
  revalidatePath("/app/settings");
}

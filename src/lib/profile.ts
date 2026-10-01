"use server";

import { cache } from "react";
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
// "dark" is the DEFAULT: the figure is drawn light-on-dark like everything
// around it. "light" is the OPT-OUT, and puts it back on the white card it
// ships on. That is the way round the owner asked for on 2026-09-10, looking
// at a Geometry question on his phone - "by default, those kind of things or
// small images background black, you know which can be changed through
// settings section, it should stay inherently black" - and it is already what
// globals.css paints (see "STUDENT-CHOSEN DARK FIGURES" and the 2026-09-10
// note inside that block).
//
// It was the other way round until then, opt-IN, because inverting a figure
// moves its colours and nobody but the student should decide that trade. That
// worry was right and has since been measured: of 110 figure images and 266
// inline SVGs in the bank, none carries a colour whose meaning the inversion
// changes (tests/question-figure-paint.test.ts holds the counts). The switch
// stays, because a student who prefers paper should have it; what changed is
// which side of it they start on.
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
  // When this account's row was first written - the student's first visit to
  // /app, or the day staff created the account for them. It is what Profile
  // prints as "Member since". It used to come from Clerk's own createdAt,
  // which cost a Clerk Backend API round trip on every Profile visit, with no
  // fallback: a Clerk blip turned the Profile tab into "Something went wrong".
  // At month granularity the two dates agree.
  createdAt: string;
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
// WRAPPED IN cache(), because this runs two or three times per render.
//
// The /app layout calls it, and so does almost every page inside that layout -
// the dashboard, Community, profile and settings each make it TWO calls, and
// every admin page makes it THREE (admin layout plus the page). Each call is at
// minimum one profiles select; on the stale path it is a select plus a Clerk
// Backend API call plus an upsert, so a stale render fired three Clerk calls
// and three writes of the same row.
//
// The comment further down already did the 10,000-student arithmetic and noted
// that "the dashboard and Community pages each made the call twice" - and the
// fix applied then was to stop calling Clerk, not to stop calling twice. This
// is the other half.
//
// cache() is per-REQUEST, so nothing is ever shared between two users; it only
// stops one render asking the same question three times. The same pattern is
// already used by src/lib/sat-topics.ts and src/app/courses/[id]/page.tsx for
// exactly this reason.
export const syncCurrentProfile = cache(async function syncCurrentProfile(): Promise<Profile> {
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

  const supabase = createServerSupabaseClient();

  // DATABASE FIRST, CLERK ONLY WHEN NEEDED.
  //
  // This used to call currentUser() - a round trip to Clerk's Backend API - on
  // EVERY /app render, for every student, and only fell back to the stored
  // row when that call failed. The 2026-09-05 launch audit did the arithmetic
  // for a 10,000-student broadcast: Clerk's production ceiling is documented
  // at 1,000 Backend API requests per 10 seconds, the dashboard and Community
  // pages each made the call twice, and Community's live refresh re-ran the
  // /app layout - and so this call - on every message posted, for every
  // viewer. A busy evening would have hit the ceiling from this one function,
  // and the students it failed were exactly the new ones, who had no stored
  // row to fall back to.
  //
  // The stored row is the mirror of what Clerk would say, so read it first.
  // Clerk is asked only when there is no row yet (first sign-in) or the mirror
  // is older than PROFILE_REFRESH_MS, which keeps a changed name or avatar
  // from going stale for long. A returning student therefore costs zero Clerk
  // calls on a normal page load. Nothing here weakens the gate: identity is
  // still auth()'s verified userId, and roles still only ever come from the
  // stored row or the env lists below.
  const { data: stored, error: storedError } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();
  // NOT discardable - see the comment above the upsert for why a swallowed
  // read error here could demote a staff role.
  if (storedError) throw storedError;

  // A placeholder row (see below) has an empty email and an epoch updated_at,
  // so it is never "fresh" and is completed on the first load Clerk answers.
  const isPlaceholder = stored !== null && stored.email === "";
  const ageMs = stored?.updated_at ? Date.now() - Date.parse(stored.updated_at) : Infinity;
  if (stored && !isPlaceholder && ageMs < PROFILE_REFRESH_MS) {
    return toProfile(stored);
  }

  // AWAITED HERE, INSIDE THE REQUEST, ON PURPOSE - including for a stale row
  // that could have been served as it is.
  //
  // Moving this refresh behind the response with Next's after() was tried and
  // reverted. Nothing could prove Netlify actually runs that deferred work, and
  // if it quietly did not, names and avatars would stop refreshing and an
  // OWNER_EMAILS address would stop being put back to developer - with no
  // error anywhere to say so. It also widened a race this path already has:
  // the upsert below writes back the role - and, when Clerk has no name, the
  // name - that was read at the top of this function, so a change a mentor
  // saves in the admin panel between that read and this write is undone.
  // Inline, that window is one Clerk call; deferred, it took in the whole
  // render and stream as well. All of that, to save one Clerk round trip per
  // student per six hours.
  let user: Awaited<ReturnType<typeof currentUser>> = null;
  try {
    user = await currentUser();
  } catch (error) {
    console.warn("[profile] Clerk currentUser() failed; falling back to the stored row:", error);
  }

  if (!user) {
    // A stale mirror is still a correct identity - serve it and try Clerk
    // again next load.
    if (stored) return toProfile(stored);

    // First-ever sign-in while Clerk's API is unreachable. This used to throw,
    // which is a "Something went wrong" screen for precisely the students a
    // launch wave brings. Their identity is already verified by auth(); what
    // is missing is display data. So provision the row with what is known
    // and let the next successful sync fill in email and name - and, because
    // the row is recognisable as a placeholder, re-run the first-time role
    // assignment then, so an ADMIN_EMAILS owner whose very first load hit an
    // outage is not stuck as a student.
    const { data: placeholder, error: placeholderError } = await supabase
      .from("profiles")
      .upsert(
        { id: userId, email: "", name: null, avatar_url: null, role: "student", updated_at: PLACEHOLDER_UPDATED_AT },
        { onConflict: "id" }
      )
      .select(PROFILE_COLUMNS)
      .single();
    if (placeholderError) throw placeholderError;
    return toProfile(placeholder);
  }

  const email = user.primaryEmailAddress?.emailAddress ?? "";
  // A stored name survives a Clerk profile that has none - the same rule the
  // role uses directly below, and for the same reason.
  //
  // This upsert runs on a schedule, so whatever it writes is the last word
  // within a few hours. A student who signed up with Google but has no
  // first/last name on their Clerk profile produces null here, and null was
  // being written straight over whatever a mentor had typed into the admin
  // accounts table. The correction survived exactly until the next sync and
  // then silently reverted, with nothing to show a staff member why - so the
  // obvious conclusion is that the admin panel does not save, and the obvious
  // response is to type it again.
  //
  // Clerk still wins whenever Clerk actually knows the name; it just no longer
  // wins by knowing nothing.
  const name =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || stored?.name || null;
  const avatarUrl = user.imageUrl ?? null;

  // The role a returning user already holds wins, always - that is how the
  // admin panel's role changes persist. The env lists only ever decide the
  // FIRST assignment: a genuinely new row, or a placeholder that never got
  // one. A failed read above would have thrown before reaching here, so
  // `stored` being null really does mean "no row", and a transient database
  // blip cannot demote an owner or a mentor to student by way of this upsert.
  const ownerEmails = parseEmailList(process.env.OWNER_EMAILS);
  const adminEmails = parseEmailList(process.env.ADMIN_EMAILS);
  const lowerEmail = email.toLowerCase();
  // A placeholder row still seeds from the env lists on first real sign-in -
  // that is what isPlaceholder is for. But it must not throw away a role an
  // admin deliberately assigned: staff can create an account row before the
  // person has ever signed in, and that row is a placeholder (email ""), so
  // the mentor or owner role set on it was reverted to "student" the moment
  // they did sign in. Anything other than "student" is a decision somebody
  // made and it survives.
  const seededRole =
    stored && (!isPlaceholder || stored.role !== "student") ? (stored.role as Role) : undefined;
  const role: Role = ownerEmails.includes(lowerEmail)
    ? "developer"
    : seededRole ?? (adminEmails.includes(lowerEmail) ? "owner" : "student");

  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, email, name, avatar_url: avatarUrl, role, updated_at: new Date().toISOString() },
      { onConflict: "id" }
    )
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw error;

  return toProfile(data);
});

// How long the stored mirror of a Clerk profile is trusted before Clerk is
// asked again. Six hours: a student who changes their name in Clerk sees it
// on the next page load after that, and a day of normal use costs a handful
// of Clerk calls instead of hundreds.
const PROFILE_REFRESH_MS = 6 * 60 * 60 * 1000;
// Stamped on a placeholder row so it is always stale and always retried.
const PLACEHOLDER_UPDATED_AT = "1970-01-01T00:00:00.000Z";

// Every read and write of the row in this file returns these columns, so the
// three paths through syncCurrentProfile cannot hand back different shapes.
// created_at is here for Profile's "Member since"; it is never written - the
// upsert leaves it alone, so it keeps the row's first-insert time.
// Not exported: a "use server" module may export async functions only.
const PROFILE_COLUMNS =
  "id, email, name, avatar_url, role, exam_date, target_score, figure_theme, updated_at, created_at";

type ProfileRow = {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  role: Role;
  exam_date: string | null;
  target_score: number | null;
  figure_theme: string | null;
  updated_at: string | null;
  created_at: string;
};

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    role: row.role,
    examDate: row.exam_date,
    targetScore: row.target_score,
    createdAt: row.created_at,
    // ABSENT MEANS DARK, and which way round this test is written is the
    // whole rule - so do not "simplify" it back.
    //
    // Only an explicit stored 'light' gives a student the white card. Null, an
    // unrecognised value, and a row read from a database whose column has not
    // been defaulted yet all resolve to dark, which is what globals.css paints
    // when no data-figure-theme attribute is on the page at all.
    //
    // The old direction - `=== "dark" ? "dark" : "light"` - is what made the
    // new default die on contact, and it did so silently. Every row still
    // carrying the old NOT NULL DEFAULT 'light' narrowed to "light" here,
    // FigureThemeToggle wrote data-figure-theme="light" onto <html> and into
    // localStorage the moment it mounted, and so one visit to the Settings
    // screen turned dark figures off for that student for ever, on every
    // screen, with nothing on screen saying anything had happened.
    //
    // Narrowed rather than cast because the row arrives as a plain string and
    // the rest of the app switches on this value.
    figureTheme: row.figure_theme === "light" ? "light" : "dark",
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
  // /app/settings was missing, and it is the screen a student is actually
  // standing on when they set a date. ExamCountdown renders on both the
  // Dashboard and Settings, and only the Dashboard was being refreshed. That
  // card keeps no optimistic copy of its own - unlike TargetScoreCard beside
  // it, which keeps one for exactly this reason - so it re-rendered straight
  // from the stale server prop: setting a date for the first time made the
  // picker simply reappear with no confirmation of any kind, and changing an
  // existing date left the old date and old countdown on screen. The write had
  // succeeded both times, and a student has no way to tell that from a screen
  // that did not change.
  revalidatePath("/app/settings");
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
  // And it has to end in 0. Each SAT section is scored 200-800 in steps of ten,
  // so a total that is not a multiple of ten is not a score that exists.
  //
  // Checked HERE as well as in the card, because this is a server action and
  // therefore a public endpoint: the card's validation is what a student sees,
  // this is what is actually true. 1523 reached the database through the gap
  // between the two.
  if (targetScore !== null && targetScore % 10 !== 0) {
    throw new Error("Target score must be a multiple of 10.");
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
//
// This writes whichever of the two the student picked, always - it is the one
// place a 'light' can enter the column now that the column's own default is
// 'dark' (20260910200000_figures_are_dark_unless_a_student_says_otherwise.sql).
// So a stored 'light' means a student chose it, which is exactly what
// toProfile above relies on.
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

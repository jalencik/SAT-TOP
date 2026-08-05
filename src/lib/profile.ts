"use server";

import { currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";

export type Profile = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: "member" | "admin";
  examDate: string | null;
};

// No Clerk webhook to configure: every /app request upserts the signed-in
// user's profile row from their current Clerk data. ADMIN_EMAILS (comma
// separated) promotes matching emails to admin the first time they sync;
// after that, role changes only happen through the admin accounts table.
export async function syncCurrentProfile(): Promise<Profile> {
  const user = await currentUser();
  if (!user) throw new Error("syncCurrentProfile called with no signed-in user");

  const email = user.primaryEmailAddress?.emailAddress ?? "";
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || null;
  const avatarUrl = user.imageUrl ?? null;

  const supabase = createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const role = existing?.role ?? (adminEmails.includes(email.toLowerCase()) ? "admin" : "member");

  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, email, name, avatar_url: avatarUrl, role, updated_at: new Date().toISOString() },
      { onConflict: "id" }
    )
    .select("id, email, name, avatar_url, role, exam_date")
    .single();
  if (error) throw error;

  return {
    id: data.id,
    email: data.email,
    name: data.name,
    avatarUrl: data.avatar_url,
    role: data.role,
    examDate: data.exam_date,
  };
}

export type ExamDateOption = { examDate: string; label: string; isConfirmed: boolean };

// Only future sittings are offered - a countdown to a date that has already
// passed is noise on the dashboard.
export async function listExamDates(): Promise<ExamDateOption[]> {
  const supabase = createServerSupabaseClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("sat_exam_dates")
    .select("exam_date, label, is_confirmed")
    .gte("exam_date", today)
    .order("exam_date", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((d) => ({
    examDate: d.exam_date,
    label: d.label,
    isConfirmed: d.is_confirmed,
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

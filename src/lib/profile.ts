import { currentUser } from "@clerk/nextjs/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type Profile = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: "member" | "admin";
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
    .select("id, email, name, avatar_url, role")
    .single();
  if (error) throw error;

  return { id: data.id, email: data.email, name: data.name, avatarUrl: data.avatar_url, role: data.role };
}

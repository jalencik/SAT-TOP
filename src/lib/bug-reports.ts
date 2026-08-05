"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";

const BUCKET = "bug-report-attachments";

export async function submitBugReport(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const description = String(formData.get("description") ?? "").trim();
  const urgency = String(formData.get("urgency") ?? "");
  const file = formData.get("attachment");

  if (!description) return { ok: false, error: "Describe the problem first." };
  if (!["urgent", "important", "annoying"].includes(urgency)) {
    return { ok: false, error: "Choose how urgent this is." };
  }

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  let attachmentUrl: string | null = null;
  if (file instanceof File && file.size > 0) {
    const path = `${userId}/${Date.now()}-${file.name}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, buffer, { contentType: file.type || "application/octet-stream" });
    if (uploadError) return { ok: false, error: `Attachment upload failed: ${uploadError.message}` };
    attachmentUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  const { error } = await supabase.from("bug_reports").insert({
    user_id: userId,
    description,
    urgency,
    attachment_url: attachmentUrl,
  });
  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

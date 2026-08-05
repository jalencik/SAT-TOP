"use server";

import { currentUser } from "@clerk/nextjs/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { sendEmail } from "@/lib/email";

const BUCKET = "bug-report-attachments";
const BUG_REPORT_INBOX = process.env.BUG_REPORT_EMAIL ?? "jaloliddin2009applicant@gmail.com";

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

  // The report is already safely stored above. Email is a notification on top
  // of that, so a failure here is logged inside sendEmail and deliberately not
  // surfaced to the student as a failed submission.
  const reporter = await currentUser();
  const reporterEmail = reporter?.primaryEmailAddress?.emailAddress ?? "unknown";
  const reporterName = [reporter?.firstName, reporter?.lastName].filter(Boolean).join(" ") || "Unnamed student";
  await sendEmail({
    to: BUG_REPORT_INBOX,
    subject: `[SAT TOP · ${urgency}] Bug report from ${reporterName}`,
    text: [
      `Urgency: ${urgency}`,
      `From: ${reporterName} <${reporterEmail}>`,
      `Reported: ${new Date().toISOString()}`,
      attachmentUrl ? `Attachment: ${attachmentUrl}` : "Attachment: none",
      "",
      description,
      "",
      "Manage reports: /app/admin/bug-reports",
    ].join("\n"),
  });

  return { ok: true };
}

"use server";

import { currentUser } from "@clerk/nextjs/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { sendEmail } from "@/lib/email";

const BUCKET = "bug-report-attachments";
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
// A thorough report is a few hundred characters; 4,000 is room for a long one
// and a hard stop for a script storing megabytes under "description".
const MAX_DESCRIPTION_CHARS = 4000;
const REPORT_SPACING_MS = 60 * 1000;
const MAX_REPORTS_PER_DAY = 20;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
// No personal-address fallback, on purpose. This used to default to the
// owner's own Gmail, which meant that the moment BUG_REPORT_EMAIL was missing
// in a deployed environment, every student's bug report - including whatever
// personal detail they typed into it, and their email address - was quietly
// mailed to a personal inbox, with nothing on screen or in the logs saying so.
// Unset now means "do not send", not "send it somewhere else". Nothing is
// lost: the report is written to bug_reports before this runs, so it is still
// in the admin panel either way.
const BUG_REPORT_INBOX = process.env.BUG_REPORT_EMAIL?.trim() || null;

export async function submitBugReport(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const description = String(formData.get("description") ?? "").trim();
  const urgency = String(formData.get("urgency") ?? "");
  const file = formData.get("attachment");

  if (!description) return { ok: false, error: "Describe the problem first." };
  if (description.length > MAX_DESCRIPTION_CHARS) {
    return { ok: false, error: `Please keep the description under ${MAX_DESCRIPTION_CHARS.toLocaleString("en-US")} characters.` };
  }
  if (!["urgent", "important", "annoying"].includes(urgency)) {
    return { ok: false, error: "Choose how urgent this is." };
  }

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // Every accepted report sends one email through Resend. With no spacing
  // between reports, one signed-in account holding the button down was a
  // paid-email flood and an inbox nobody could read. Two limits, both per
  // account: a minute between reports, and a daily ceiling. A real student
  // never meets either; the message tells them what happened rather than
  // failing quietly.
  //
  // CLAIMED, NOT COUNTED. This used to SELECT count(*) of the student's recent
  // rows, compare, and then INSERT - with nothing between the count and the
  // insert. Requests that arrive together all read the same pre-insert count,
  // all pass, and all write, so a few hundred parallel requests turned a
  // 20-per-day ceiling into a few hundred reports and a few hundred emails.
  //
  // claim_rate_limit_slot (migration 20260908140000) is one INSERT ... ON
  // CONFLICT DO UPDATE with both ceilings in its WHERE clause. The conflict
  // path takes a row lock on this student's row, so concurrent calls serialise
  // instead of racing, and a refusal writes nothing at all. Measured on the
  // live database on 2026-09-08: 50 simultaneous claims against a 1-per-60s
  // spacing granted exactly 1; 60 simultaneous against a 20-per-day ceiling
  // granted exactly 20.
  //
  // Both windows are one claim rather than two, deliberately: claiming them
  // separately would let a request refused by the daily ceiling consume the
  // spacing slot first, so a student already over their daily limit would ALSO
  // be told to wait a minute - two different refusals for one action.
  const { data: claimed, error: claimError } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: userId,
    p_kind: "bug_report",
    p_short_window_secs: Math.round(REPORT_SPACING_MS / 1000),
    p_max_in_short: 1,
    p_day_window_secs: 24 * 60 * 60,
    p_max_in_day: MAX_REPORTS_PER_DAY,
  });
  // A failed claim read is NOT permission to proceed. The limit exists to
  // protect a paid email channel and the owner's only diagnostic inbox, so it
  // fails closed - the student is asked to try again, which costs one honest
  // report at worst, rather than leaving the flood door open.
  if (claimError) {
    return { ok: false, error: "Something went wrong sending that. Please try again in a moment." };
  }
  if (claimed !== true) {
    return { ok: false, error: "You have sent a lot of reports just now. Give it a minute, then send anything you still need to - we have everything so far." };
  }

  let attachmentUrl: string | null = null;
  if (file instanceof File && file.size > 0) {
    // Both file.name and file.type are supplied by the browser and cannot be
    // trusted. The bucket was public with no size or type limit, so a student
    // could upload an .html file with contentType text/html and get a
    // permanent public URL on the project's own Supabase domain - a ready-made
    // host for a fake sign-in page. The bucket is now private and restricted;
    // this is the matching app-side check so a bucket misconfiguration alone
    // cannot re-open it.
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return { ok: false, error: "That image is larger than 5 MB. Please attach a smaller screenshot." };
    }
    const contentType = ALLOWED_IMAGE_TYPES.includes(file.type) ? file.type : null;
    if (!contentType) {
      return { ok: false, error: "Attachments must be a PNG, JPEG, WebP or GIF image." };
    }

    // A generated name, not the student's: the original could be anything,
    // and the old path also published the reporter's Clerk user id in a URL.
    const extension = contentType.split("/")[1].replace("jpeg", "jpg");
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, buffer, { contentType });
    if (uploadError) return { ok: false, error: `Attachment upload failed: ${uploadError.message}` };
    // The object key, not a URL. The bucket is private, so admins get a
    // short-lived signed link generated at read time instead.
    attachmentUrl = path;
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
  //
  // Which is exactly why this call is wrapped. currentUser() is a network call
  // to Clerk, and it was the ONE unguarded await after the insert had already
  // succeeded: a Clerk blip here threw out of the action, so the student was
  // told their report had failed - for a report that was sitting safely in the
  // database - and the 60-second spacing guard then refused their retry. They
  // would reasonably conclude the bug-report button is broken, which is the
  // worst possible thing for the one channel that reports broken things.
  //
  // Guarded the same way src/lib/profile.ts guards its own Clerk read. Both
  // fallbacks below already handle a null reporter ("unknown" / "Unnamed
  // student"), so the notification simply goes out slightly less specific.
  let reporter: Awaited<ReturnType<typeof currentUser>> = null;
  try {
    reporter = await currentUser();
  } catch (clerkError) {
    console.warn("[bug-reports] could not read the reporter's Clerk profile:", clerkError);
  }
  const reporterEmail = reporter?.primaryEmailAddress?.emailAddress ?? "unknown";
  // Collapse any CR/LF before this reaches a mail header. The name comes from
  // the student's own Clerk profile, so it is user-controlled text being
  // interpolated into a Subject line - a newline there is how header injection
  // starts.
  const reporterName =
    ([reporter?.firstName, reporter?.lastName].filter(Boolean).join(" ") || "Unnamed student")
      .replace(/[\r\n]+/g, " ")
      .slice(0, 120);

  if (!BUG_REPORT_INBOX) {
    console.warn(
      "[bug-reports] BUG_REPORT_EMAIL is not set - the report was saved and is " +
        "visible in the admin panel, but no notification email was sent."
    );
    return { ok: true };
  }

  // Not awaited. The report is already stored (above), which is what the
  // student's "sent" actually depends on - the email is a notification on top
  // of it, as the comment further up says. Awaiting it meant a slow Resend
  // held the student's spinner open for the full timeout while their report
  // sat safely in the database, which is the worst of both.
  void sendEmail({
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
  }).catch((error) => {
    // void without a catch is an unhandled rejection. The report is stored
    // and visible in the admin panel either way; this only loses the nudge.
    console.error("[bug-reports] notification email failed:", error);
  });

  return { ok: true };
}

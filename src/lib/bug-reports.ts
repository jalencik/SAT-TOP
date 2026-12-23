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
// For the press after a report that could NOT be saved: it need not wait a whole
// minute, and it is not one of the day's twenty. It has limits of its own.
const RETRY_SPACING_MS = 3 * 1000;
const MAX_TRIES_PER_DAY = 100;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
// A PERMIT COSTS STORAGE EVEN WHEN NO REPORT FOLLOWS IT, so it carries its own
// ceiling - and deliberately NOT the "bug_report" one. A refused or abandoned
// upload must never consume the slot the student's actual report needs: the
// words are the part that matters, and a student who fought with a screenshot
// still has to be able to send them.
const ATTACHMENT_PERMIT_SPACING_SECS = 60;
const MAX_ATTACHMENT_PERMITS_PER_MINUTE = 3;
const MAX_ATTACHMENT_PERMITS_PER_DAY = 40;
// The exact shape createBugReportAttachmentUpload hands out, and the ONLY
// shape submitBugReport will take back: one folder, one generated UUID, one
// extension this server chose. Anything else is refused rather than repaired.
const ATTACHMENT_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|gif)$/;

// THE KEY COMES BACK FROM THE BROWSER, SO THE KEY IS CHECKED.
//
// The bytes no longer travel through the action (see below), which means what
// reaches submitBugReport is a string the client hands over - and a string the
// client hands over is a claim, not a fact. Three things are being stopped
// here, in order of how bad they are:
//
//   1. `${someoneElse}/...` - one account attaching another student's
//      screenshot to its own report. The folder is the ONLY thing attributing
//      an image to the student who took it, so it must be an exact match
//      against the signed-in id, never "starts with" and never "contains".
//   2. traversal - "..", an encoded separator, a second folder. The name half
//      is a fixed UUID pattern, so none of those can survive it.
//   3. a full URL. Rows written before the bucket was locked down hold one,
//      and src/lib/admin.ts passes anything starting with http straight
//      through into a link on the admin screen - so a claimed URL would be a
//      link the owner clicks himself. A URL has no folder segment equal to the
//      caller's id, so it fails at (1).
function isOwnAttachmentKey(key: string, userId: string): boolean {
  const slash = key.indexOf("/");
  if (slash <= 0) return false;
  if (key.slice(0, slash) !== userId) return false;
  return ATTACHMENT_NAME.test(key.slice(slash + 1));
}
// No personal-address fallback, on purpose. This used to default to the
// owner's own Gmail, which meant that the moment BUG_REPORT_EMAIL was missing
// in a deployed environment, every student's bug report - including whatever
// personal detail they typed into it, and their email address - was quietly
// mailed to a personal inbox, with nothing on screen or in the logs saying so.
// Unset now means "do not send", not "send it somewhere else". Nothing is
// lost: the report is written to bug_reports before this runs, so it is still
// in the admin panel either way.
const BUG_REPORT_INBOX = process.env.BUG_REPORT_EMAIL?.trim() || null;

/**
 * A one-time permit to put ONE screenshot into this student's own folder.
 *
 * WHY THIS EXISTS AT ALL. The modal used to do formData.set("attachment",
 * file) and hand that to submitBugReport. Next.js caps a Server Action's
 * request body at 1 MB by default and nothing in next.config.ts raises it, so
 * every screenshot above that was rejected by the framework before a line of
 * submitBugReport ran. A modern Android screenshot is 1-3 MB and a photo of a
 * screen is 2-8 MB, so this failed for essentially every real student on every
 * real phone, and all they saw was the modal's own catch: "Could not send the
 * report. Check your connection and try again."
 *
 * The tell was sitting in plain sight, the same one that gave away the teacher
 * photos: the friendly "That image is larger than 5 MB" refusal below could
 * never once have run, because a file has to arrive to be measured.
 *
 * WHAT IT COST. This is the channel through which the owner finds out that
 * anything ELSE is broken, and it has been silently filtering out every report
 * that carried evidence. The reports that did arrive are the ones sent with no
 * screenshot or a tiny one.
 *
 * WHY A PERMIT RATHER THAN A BIGGER BODY LIMIT. Raising bodySizeLimit moves
 * the ceiling, it does not remove it - the bytes would still cross Netlify,
 * enter a function and leave it again, paid for twice, against the platform's
 * own request cap. A permit is a few hundred bytes each way and the browser
 * puts the file where it is going. On an Uzbek mobile connection that is the
 * difference that matters.
 *
 * NOTHING IS TRUSTED THAT WAS TRUSTED BEFORE. getCurrentUserId() still runs
 * first and still throws when nobody is signed in. The path is still built
 * here, from the signed-in id, so the browser cannot choose its folder - the
 * permit is for exactly one object this server named. The size and type are
 * checked before anything is signed, and checked again on the client so the
 * message is instant; a forged claim buys nothing, because the permit is for a
 * single object and the bucket is private.
 *
 * THE CONTENT-TYPE IS THE BROWSER'S, AND THAT IS THE ONE THING THIS FLOW GIVES
 * UP. The old code passed a vetted contentType to .upload(). With a signed
 * URL the browser sets the header on its own PUT, and Storage serves that
 * header back - so a hostile client could claim "image/png" here and then PUT
 * text/html. What stops that is the BUCKET's allowed_mime_types, exactly as on
 * the teacher-photo path. The bucket is not created by any migration in this
 * repo (it was made in the Supabase dashboard), so if you are reading this
 * because something is wrong with an attachment: check that
 * bug-report-attachments has allowed_mime_types set to these four types and a
 * 5 MB file_size_limit, and set them if it does not. The bucket is private, so
 * the exposure even without that is one admin opening one report through a
 * one-hour signed link - bad, not catastrophic.
 *
 * ORPHANS ARE REAL, and pretending otherwise would be worse than having them.
 * The upload happens before the row is inserted, so a student who uploads and
 * then fails to submit - a refused rate limit, a closed tab, a dead connection
 * - leaves an object nothing references. The bucket is private, so that is a
 * storage-cost leak, not an exposure: nobody can read it without a signed URL
 * an admin generates. There is deliberately NO cleanup path here. Deleting by
 * a key the client named is exactly the operation that could reach another
 * student's screenshot, and a few stray kilobytes is a much smaller problem
 * than that.
 */
export async function createBugReportAttachmentUpload(
  contentType: string,
  byteSize: number,
): Promise<{ ok: true; uploadUrl: string; path: string } | { ok: false; error: string }> {
  const userId = await getCurrentUserId();

  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    return { ok: false, error: "Choose a screenshot first." };
  }
  if (byteSize > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: "That image is larger than 5 MB. Please attach a smaller screenshot." };
  }
  if (!ALLOWED_IMAGE_TYPES.includes(contentType)) {
    return { ok: false, error: "Attachments must be a PNG, JPEG, WebP or GIF image." };
  }

  const supabase = createServerSupabaseClient();
  // Its own kind, on purpose - see the constants above. Same atomic claim every
  // other limit in this codebase uses (migration 20260908140000): one INSERT
  // ... ON CONFLICT DO UPDATE with both ceilings in the WHERE, so concurrent
  // calls serialise instead of racing and a refusal writes nothing.
  const { data: claimed, error: claimError } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: userId,
    p_kind: "bug_report_attachment",
    p_short_window_secs: ATTACHMENT_PERMIT_SPACING_SECS,
    p_max_in_short: MAX_ATTACHMENT_PERMITS_PER_MINUTE,
    p_day_window_secs: 24 * 60 * 60,
    p_max_in_day: MAX_ATTACHMENT_PERMITS_PER_DAY,
  });
  // Fails closed, like the report's own claim: an unreadable claim is not
  // permission to hand out storage. Every refusal below points at the way
  // through, because a student who cannot attach a screenshot can still report
  // the problem in words.
  if (claimError) {
    console.error("[bug-reports] could not claim an attachment slot:", claimError);
    return {
      ok: false,
      error: "Something went wrong attaching that. Please try again in a moment, or send the report without a screenshot.",
    };
  }
  if (claimed !== true) {
    return {
      ok: false,
      error: "You have attached a lot of screenshots just now. Give it a minute, or send this report without one - the description is what we read first.",
    };
  }

  // A generated name, not the student's: the original could be anything, and
  // the extension comes from the type this server vetted rather than from a
  // filename. The folder is the signed-in id, which is what keeps one
  // student's screenshot from being attributed to another.
  const extension = contentType.split("/")[1].replace("jpeg", "jpg");
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[bug-reports] could not sign an attachment upload:", error);
    return {
      ok: false,
      error: "The screenshot could not be prepared for upload. Please send the report without it and describe what you saw.",
    };
  }

  // RESOLVED DEFENSIVELY, because getting this wrong fails as something else
  // entirely. Supabase returns this in more than one shape depending on which
  // layer answers: absolute, rooted at /storage/v1, or rooted at /object.
  // Prepending the project URL to the third shape produces a URL that signs
  // correctly and then 404s on upload with "requested path is invalid", which
  // reads like a permissions problem and is really a missing prefix. Measured
  // against the live project while fixing the teacher photos; all three
  // handled, same as src/lib/site-content-admin.ts.
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const signed = data.signedUrl;
  const uploadUrl = signed.startsWith("http")
    ? signed
    : signed.startsWith("/storage/v1")
      ? `${base}${signed}`
      : `${base}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;

  return { ok: true, uploadUrl, path };
}

export async function submitBugReport(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const description = String(formData.get("description") ?? "").trim();
  const urgency = String(formData.get("urgency") ?? "");
  const attachment = formData.get("attachment");

  if (!description) return { ok: false, error: "Describe the problem first." };
  if (description.length > MAX_DESCRIPTION_CHARS) {
    return { ok: false, error: `Please keep the description under ${MAX_DESCRIPTION_CHARS.toLocaleString("en-US")} characters.` };
  }
  if (!["urgent", "important", "annoying"].includes(urgency)) {
    return { ok: false, error: "Choose how urgent this is." };
  }

  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // The screenshot is already in storage by the time this runs - the browser
  // PUT it there under a permit issued above. What arrives here is the object
  // key, and isOwnAttachmentKey is why that is safe; the comment on it lists
  // what it stops.
  //
  // CHECKED BEFORE THE SLOT IS CLAIMED, deliberately. A refusal that had
  // already burned the student's one-per-minute report slot would leave them
  // unable to send the report for a minute over a key they never typed. This
  // check touches nothing, so refusing costs nothing.
  //
  // A File here is refused rather than ignored. Nothing in the app sends one
  // any more; if something ever does, the student must be TOLD the screenshot
  // did not go, not have it vanish out of a report whose text says "look at
  // the screenshot".
  let attachmentPath: string | null = null;
  if (attachment !== null && attachment !== "") {
    if (typeof attachment !== "string" || !isOwnAttachmentKey(attachment, userId)) {
      return {
        ok: false,
        error: "That screenshot could not be attached. Please choose it again, or send the report without one.",
      };
    }
    attachmentPath = attachment;
  }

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
  const claim = (spacingMs: number, perDay: number) =>
    supabase.rpc("claim_rate_limit_slot", {
      p_user_id: userId,
      p_kind: "bug_report",
      p_short_window_secs: Math.round(spacingMs / 1000),
      p_max_in_short: 1,
      p_day_window_secs: 24 * 60 * 60,
      p_max_in_day: perDay,
    });
  const { data: claimed, error: claimError } = await claim(REPORT_SPACING_MS, MAX_REPORTS_PER_DAY);
  // A failed claim read is NOT permission to proceed. The limit exists to
  // protect a paid email channel and the owner's only diagnostic inbox, so it
  // fails closed - the student is asked to try again, which costs one honest
  // report at worst, rather than leaving the flood door open.
  if (claimError) {
    return { ok: false, error: "Something went wrong sending that. Please try again in a moment." };
  }
  if (claimed !== true) {
    // THE TABLE SAYS WHETHER WE HAVE A REPORT, not the claim. The claim is taken
    // before the report is written, so it is gone as well when the writing
    // fails - and the next press was told "we have everything so far" about a
    // report nobody had.
    const sentEnough = await reportsReachedALimit(supabase, userId);
    if (sentEnough) {
      return { ok: false, error: "You have sent a lot of reports just now. Give it a minute, then send anything you still need to - we have everything so far." };
    }
    // Nothing of it is there, so this press sends the report. It is claimed too:
    // of several presses that arrive together, one gets through.
    const retry = sentEnough === null ? null : await claim(RETRY_SPACING_MS, MAX_TRIES_PER_DAY);
    if (retry?.data !== true) {
      return { ok: false, error: "Something went wrong sending that. Please try again in a moment." };
    }
  }

  // The object key, not a URL. The bucket is private, so admins get a
  // short-lived signed link generated at read time instead (src/lib/admin.ts).
  const { error } = await supabase.from("bug_reports").insert({
    user_id: userId,
    description,
    urgency,
    attachment_url: attachmentPath,
  });
  // The detail goes to the server log, never to the student. This is the one
  // screen whose whole job is telling the owner something is broken, so it is
  // the worst screen in the app to look broken itself - and error.message here
  // is a raw Postgres sentence, e.g. 'new row for relation "bug_reports"
  // violates check constraint "bug_reports_urgency_check"', or "TypeError:
  // fetch failed" when Supabase is unreachable. Same rule as
  // src/lib/admin-result.ts: the details where they are useful, a sentence for
  // the person reading. The wording is the one this function already uses
  // fourteen lines above, so there is one sentence for one situation.
  if (error) {
    console.error("[bug-reports] could not save the report:", error);
    return { ok: false, error: "Something went wrong sending that. Please try again in a moment." };
  }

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
      attachmentPath ? `Attachment: ${attachmentPath}` : "Attachment: none",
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

/**
 * Whether one of the two limits is reached by reports that really are in the
 * table: one from the last minute, or a whole day's worth. null when the table
 * cannot be read, which is not a yes.
 */
async function reportsReachedALimit(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string,
): Promise<boolean | null> {
  const { data, error } = await supabase
    .from("bug_reports")
    .select("created_at")
    .eq("user_id", userId)
    .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_REPORTS_PER_DAY);
  if (error) {
    console.error("[bug-reports] could not look for earlier reports:", error);
    return null;
  }
  const reports = data ?? [];
  if (reports.length >= MAX_REPORTS_PER_DAY) return true;
  return reports.length > 0 && Date.parse(reports[0].created_at) > Date.now() - REPORT_SPACING_MS;
}

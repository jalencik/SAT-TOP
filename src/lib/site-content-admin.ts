"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/require-admin";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { isSafePhotoUrl } from "@/lib/site-content-format";
import {
  getSiteContent,
  normalizeSection,
  type SectionKey,
  type SiteContent,
} from "@/lib/site-content";

// Reminder for anyone editing this file: a "use server" module may only
// export async functions. Exporting a type or a constant from here passes
// typecheck and lint and then fails the production build - see
// src/lib/support-topics.ts for where that already bit this project. Types
// come from @/lib/site-content, which is a plain module.

// Every export below is a public endpoint the moment it ships, reachable by
// anyone who can post to it - not only by someone who managed to render the
// admin screen. So each one calls requireAdmin() itself. The /app/admin
// layout guard hides the UI; it does not protect these.

async function writeSection(
  section: SectionKey,
  data: unknown,
  userId: string,
): Promise<void> {
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("site_content").upsert(
    {
      section,
      // Parsed before it is stored, so a malformed post cannot land in the
      // column and take the public page down later.
      data: normalizeSection(section, data),
      updated_at: new Date().toISOString(),
      updated_by: userId,
    },
    { onConflict: "section" },
  );
  if (error) throw error;

  // The landing page is cached (see its `revalidate`), so an edit that did
  // not bust that cache would look like it silently failed for up to five
  // minutes. The admin screen re-reads the same row it just wrote.
  revalidatePath("/");
  revalidatePath("/uz");
  revalidatePath("/app/admin/content");
}

/** Admin-gated read, so the editor never renders stale or partial content. */
export async function loadSiteContentForAdmin(): Promise<SiteContent> {
  await requireAdmin();
  return getSiteContent();
}

// WHY THESE THREE RETURN A VALUE INSTEAD OF THROWING.
//
// They used to be three lines each, ending in a throw. In development that
// reads beautifully; in production Next strips the message off anything thrown
// out of a Server Action, so the ENTIRE landing-page editor had no error state
// the owner could read. Even requireAdmin's carefully worded "You do not have
// permission to do that." reached him as a framework paragraph - and he cannot
// read code, so that screen just says "broken".
//
// runAdminAction is the project's one answer to that (see admin-result.ts, and
// courses-admin.ts for the same shape). A refusal comes back as a sentence
// written for him; anything genuinely unexpected goes to the server log and he
// gets one plain sentence telling him to send a bug report. The guard itself is
// untouched: still requireAdmin, still the first thing that runs, still
// Developer/Owner only.
export async function saveTeachersSection(data: unknown): Promise<AdminResult> {
  return runAdminAction(async () => {
    const userId = await requireAdmin();
    await writeSection("teachers", data, userId);
  });
}

export async function saveResultsSection(data: unknown): Promise<AdminResult> {
  return runAdminAction(async () => {
    const userId = await requireAdmin();
    await writeSection("results", data, userId);
  });
}

export async function saveCoursesSection(data: unknown): Promise<AdminResult> {
  return runAdminAction(async () => {
    const userId = await requireAdmin();
    await writeSection("courses", data, userId);
  });
}

// ---------------------------------------------------------------------------
// TEACHER PHOTOS THE OWNER CAN PUT UP HIMSELF.
//
// The four portraits on the landing page are files a developer committed to
// public/teachers/. So "Add a teacher" in the editor produced a card with a
// name, a role, a score, a blurb - and an empty box, because filling that box
// meant sending a developer a file and waiting for a deploy. The owner's own
// words: "could you make it possible to be able to be done in admin panel you
// know".
//
// Same shape as the two image uploads this app already has - uploadCourseCover
// in courses-admin.ts and the bug-report attachment in bug-reports.ts: a
// bucket of its own, a hard size ceiling, an allow-list of image types checked
// against what the browser actually sent, and an object name this server
// invents. Never the uploaded filename. bug-reports.ts already had that hole
// once: a file called login.html sent with an image type earned a permanent
// public URL on the project's own Supabase domain, which is a ready-made host
// for a fake sign-in page.
//
// NEEDS A BUCKET. `teacher-photos` must exist and be public - public because
// these photos are shown to signed-out visitors on the landing page, the same
// reason course-covers is public. Until it does, every upload comes back with
// the plain-English sentence in uploadFailureMessage below rather than
// Supabase's "Bucket not found".
const TEACHER_PHOTO_BUCKET = "teacher-photos";
const MAX_TEACHER_PHOTO_BYTES = 5 * 1024 * 1024;
// No SVG, deliberately, even though next/image would render one: an SVG is a
// document that can carry script, and this bucket is served from the project's
// own Supabase domain. Same three types course covers accept.
const ALLOWED_TEACHER_PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
// The teacher id becomes a folder name, and it arrives from the browser: the
// editor makes new ones as `teacher-<timestamp>` and the three seeded teachers
// are slugs like "ulugbek-nishonov". Both fit this. Anything else is refused
// rather than quietly cleaned up, because a value like "../course-covers"
// would write into a different bucket folder entirely - and that folder is the
// only thing keeping one teacher's upload off another teacher's photo.
const SAFE_TEACHER_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Where one uploaded photo goes: a folder named after the teacher, and inside
 * it a name this server generates.
 *
 * The folder is what stops Omadbek's new photo landing on Ulug'bek's. The
 * random name inside it means a second upload for the same teacher writes a
 * NEW object instead of replacing the old one, which is on purpose: the
 * previous URL is still in the site_content row and still being served to
 * visitors until the owner presses Save, so overwriting the object under it
 * would change the live site before he agreed to it. It also means the URL is
 * different every time, so no browser can hold on to a cached old photo - the
 * `?v=` cache-buster course covers need does not arise here.
 *
 * Exported only so the test can exercise this rule directly. Every other
 * export in this file is a public endpoint that must check who is calling it;
 * this one reads nothing and writes nothing, so the most a stranger who posts
 * to it can get back is a random string.
 */
export async function teacherPhotoObjectPath(
  teacherId: string,
  contentType: string,
): Promise<string> {
  if (!SAFE_TEACHER_ID.test(teacherId)) {
    throw new AdminRefusal(
      "Something is wrong with this teacher's id, so the photo was not uploaded. Remove this teacher, add them again, and try once more.",
    );
  }
  if (!ALLOWED_TEACHER_PHOTO_TYPES.includes(contentType)) {
    throw new AdminRefusal("Teacher photos have to be a PNG, JPEG or WebP image.");
  }
  const extension = contentType.split("/")[1].replace("jpeg", "jpg");
  return `${teacherId}/${crypto.randomUUID()}.${extension}`;
}

function uploadFailureMessage(message: string): string {
  // The one failure he will meet before the bucket exists, and Supabase's own
  // two words for it tell someone who cannot read code nothing at all. This
  // sentence is written to be forwarded verbatim to whoever has the Supabase
  // login.
  if (/bucket not found/i.test(message)) {
    return `Photo storage is not set up on the server yet, so nothing was uploaded. Send this to your developer: the ${TEACHER_PHOTO_BUCKET} Supabase Storage bucket does not exist.`;
  }
  return "The photo could not be uploaded. Try again, and if it keeps happening send a bug report.";
}

/**
 * Hands the browser a one-time, one-path permit to upload a teacher photo
 * straight to storage - because sending the photo THROUGH this server is what
 * was breaking it.
 *
 * THE BUG THIS EXISTS TO FIX. The owner reported the uploader dead, and his
 * screenshot showed "Could not reach the server. Nothing was changed." - the
 * editor's own catch, which only runs when the action call itself throws.
 * Next.js caps a Server Action's request body at 1 MB by default, and nothing
 * in next.config.ts raises it. A studio portrait is several times that, so the
 * framework rejected the request before a line of the old action ran.
 *
 * Which also explains the part that looked contradictory: the bucket happily
 * accepts 5 MB, and that action's friendly "That photo is larger than 5 MB"
 * refusal could NEVER appear, because a file has to arrive to be measured.
 * Every photo between 1 MB and 5 MB failed with a message about the network
 * instead. The action that took the File is now deleted rather than left
 * sitting unused - a dead export of a "use server" module is still a live
 * public endpoint.
 *
 * WHY A SIGNED URL RATHER THAN A BIGGER LIMIT. Raising bodySizeLimit would
 * move the ceiling, not remove it - the file would still travel to Netlify,
 * into a function, and back out to Supabase, paying for the bytes twice and
 * running against the platform's own request cap. A signed upload URL sends a
 * few hundred bytes through here and lets the browser put the file where it is
 * going. It is faster for the owner on an Uzbek connection and it cannot hit
 * either limit.
 *
 * NOTHING IS TRUSTED THAT WAS NOT TRUSTED BEFORE. requireAdmin still runs
 * first. The path is still built by teacherPhotoObjectPath, so the teacher id
 * is still checked against SAFE_TEACHER_ID and the type against the allow-list,
 * and the browser still cannot choose where its bytes land - the permit is for
 * exactly one path this server generated. The size is checked here instead of
 * after the upload, and the bucket enforces its own 5 MB ceiling and the same
 * three MIME types besides, so a forged size claim buys nothing.
 */
export async function createTeacherPhotoUpload(
  teacherId: string,
  contentType: string,
  byteSize: number,
): Promise<
  { ok: true; uploadUrl: string; publicUrl: string } | { ok: false; message: string }
> {
  let uploadUrl = "";
  let publicUrl = "";
  const result = await runAdminAction(async () => {
    await requireAdmin();

    if (!Number.isFinite(byteSize) || byteSize <= 0) {
      throw new AdminRefusal("Choose a photo first.");
    }
    if (byteSize > MAX_TEACHER_PHOTO_BYTES) {
      throw new AdminRefusal("That photo is larger than 5 MB. Please use a smaller one.");
    }

    const objectPath = await teacherPhotoObjectPath(teacherId, contentType);
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.storage
      .from(TEACHER_PHOTO_BUCKET)
      .createSignedUploadUrl(objectPath);
    if (error || !data) {
      console.error("[site-content] could not sign a teacher photo upload:", error);
      throw new AdminRefusal(uploadFailureMessage(error?.message ?? ""));
    }

    // RESOLVED DEFENSIVELY, because getting this wrong fails in a way that
    // looks like something else entirely. Supabase returns this path in more
    // than one shape depending on which layer answers: absolute, rooted at
    // /storage/v1, or rooted at /object. Building it by simply prepending the
    // project URL to the third shape produces a URL that signs correctly and
    // then 404s on upload with "requested path is invalid" - which reads like
    // a permissions problem and is really a missing prefix. Measured against
    // the live project while writing this, so all three are handled.
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
    const signed = data.signedUrl;
    uploadUrl = signed.startsWith("http")
      ? signed
      : signed.startsWith("/storage/v1")
        ? `${base}${signed}`
        : `${base}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;

    const { data: pub } = supabase.storage.from(TEACHER_PHOTO_BUCKET).getPublicUrl(objectPath);
    // The same check parseTeachers and the editor already run, applied one
    // step earlier: a URL next/image cannot render would take the whole landing
    // page down rather than break one card, because next/image THROWS on a host
    // outside next.config.ts's remotePatterns and there is no error boundary
    // anywhere in src/app. Checked BEFORE the bytes are sent, so a project that
    // has moved to a different Supabase domain costs a readable refusal rather
    // than a stored URL that fails hours later.
    if (!isSafePhotoUrl(pub.publicUrl)) {
      throw new AdminRefusal(
        "This site is not allowed to show images from that address, so nothing was uploaded. Send this to your developer, with the address it came back on.",
      );
    }
    publicUrl = pub.publicUrl;
  });
  return result.ok ? { ok: true, uploadUrl, publicUrl } : result;
}

// No saveFeaturesSection: "admins should not touch features section,
// features should stay inherent in the website" (the owner's own words).
// Features is hardcoded in components/landing/Features.tsx instead of
// read from site_content - see SiteContentEditor.tsx for the matching
// removal of its admin UI.

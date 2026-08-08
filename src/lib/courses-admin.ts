"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/require-role";
import { mentorSubject, ROLE_LABELS } from "@/lib/roles";
import { getCourseById, type CourseSubject } from "@/lib/courses";

// Admin write path for video courses. Kept out of courses.ts because that file
// is imported by public pages: everything here must be admin-only, and mixing
// the two makes it easy to import a write action somewhere it doesn't belong.
//
// Every action re-checks the role itself. A server action is a public endpoint
// once a client component imports it - the /app/admin layout guard does not
// protect it. Developer/Owner may touch any subject; Math Mentor and English
// Mentor may only touch courses in their own subject ("they should only be
// able to touch only thier subject section on avaible courses admin panel
// section" - the owner's own words). Site content (the landing page) stays
// Developer/Owner only - see site-content-admin.ts, unchanged.
async function requireCourseAccess(subject: CourseSubject): Promise<string> {
  const { userId, role } = await requireRole(["developer", "owner", "math_mentor", "english_mentor"]);
  const restrictedTo = mentorSubject(role);
  if (restrictedTo && restrictedTo !== subject) {
    throw new Error(`${ROLE_LABELS[role]} can only manage ${restrictedTo} courses.`);
  }
  return userId;
}

// YouTube ids are 11 characters. Admins paste full watch/share URLs far more
// often than bare ids, so accept either and extract rather than silently
// storing a URL in a column the embed builder expects to be an id.
export async function extractYouTubeId(input: string): Promise<string | null> {
  const value = input.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([A-Za-z0-9_-]{11})/,
    /(?:youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube(?:-nocookie)?\.com\/embed\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }
  return null;
}

// Accepts "90", "1:30" or "1:02:03" - an admin reading a timestamp off a
// YouTube player should not have to convert it to seconds by hand.
export async function parseTimestamp(input: string): Promise<number> {
  const value = input.trim();
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.split(":").map((p) => Number(p));
  if (parts.some((p) => Number.isNaN(p))) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

export type CourseInput = {
  title: string;
  subject: "math" | "english";
  teacherName: string;
  teacherTitle: string;
  summary: string;
  price: number;
  currency: string;
  videoUrlOrId: string;
  startTime: string;
};

function readCourseForm(formData: FormData): CourseInput {
  return {
    title: String(formData.get("title") ?? "").trim(),
    subject: (String(formData.get("subject") ?? "math") === "english" ? "english" : "math"),
    teacherName: String(formData.get("teacherName") ?? "").trim(),
    teacherTitle: String(formData.get("teacherTitle") ?? "").trim(),
    summary: String(formData.get("summary") ?? "").trim(),
    price: Number(String(formData.get("price") ?? "0").replace(/[^\d]/g, "")) || 0,
    currency: String(formData.get("currency") ?? "UZS").trim() || "UZS",
    videoUrlOrId: String(formData.get("videoUrlOrId") ?? "").trim(),
    startTime: String(formData.get("startTime") ?? "0").trim(),
  };
}

export async function createCourse(formData: FormData): Promise<void> {
  const input = readCourseForm(formData);
  if (!input.title || !input.teacherName) throw new Error("Title and teacher are required.");
  await requireCourseAccess(input.subject);

  const videoId = await extractYouTubeId(input.videoUrlOrId);
  if (!videoId) throw new Error("Enter a valid YouTube link or 11-character video id.");

  const supabase = createServerSupabaseClient();
  // Starts as a draft - see 20260809100000_add_status_to_courses.sql. An
  // admin builds out the title/teacher/video/chapters first and publishes
  // explicitly with setCourseStatus below, rather than the course going live
  // on /courses the instant this form is submitted.
  const { error } = await supabase.from("courses").insert({
    title: input.title,
    subject: input.subject,
    teacher_name: input.teacherName,
    teacher_title: input.teacherTitle,
    summary: input.summary,
    price: input.price,
    currency: input.currency,
    video_id: videoId,
    start_time_sec: await parseTimestamp(input.startTime),
    status: "draft",
  });
  if (error) throw error;

  revalidatePath("/courses");
  revalidatePath("/app/admin/courses");
}

// Unlike mocks (setMockStatus in mocks-admin.ts), publishing a course needs
// no completeness gate: title, teacher, and video are already required by
// createCourse/updateCourse, so there is no way for a course to exist
// half-filled the way a mock can exist with missing modules.
export async function setCourseStatus(id: string, status: "draft" | "published"): Promise<void> {
  const existing = await getCourseById(id);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("courses").update({ status }).eq("id", id);
  if (error) throw error;

  revalidatePath("/courses");
  revalidatePath(`/courses/${id}`);
  revalidatePath("/app/admin/courses");
}

export async function updateCourse(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) throw new Error("Missing course id.");
  const input = readCourseForm(formData);
  if (!input.title || !input.teacherName) throw new Error("Title and teacher are required.");

  // Check both ends of the change: a mentor may not reach into the other
  // subject to edit an existing course, and may not use this form to move a
  // course they DO own into the subject they don't.
  const existing = await getCourseById(id);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);
  await requireCourseAccess(input.subject);

  const videoId = await extractYouTubeId(input.videoUrlOrId);
  if (!videoId) throw new Error("Enter a valid YouTube link or 11-character video id.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("courses")
    .update({
      title: input.title,
      subject: input.subject,
      teacher_name: input.teacherName,
      teacher_title: input.teacherTitle,
      summary: input.summary,
      price: input.price,
      currency: input.currency,
      video_id: videoId,
      start_time_sec: await parseTimestamp(input.startTime),
    })
    .eq("id", id);
  if (error) throw error;

  revalidatePath("/courses");
  revalidatePath(`/courses/${id}`);
  revalidatePath("/app/admin/courses");
}

export async function deleteCourse(id: string): Promise<void> {
  const existing = await getCourseById(id);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  // Chapters first: course_chapters.course_id has no ON DELETE CASCADE, so
  // deleting the course alone would either fail the constraint or orphan them.
  const { error: chapterError } = await supabase.from("course_chapters").delete().eq("course_id", id);
  if (chapterError) throw chapterError;
  const { error } = await supabase.from("courses").delete().eq("id", id);
  if (error) throw error;

  revalidatePath("/courses");
  revalidatePath("/app/admin/courses");
}

export async function addChapter(formData: FormData): Promise<void> {
  const courseId = String(formData.get("courseId") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const startTime = String(formData.get("startTime") ?? "0").trim();
  if (!courseId || !label) throw new Error("Chapter needs a course and a label.");

  const existing = await getCourseById(courseId);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const startTimeSec = await parseTimestamp(startTime);

  // sort_order follows the timestamp so chapters list in the order they occur
  // in the video, whatever order the admin happens to enter them in.
  const { error } = await supabase.from("course_chapters").insert({
    course_id: courseId,
    label,
    start_time_sec: startTimeSec,
    sort_order: startTimeSec,
  });
  if (error) throw error;

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/app/admin/courses");
}

export async function deleteChapter(id: string, courseId: string): Promise<void> {
  const existing = await getCourseById(courseId);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("course_chapters").delete().eq("id", id);
  if (error) throw error;

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/app/admin/courses");
}

// Only http(s) - a bare filename or a javascript: string is not a resource
// link, and Next's own <a href> would otherwise happily render either.
function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function addResource(formData: FormData): Promise<void> {
  const courseId = String(formData.get("courseId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const kind = String(formData.get("kind") ?? "pdf") === "link" ? "link" : "pdf";
  if (!courseId || !title || !url) throw new Error("A resource needs a course, a title and a URL.");
  if (!isHttpUrl(url)) throw new Error("Enter a valid http(s) URL.");

  const existing = await getCourseById(courseId);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const { count } = await supabase
    .from("course_resources")
    .select("id", { count: "exact", head: true })
    .eq("course_id", courseId);

  const { error } = await supabase.from("course_resources").insert({
    course_id: courseId,
    title,
    url,
    kind,
    sort_order: count ?? 0,
  });
  if (error) throw error;

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/app/admin/courses");
}

export async function deleteResource(id: string, courseId: string): Promise<void> {
  const existing = await getCourseById(courseId);
  if (!existing) throw new Error("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("course_resources").delete().eq("id", id);
  if (error) throw error;

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/app/admin/courses");
}

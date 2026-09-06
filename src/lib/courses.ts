import { createServerSupabaseClient } from "@/lib/supabase/server";

export type CourseSubject = "math" | "english";

// Draft/published visibility. See getCourses()'s publishedOnly option below
// for how the public pages vs. the admin screen each use this.
export type CourseStatus = "draft" | "published";

export type Course = {
  id: string;
  title: string;
  subject: CourseSubject;
  teacherName: string;
  teacherTitle: string;
  summary: string;
  price: number;
  currency: string;
  videoId: string;
  startTimeSec: number;
  status: CourseStatus;
  // Null until an admin uploads one - CourseCover.tsx falls back to the
  // shared per-subject illustration in that case.
  coverUrl: string | null;
};

type CourseRow = {
  id: string;
  title: string;
  subject: CourseSubject;
  teacher_name: string;
  teacher_title: string;
  summary: string;
  price: number;
  currency: string;
  video_id: string;
  start_time_sec: number;
  status: CourseStatus;
  cover_url: string | null;
};

function mapCourse(row: CourseRow): Course {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    teacherName: row.teacher_name,
    teacherTitle: row.teacher_title,
    summary: row.summary,
    price: row.price,
    currency: row.currency,
    videoId: row.video_id,
    startTimeSec: row.start_time_sec,
    status: row.status,
    coverUrl: row.cover_url,
  };
}

const COURSE_COLUMNS =
  "id, title, subject, teacher_name, teacher_title, summary, price, currency, video_id, start_time_sec, status, cover_url";

// publishedOnly defaults to false so the existing admin callers (admin/courses,
// the admin dashboard card) keep seeing drafts alongside published courses
// without any change on their end - they need to see and manage drafts. Only
// the public /courses listing opts in with { publishedOnly: true }; the
// /courses/[id] detail page enforces the same rule itself since it fetches by
// id via getCourseById, not this function.
export async function getCourses(
  subject?: CourseSubject,
  options?: { publishedOnly?: boolean }
): Promise<Course[]> {
  const supabase = createServerSupabaseClient();
  let query = supabase
    .from("courses")
    .select(COURSE_COLUMNS)
    .order("created_at", { ascending: true });
  if (subject) query = query.eq("subject", subject);
  if (options?.publishedOnly) query = query.eq("status", "published");

  const { data, error } = await query;
  if (error) throw error;
  return (data as CourseRow[]).map(mapCourse);
}

export async function getCourseById(id: string): Promise<Course | null> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("courses")
    .select(COURSE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  // 22P02 = invalid input syntax for uuid - a malformed id (bad bookmark,
  // typo, stale link) is a 404, not a server error.
  if (error && error.code !== "22P02") throw error;
  return data ? mapCourse(data as CourseRow) : null;
}

export function formatPrice(price: number, currency: string): string {
  return `${price.toLocaleString("en-US")} ${currency}`;
}

// -nocookie + rel=0 + modestbranding=1 kills related-video suggestions and
// the cookie drop. The YouTube logo itself can't be removed - licensing
// term, not something this code controls.
// Moved to src/lib/course-embed.ts so a client component can import it without
// dragging this module - and the service-role Supabase client at the top of it
// - toward the browser bundle. Re-exported here so existing callers are
// unaffected.
export { buildEmbedUrl } from "@/lib/course-embed";

export type CourseChapter = {
  id: string;
  label: string;
  startTimeSec: number;
};

type CourseChapterRow = {
  id: string;
  label: string;
  start_time_sec: number;
};

export async function getChaptersForCourse(
  courseId: string
): Promise<CourseChapter[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("course_chapters")
    .select("id, label, start_time_sec")
    .eq("course_id", courseId)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as CourseChapterRow[]).map((row) => ({
    id: row.id,
    label: row.label,
    startTimeSec: row.start_time_sec,
  }));
}

// Admin-managed PDFs/links attached to a course - CLAUDE.md "Data rules":
// referenced by URL, never uploaded/base64'd into the DB.
export type CourseResourceKind = "pdf" | "link";

export type CourseResource = {
  id: string;
  title: string;
  url: string;
  kind: CourseResourceKind;
};

type CourseResourceRow = {
  id: string;
  title: string;
  url: string;
  kind: CourseResourceKind;
};

export async function getResourcesForCourse(courseId: string): Promise<CourseResource[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("course_resources")
    .select("id, title, url, kind")
    .eq("course_id", courseId)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as CourseResourceRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    url: row.url,
    kind: row.kind,
  }));
}

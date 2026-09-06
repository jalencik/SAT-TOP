"use server";

import { revalidatePath } from "next/cache";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/require-role";
import { mentorSubject, ROLE_LABELS } from "@/lib/roles";
import { getCourseById, type Course, type CourseSubject } from "@/lib/courses";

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
    throw new AdminRefusal(`${ROLE_LABELS[role]} can only manage ${restrictedTo} courses.`);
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

export async function createCourse(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => createCourseImpl(formData));
}

async function createCourseImpl(formData: FormData): Promise<void> {
  const input = readCourseForm(formData);
  if (!input.title || !input.teacherName) throw new AdminRefusal("Title and teacher are required.");
  await requireCourseAccess(input.subject);

  const videoId = await extractYouTubeId(input.videoUrlOrId);
  if (!videoId) throw new AdminRefusal("Enter a valid YouTube link or 11-character video id.");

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
export async function setCourseStatus(id: string, status: "draft" | "published"): Promise<AdminResult> {
  return runAdminAction(() => setCourseStatusImpl(id, status));
}

async function setCourseStatusImpl(id: string, status: "draft" | "published"): Promise<void> {
  const existing = await getCourseById(id);
  if (!existing) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("courses").update({ status }).eq("id", id);
  if (error) throw error;

  revalidatePath("/courses");
  revalidatePath(`/courses/${id}`);
  revalidatePath("/app/admin/courses");
}

const COVER_BUCKET = "course-covers";
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const ALLOWED_COVER_TYPES = ["image/png", "image/jpeg", "image/webp"];

// Public bucket (see the 20260810220000 migration) - course covers are shown
// on /courses to signed-out visitors, unlike bug-reports.ts's private
// attachments bucket. Same file-size/type validation shape as that file:
// file.type and file.name come from the browser and cannot be trusted.
export async function uploadCourseCover(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => uploadCourseCoverImpl(formData));
}

async function uploadCourseCoverImpl(formData: FormData): Promise<void> {
  const id = String(formData.get("courseId") ?? "");
  const file = formData.get("cover");
  if (!id) throw new AdminRefusal("Course not found.");
  if (!(file instanceof File) || file.size === 0) throw new AdminRefusal("Choose an image first.");

  const existing = await getCourseById(id);
  if (!existing) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(existing.subject);

  if (file.size > MAX_COVER_BYTES) throw new AdminRefusal("That image is larger than 5 MB. Please use a smaller one.");
  const contentType = ALLOWED_COVER_TYPES.includes(file.type) ? file.type : null;
  if (!contentType) throw new AdminRefusal("Covers must be a PNG, JPEG or WebP image.");

  const supabase = createServerSupabaseClient();
  // A generated name, not the admin's original filename - same reasoning as
  // bug-reports.ts's attachments. One cover per course: re-uploading reuses
  // the same path, so the old file is simply overwritten rather than
  // accumulating orphaned objects in the bucket every time an admin swaps it.
  const extension = contentType.split("/")[1].replace("jpeg", "jpg");
  const path = `${id}.${extension}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadError } = await supabase.storage
    .from(COVER_BUCKET)
    .upload(path, buffer, { contentType, upsert: true });
  if (uploadError) throw new AdminRefusal(`Upload failed: ${uploadError.message}`);

  const { data: publicUrlData } = supabase.storage.from(COVER_BUCKET).getPublicUrl(path);
  // Cache-bust: the path is stable per course, so an unchanged URL string
  // would keep serving a browser's already-cached old image after a
  // re-upload.
  const coverUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

  const { error } = await supabase.from("courses").update({ cover_url: coverUrl }).eq("id", id);
  if (error) throw error;

  revalidatePath("/courses");
  revalidatePath(`/courses/${id}`);
  revalidatePath("/app/admin/courses");
}

export async function updateCourse(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => updateCourseImpl(formData));
}

async function updateCourseImpl(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) throw new AdminRefusal("Missing course id.");
  const input = readCourseForm(formData);
  if (!input.title || !input.teacherName) throw new AdminRefusal("Title and teacher are required.");

  // Check both ends of the change: a mentor may not reach into the other
  // subject to edit an existing course, and may not use this form to move a
  // course they DO own into the subject they don't.
  const existing = await getCourseById(id);
  if (!existing) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(existing.subject);
  await requireCourseAccess(input.subject);

  const videoId = await extractYouTubeId(input.videoUrlOrId);
  if (!videoId) throw new AdminRefusal("Enter a valid YouTube link or 11-character video id.");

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

export async function deleteCourse(id: string): Promise<AdminResult> {
  return runAdminAction(() => deleteCourseImpl(id));
}

async function deleteCourseImpl(id: string): Promise<void> {
  const existing = await getCourseById(id);
  if (!existing) throw new AdminRefusal("Course not found.");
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

export async function addChapter(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => addChapterImpl(formData));
}

async function addChapterImpl(formData: FormData): Promise<void> {
  const courseId = String(formData.get("courseId") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const startTime = String(formData.get("startTime") ?? "0").trim();
  if (!courseId || !label) throw new AdminRefusal("Chapter needs a course and a label.");

  const existing = await getCourseById(courseId);
  if (!existing) throw new AdminRefusal("Course not found.");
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

export async function deleteChapter(id: string): Promise<AdminResult> {
  return runAdminAction(() => deleteChapterImpl(id));
}

async function deleteChapterImpl(id: string): Promise<void> {
  const supabase = createServerSupabaseClient();
  // Same class of fix as requireQuizCourseAccess above: authorize against
  // the chapter's REAL owning course (resolved from the chapter id itself),
  // never a caller-supplied courseId that a server action has no way to
  // guarantee actually matches it.
  const { data: chapterRow, error: chapterError } = await supabase
    .from("course_chapters")
    .select("course_id")
    .eq("id", id)
    .maybeSingle();
  if (chapterError) throw chapterError;
  if (!chapterRow) throw new AdminRefusal("Chapter not found.");
  const existing = await getCourseById((chapterRow as { course_id: string }).course_id);
  if (!existing) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(existing.subject);

  const { error } = await supabase.from("course_chapters").delete().eq("id", id);
  if (error) throw error;

  revalidatePath(`/courses/${existing.id}`);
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

export async function addResource(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => addResourceImpl(formData));
}

async function addResourceImpl(formData: FormData): Promise<void> {
  const courseId = String(formData.get("courseId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const kind = String(formData.get("kind") ?? "pdf") === "link" ? "link" : "pdf";
  if (!courseId || !title || !url) throw new AdminRefusal("A resource needs a course, a title and a URL.");
  if (!isHttpUrl(url)) throw new AdminRefusal("Enter a valid http(s) URL.");

  const existing = await getCourseById(courseId);
  if (!existing) throw new AdminRefusal("Course not found.");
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

export async function deleteResource(id: string): Promise<AdminResult> {
  return runAdminAction(() => deleteResourceImpl(id));
}

async function deleteResourceImpl(id: string): Promise<void> {
  const supabase = createServerSupabaseClient();
  const { data: resourceRow, error: resourceError } = await supabase
    .from("course_resources")
    .select("course_id")
    .eq("id", id)
    .maybeSingle();
  if (resourceError) throw resourceError;
  if (!resourceRow) throw new AdminRefusal("Resource not found.");
  const existing = await getCourseById((resourceRow as { course_id: string }).course_id);
  if (!existing) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(existing.subject);

  const { error } = await supabase.from("course_resources").delete().eq("id", id);
  if (error) throw error;

  revalidatePath(`/courses/${existing.id}`);
  revalidatePath("/app/admin/courses");
}

// Course quizzes - admin CRUD. One quiz per course (unique(course_id) in the
// migration), exactly 4 text choices per question, no images, no partial
// credit. The student-facing read (which never exposes correct_choice_index
// before grading) lives separately in src/lib/course-quiz.ts - everything
// in THIS file freely returns the answer key because it is only ever wired
// into the admin editor screen.
export type CourseQuiz = {
  id: string;
  courseId: string;
  title: string;
};

export type CourseQuizQuestion = {
  id: string;
  quizId: string;
  prompt: string;
  choices: string[];
  correctChoiceIndex: number;
  sortOrder: number;
};

type QuizRow = { id: string; course_id: string; title: string };
type QuizQuestionRow = {
  id: string;
  quiz_id: string;
  prompt: string;
  choices: string[];
  correct_choice_index: number;
  sort_order: number;
};

export async function getQuizForCourseAdmin(courseId: string): Promise<CourseQuiz | null> {
  const course = await getCourseById(courseId);
  if (!course) return null;
  await requireCourseAccess(course.subject);

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("course_quizzes")
    .select("id, course_id, title")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as QuizRow;
  return { id: row.id, courseId: row.course_id, title: row.title };
}

export async function getQuizQuestionsAdmin(quizId: string): Promise<CourseQuizQuestion[]> {
  const supabase = createServerSupabaseClient();

  // Resolves the owning course purely to re-check role/subject access here
  // too - this function returns correct_choice_index (the answer key), so
  // it must never trust that only an already-authorized caller reaches it,
  // the same reasoning every other export in this file follows.
  const { data: quizRow, error: quizError } = await supabase
    .from("course_quizzes")
    .select("course_id")
    .eq("id", quizId)
    .maybeSingle();
  if (quizError) throw quizError;
  if (!quizRow) return [];
  const course = await getCourseById((quizRow as { course_id: string }).course_id);
  if (!course) return [];
  await requireCourseAccess(course.subject);

  const { data, error } = await supabase
    .from("course_quiz_questions")
    .select("id, quiz_id, prompt, choices, correct_choice_index, sort_order")
    .eq("quiz_id", quizId)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as QuizQuestionRow[]).map((row) => ({
    id: row.id,
    quizId: row.quiz_id,
    prompt: row.prompt,
    choices: row.choices,
    correctChoiceIndex: row.correct_choice_index,
    sortOrder: row.sort_order,
  }));
}

export async function createQuiz(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => createQuizImpl(formData));
}

async function createQuizImpl(formData: FormData): Promise<void> {
  const courseId = String(formData.get("courseId") ?? "");
  const title = String(formData.get("title") ?? "").trim() || "Quiz";
  if (!courseId) throw new AdminRefusal("A quiz needs a course.");

  const existing = await getCourseById(courseId);
  if (!existing) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(existing.subject);

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("course_quizzes").insert({
    course_id: courseId,
    title,
  });
  // course_quizzes has `unique (course_id)` (20260809110000), and the form
  // only re-renders after revalidation - so a double-tap on "Add quiz" sends
  // two of these and the second one violates it. Raw, that reached the owner
  // as 'duplicate key value violates unique constraint
  // "course_quizzes_course_id_key"', which names a constraint and tells him
  // nothing. It is also not really a failure: the quiz he asked for exists.
  if (error?.code === "23505") {
    throw new AdminRefusal("This course already has a quiz.");
  }
  if (error) throw error;

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/app/admin/courses");
}

// Resolves a quiz to its REAL owning course and authorizes against that
// course's actual subject - the only safe way to gate any quiz-question
// write. A server action is a public endpoint any signed-in staff member
// can call directly with any argument combination, not only the paired
// quizId/courseId a form happens to submit together (same reasoning
// getQuizQuestionsAdmin above already follows for reads). Authorizing on a
// caller-supplied courseId while writing to a caller-supplied quizId let an
// English Mentor pass their own course (passes the check) alongside a Math
// quiz's id (leaked to any signed-in visitor via the public course page's
// props) and insert or delete content in a quiz outside their subject.
async function requireQuizCourseAccess(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  quizId: string
): Promise<Course> {
  const { data: quizRow, error } = await supabase
    .from("course_quizzes")
    .select("course_id")
    .eq("id", quizId)
    .maybeSingle();
  if (error) throw error;
  if (!quizRow) throw new AdminRefusal("Quiz not found.");
  const course = await getCourseById((quizRow as { course_id: string }).course_id);
  if (!course) throw new AdminRefusal("Course not found.");
  await requireCourseAccess(course.subject);
  return course;
}

export async function deleteQuiz(id: string): Promise<AdminResult> {
  return runAdminAction(() => deleteQuizImpl(id));
}

async function deleteQuizImpl(id: string): Promise<void> {
  const supabase = createServerSupabaseClient();
  const course = await requireQuizCourseAccess(supabase, id);

  // course_quiz_questions.quiz_id cascades on delete (see the migration),
  // so deleting the quiz row alone is enough to drop its questions too.
  const { error } = await supabase.from("course_quizzes").delete().eq("id", id);
  if (error) throw error;

  revalidatePath(`/courses/${course.id}`);
  revalidatePath("/app/admin/courses");
}

// choices: exactly 4 non-empty strings, matching the jsonb_array_length(4)
// check constraint on course_quiz_questions - validated here for a friendly
// error message, but the constraint is what actually can't be bypassed by a
// future caller of this action.
export async function addQuizQuestion(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => addQuizQuestionImpl(formData));
}

async function addQuizQuestionImpl(formData: FormData): Promise<void> {
  const quizId = String(formData.get("quizId") ?? "");
  const prompt = String(formData.get("prompt") ?? "").trim();
  const choices = [0, 1, 2, 3].map((i) => String(formData.get(`choice${i}`) ?? "").trim());
  const correctChoiceIndex = Number(formData.get("correctChoiceIndex") ?? "-1");

  if (!quizId || !prompt) throw new AdminRefusal("A question needs a quiz and prompt.");
  if (choices.some((c) => !c)) throw new AdminRefusal("All four choices are required.");
  if (!Number.isInteger(correctChoiceIndex) || correctChoiceIndex < 0 || correctChoiceIndex > 3) {
    throw new AdminRefusal("Mark one choice as correct.");
  }

  const supabase = createServerSupabaseClient();
  const course = await requireQuizCourseAccess(supabase, quizId);

  const { count } = await supabase
    .from("course_quiz_questions")
    .select("id", { count: "exact", head: true })
    .eq("quiz_id", quizId);

  const { error } = await supabase.from("course_quiz_questions").insert({
    quiz_id: quizId,
    prompt,
    choices,
    correct_choice_index: correctChoiceIndex,
    sort_order: count ?? 0,
  });
  if (error) throw error;

  revalidatePath(`/courses/${course.id}`);
  revalidatePath("/app/admin/courses");
}

export async function deleteQuizQuestion(id: string): Promise<AdminResult> {
  return runAdminAction(() => deleteQuizQuestionImpl(id));
}

async function deleteQuizQuestionImpl(id: string): Promise<void> {
  const supabase = createServerSupabaseClient();
  const { data: questionRow, error: questionError } = await supabase
    .from("course_quiz_questions")
    .select("quiz_id")
    .eq("id", id)
    .maybeSingle();
  if (questionError) throw questionError;
  if (!questionRow) throw new AdminRefusal("Question not found.");
  const course = await requireQuizCourseAccess(supabase, (questionRow as { quiz_id: string }).quiz_id);

  const { error } = await supabase.from("course_quiz_questions").delete().eq("id", id);
  if (error) throw error;

  revalidatePath(`/courses/${course.id}`);
  revalidatePath("/app/admin/courses");
}

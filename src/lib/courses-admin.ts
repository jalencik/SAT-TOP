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
  if (!videoId) throw new AdminRefusal("Paste the full YouTube link for this lesson, for example https://youtu.be/AbC123.");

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

// Course covers: a real per-course picture on the public /courses page, so
// the bucket is PUBLIC (see the 20260810220000 migration) - unlike
// bug-reports.ts private attachments bucket.
const COVER_BUCKET = "course-covers";
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const ALLOWED_COVER_TYPES = ["image/png", "image/jpeg", "image/webp"];
// Every extension a cover can be stored under. The object is named after the
// course and the extension follows the picture's type, so replacing a PNG
// cover with a JPEG leaves TWO objects, not one - see sweepStaleCovers below.
const COVER_EXTENSIONS = ["png", "jpg", "webp"];
// The course id becomes the object name, and it always arrives from the
// browser. A value like "../teacher-photos/ulugbek" would write into a
// different bucket folder entirely, so it is checked rather than trusted.
// Real ids are uuids; this accepts those and nothing exotic.
const SAFE_COURSE_ID = /^[A-Za-z0-9-]{1,64}$/;
// What the owner sees when Storage refuses. The old code pasted Supabase own
// message straight into a sentence, which put text like "new row violates
// row-level security policy" in front of a man who cannot read code and can do
// nothing with it. The console.error calls below keep the real text.
const COVER_STORAGE_FAILURE =
  "The picture could not be stored. Try again, and if it happens twice tell your developer.";

/**
 * Where one course's cover lives: `<course id>.<extension>`, decided here and
 * nowhere else.
 *
 * Both halves of an upload call this - the permit that signs the write, and
 * the step that saves the address afterwards - so the browser never names
 * either one. Exported only so the test can exercise the rule directly; it
 * reads nothing and writes nothing, so the most a stranger who posts to it can
 * get back is a filename.
 */
export async function courseCoverObjectPath(courseId: string, contentType: string): Promise<string> {
  if (!SAFE_COURSE_ID.test(courseId)) {
    throw new AdminRefusal("That course could not be found. Reload the page and try again.");
  }
  if (!ALLOWED_COVER_TYPES.includes(contentType)) {
    throw new AdminRefusal("Covers must be a PNG, JPEG or WebP image.");
  }
  const extension = contentType.split("/")[1].replace("jpeg", "jpg");
  return `${courseId}.${extension}`;
}

/**
 * Signs a one-time permit letting the browser put ONE picture at ONE path.
 *
 * WHY THE PICTURE NO LONGER COMES THROUGH HERE. This used to be
 * uploadCourseCover(formData), taking the whole File. Next.js caps a Server
 * Action's request body at 1 MB and next.config.ts does not raise it, so every
 * cover over that was rejected by the framework before a line of this file
 * ran. What reached the owner was CourseEditor's own catch - "Could not reach
 * the server. Nothing was changed." - for an ordinary phone photo. The tell
 * was sitting in plain sight: the friendly "larger than 5 MB" refusal below
 * could never once have been shown, because a file has to arrive to be
 * measured. Same bug, same fix, as createTeacherPhotoUpload in
 * site-content-admin.ts, which is proven against the live project.
 *
 * NOTHING IS TRUSTED THAT WAS TRUSTED BEFORE. The role is still re-checked
 * here, against this course's own subject. The path is still built by
 * courseCoverObjectPath, so the browser still cannot choose where its bytes
 * land - the permit is for exactly one path this server generated. The size is
 * checked from the browser's claim instead of after the fact, and the bucket
 * enforces its own ceiling and MIME types besides, so a forged claim buys
 * nothing.
 */
export async function createCourseCoverUpload(
  courseId: string,
  contentType: string,
  byteSize: number,
): Promise<{ ok: true; uploadUrl: string } | { ok: false; message: string }> {
  let uploadUrl = "";
  const result = await runAdminAction(async () => {
    const existing = await getCourseById(courseId);
    if (!existing) throw new AdminRefusal("That course could not be found. Reload the page and try again.");
    await requireCourseAccess(existing.subject);

    if (!Number.isFinite(byteSize) || byteSize <= 0) {
      throw new AdminRefusal("Choose an image first.");
    }
    if (byteSize > MAX_COVER_BYTES) {
      throw new AdminRefusal("That image is larger than 5 MB. Please use a smaller one.");
    }

    const objectPath = await courseCoverObjectPath(courseId, contentType);
    const supabase = createServerSupabaseClient();
    // upsert, unlike the teacher photo's permit, and the difference is not
    // cosmetic: a teacher photo gets a fresh uuid every time, but this path is
    // the course's id. Without this, Storage refuses to sign over an object
    // that already exists and a course could be given a cover exactly once.
    const { data, error } = await supabase.storage
      .from(COVER_BUCKET)
      .createSignedUploadUrl(objectPath, { upsert: true });
    if (error || !data) {
      console.error("[courses] could not sign a cover upload:", error);
      throw new AdminRefusal(COVER_STORAGE_FAILURE);
    }

    // RESOLVED DEFENSIVELY, for the reason written out at length in
    // site-content-admin.ts: Supabase hands this path back in more than one
    // shape depending on which layer answers, and prepending the project URL
    // to the wrong one produces a URL that signs correctly and then 404s on
    // upload with "requested path is invalid" - which reads like a permissions
    // problem and is really a missing prefix. All three shapes are handled.
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
    const signed = data.signedUrl;
    uploadUrl = signed.startsWith("http")
      ? signed
      : signed.startsWith("/storage/v1")
        ? `${base}${signed}`
        : `${base}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
  });
  return result.ok ? { ok: true, uploadUrl } : result;
}

/**
 * Saves the address of a cover the browser has just uploaded.
 *
 * A teacher photo needs nothing like this - its URL only fills a form field
 * the owner then saves himself. A course cover is written straight to
 * courses.cover_url, and that is why this takes a content type rather than a
 * URL: it rebuilds the path with courseCoverObjectPath, exactly as the permit
 * did. A browser that could hand in the address to store could point any
 * course's picture at anything on the internet, on a page signed-out visitors
 * see.
 */
export async function finishCourseCoverUpload(courseId: string, contentType: string): Promise<AdminResult> {
  return runAdminAction(() => finishCourseCoverUploadImpl(courseId, contentType));
}

async function finishCourseCoverUploadImpl(courseId: string, contentType: string): Promise<void> {
  const existing = await getCourseById(courseId);
  if (!existing) throw new AdminRefusal("That course could not be found. Reload the page and try again.");
  await requireCourseAccess(existing.subject);

  const objectPath = await courseCoverObjectPath(courseId, contentType);
  const supabase = createServerSupabaseClient();
  const { data: publicUrlData } = supabase.storage.from(COVER_BUCKET).getPublicUrl(objectPath);
  // Cache-bust: the path is keyed on the course, so an unchanged URL string
  // would keep every browser showing the picture it already has - the owner
  // would upload a new cover and watch nothing happen.
  const coverUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

  const { error } = await supabase.from("courses").update({ cover_url: coverUrl }).eq("id", courseId);
  if (error) throw error;

  await sweepStaleCovers(supabase, courseId, objectPath);

  revalidatePath("/courses");
  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/app/admin/courses");
}

/**
 * Removes the cover objects for a course that are not the one it is using.
 *
 * The comment that used to sit here claimed re-uploading "simply overwrote"
 * the old file. It did not: the extension follows the picture's type, so a PNG
 * cover replaced by a JPEG left `<id>.png` in a PUBLIC bucket, reachable at a
 * guessable address, for good. Pass keepPath null to sweep all of them, which
 * is what deleting a course does.
 *
 * Best effort on purpose. By the time this runs the new picture is already
 * stored and already saved on the course; telling the owner his upload failed
 * because tidying up did would be a lie. The real error goes to the log.
 */
async function sweepStaleCovers(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  courseId: string,
  keepPath: string | null,
): Promise<void> {
  if (!SAFE_COURSE_ID.test(courseId)) return;
  const stale = COVER_EXTENSIONS.map((extension) => `${courseId}.${extension}`).filter(
    (objectPath) => objectPath !== keepPath,
  );
  if (stale.length === 0) return;
  try {
    const { error } = await supabase.storage.from(COVER_BUCKET).remove(stale);
    if (error) console.error("[courses] could not remove an old cover file:", error);
  } catch (error) {
    console.error("[courses] could not remove an old cover file:", error);
  }
}

export async function updateCourse(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => updateCourseImpl(formData));
}

async function updateCourseImpl(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) throw new AdminRefusal("That course could not be found. Reload the page and try again.");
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
  if (!videoId) throw new AdminRefusal("Paste the full YouTube link for this lesson, for example https://youtu.be/AbC123.");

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
  // Chapters explicitly, even though course_chapters.course_id does cascade -
  // this runs first so a course is never left half-deleted if the row delete
  // below fails. Resources and the quiz (and its questions) cascade from the
  // courses row itself, which is what the confirmation on screen promises.
  const { error: chapterError } = await supabase.from("course_chapters").delete().eq("course_id", id);
  if (chapterError) throw chapterError;
  const { error } = await supabase.from("courses").delete().eq("id", id);
  if (error) throw error;

  // The cover is a file in a PUBLIC bucket. Nothing points at it any more, but
  // it stays reachable at a guessable address for good unless it is removed -
  // a picture of a course that no longer exists, still on the internet. Best
  // effort: see sweepStaleCovers. A file left behind is untidy; a delete that
  // fails because tidying up did would be a course the owner cannot get rid of.
  await sweepStaleCovers(supabase, id, null);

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
  if (!courseId || !label) throw new AdminRefusal("Give the chapter a name, for example Linear equations.");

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
  if (!courseId || !title || !url) throw new AdminRefusal("Give the file a name and paste its link.");
  if (!isHttpUrl(url)) throw new AdminRefusal("Paste the full web address, starting with https://.");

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

  if (!quizId || !prompt) throw new AdminRefusal("Type the question students will answer.");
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

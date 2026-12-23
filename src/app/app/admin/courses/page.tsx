import { notFound } from "next/navigation";
import {
  getCourses,
  getChaptersForCourse,
  getResourcesForCourse,
  type CourseChapter,
  type CourseResource,
} from "@/lib/courses";
import {
  getQuizForCourseAdmin,
  getQuizQuestionsAdmin,
  type CourseQuiz,
  type CourseQuizQuestion,
} from "@/lib/courses-admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole, mentorSubject } from "@/lib/roles";
import { CourseEditor } from "@/components/admin/CourseEditor";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Video courses" };

// getCourses() is the same public read the /courses page uses - it has no
// role check of its own, so this page needs one. Every staff role reaches
// this page (unlike accounts/content/bug-reports, which stay Developer/Owner
// only) - Math Mentor and English Mentor get it too, scoped to their own
// subject: they see only their subject's courses, and the form locks the
// subject field so they can't submit into the other one. Real enforcement
// lives server-side in courses-admin.ts; this filtering is what makes the
// screen match what they're actually allowed to do.
export default async function AdminCoursesPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const lockedSubject = mentorSubject(profile.role);
  const courses = await getCourses(lockedSubject ?? undefined);

  // At most a handful of courses, so per-course chapter/resource/quiz reads
  // are fine here - this is an admin screen, not a hot path.
  const [chapterLists, resourceLists, quizList] = await Promise.all([
    Promise.all(courses.map((course) => getChaptersForCourse(course.id))),
    Promise.all(courses.map((course) => getResourcesForCourse(course.id))),
    Promise.all(courses.map((course) => getQuizForCourseAdmin(course.id))),
  ]);
  const chaptersByCourse: Record<string, CourseChapter[]> = {};
  const resourcesByCourse: Record<string, CourseResource[]> = {};
  const quizByCourse: Record<string, CourseQuiz | null> = {};
  courses.forEach((course, i) => {
    chaptersByCourse[course.id] = chapterLists[i];
    resourcesByCourse[course.id] = resourceLists[i];
    quizByCourse[course.id] = quizList[i];
  });

  // A second pass, only for courses that actually have a quiz - most won't.
  const quizzes = quizList.filter((q): q is CourseQuiz => q !== null);
  const questionLists = await Promise.all(quizzes.map((quiz) => getQuizQuestionsAdmin(quiz.id)));
  const questionsByQuiz: Record<string, CourseQuizQuestion[]> = {};
  quizzes.forEach((quiz, i) => {
    questionsByQuiz[quiz.id] = questionLists[i];
  });

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Video courses</h1>
      <p className="mt-1 text-text-2">
        {courses.length === 0
          ? "No courses yet. Add one, then Publish it when it's ready for the Courses page."
          : `${courses.length} course${courses.length === 1 ? "" : "s"}, ${
              courses.filter((c) => c.status === "published").length
            } published on the Courses page.`}
      </p>

      <div className="mt-6">
        <CourseEditor
          courses={courses}
          chaptersByCourse={chaptersByCourse}
          resourcesByCourse={resourcesByCourse}
          quizByCourse={quizByCourse}
          questionsByQuiz={questionsByQuiz}
          lockedSubject={lockedSubject}
        />
      </div>
    </div>
  );
}

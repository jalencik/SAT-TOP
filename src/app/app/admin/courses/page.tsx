import { notFound } from "next/navigation";
import { getCourses, getChaptersForCourse, type CourseChapter } from "@/lib/courses";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole, mentorSubject } from "@/lib/roles";
import { CourseEditor } from "@/components/admin/CourseEditor";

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

  // At most a handful of courses, so per-course chapter reads are fine here -
  // this is an admin screen, not a hot path.
  const chapterLists = await Promise.all(courses.map((course) => getChaptersForCourse(course.id)));
  const chaptersByCourse: Record<string, CourseChapter[]> = {};
  courses.forEach((course, i) => {
    chaptersByCourse[course.id] = chapterLists[i];
  });

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Video courses</h1>
      <p className="mt-1 text-text-2">
        {courses.length === 0
          ? "No courses yet. Add one and it appears on the public Courses page straight away."
          : `${courses.length} course${courses.length === 1 ? "" : "s"} live on the Courses page.`}
      </p>

      <div className="mt-6">
        <CourseEditor courses={courses} chaptersByCourse={chaptersByCourse} lockedSubject={lockedSubject} />
      </div>
    </div>
  );
}

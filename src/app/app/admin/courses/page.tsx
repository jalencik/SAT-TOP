import { notFound } from "next/navigation";
import { getCourses, getChaptersForCourse, type CourseChapter } from "@/lib/courses";
import { syncCurrentProfile } from "@/lib/profile";
import { isAdminLevel } from "@/lib/roles";
import { CourseEditor } from "@/components/admin/CourseEditor";

// getCourses() is the same public read the /courses page uses - it has no
// role check of its own, so this page needs one. Owner/Admin only; mentors
// land in /app/admin/messages instead (see src/app/app/admin/layout.tsx).
export default async function AdminCoursesPage() {
  const profile = await syncCurrentProfile();
  if (!isAdminLevel(profile.role)) notFound();

  const courses = await getCourses();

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
        <CourseEditor courses={courses} chaptersByCourse={chaptersByCourse} />
      </div>
    </div>
  );
}

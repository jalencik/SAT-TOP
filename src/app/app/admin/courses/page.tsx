import {
  getCourses,
  getChaptersForCourse,
  getResourcesForCourse,
  type CourseChapter,
  type CourseResource,
} from "@/lib/courses";
import { CourseEditor } from "@/components/admin/CourseEditor";

export default async function AdminCoursesPage() {
  const courses = await getCourses();

  // At most a handful of courses, so per-course chapter/resource reads are
  // fine here - this is an admin screen, not a hot path.
  const [chapterLists, resourceLists] = await Promise.all([
    Promise.all(courses.map((course) => getChaptersForCourse(course.id))),
    Promise.all(courses.map((course) => getResourcesForCourse(course.id))),
  ]);
  const chaptersByCourse: Record<string, CourseChapter[]> = {};
  const resourcesByCourse: Record<string, CourseResource[]> = {};
  courses.forEach((course, i) => {
    chaptersByCourse[course.id] = chapterLists[i];
    resourcesByCourse[course.id] = resourceLists[i];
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
        <CourseEditor
          courses={courses}
          chaptersByCourse={chaptersByCourse}
          resourcesByCourse={resourcesByCourse}
        />
      </div>
    </div>
  );
}

import Link from "next/link";
import {
  buildEnrollUrl,
  formatPrice,
  getCourses,
  type CourseSubject,
} from "@/lib/courses";

// Without this the page inherited the site-wide default, so every browser tab
// and every shared link to /courses read "SAT TOP — Reach your Summit" with no
// clue it was the courses page.
export const metadata = { title: "Courses" };

const TABS: { subject: CourseSubject; label: string }[] = [
  { subject: "math", label: "Math" },
  { subject: "english", label: "English" },
];

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string }>;
}) {
  const { subject: rawSubject } = await searchParams;
  const activeSubject: CourseSubject = rawSubject === "english" ? "english" : "math";
  const courses = await getCourses(activeSubject);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="font-heading text-2xl text-text">Courses</h1>
      <p className="mt-1 text-sm text-text-2">
        Recorded lessons. Enroll through Telegram - no card, no checkout.
      </p>

      <div className="mt-6 flex gap-2 border-b border-divider" role="tablist">
        {TABS.map((tab) => {
          const isActive = tab.subject === activeSubject;
          return (
            <Link
              key={tab.subject}
              href={`/courses?subject=${tab.subject}`}
              role="tab"
              aria-selected={isActive}
              className={`flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
                isActive
                  ? "border-blue text-text"
                  : "border-transparent text-text-2"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <ul className="mt-6 flex flex-col gap-3">
        {courses.map((course) => (
          <li
            key={course.id}
            className="rounded-control border border-divider bg-surface p-4"
          >
            <Link
              href={`/courses/${course.id}`}
              className="block text-base font-medium text-text"
            >
              {course.title}
            </Link>
            <p className="mt-1 text-sm text-text-2">{course.teacherName}</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="font-heading text-lg text-text">
                {formatPrice(course.price, course.currency)}
              </span>
              <a
                href={buildEnrollUrl(course)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent"
              >
                Enroll
              </a>
            </div>
          </li>
        ))}
        {courses.length === 0 && (
          <li className="rounded-control border border-divider bg-surface p-4 text-sm text-text-2">
            No {activeSubject} courses yet.
          </li>
        )}
      </ul>
    </main>
  );
}

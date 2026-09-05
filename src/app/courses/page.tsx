import Link from "next/link";
import { formatPrice, getCourses, type Course, type CourseSubject } from "@/lib/courses";
import { CourseCover } from "@/components/app/CourseCover";

// Without this the page inherited the site-wide default, so every browser tab
// and every shared link to /courses read "SAT TOP — Reach your Summit" with no
// clue it was the courses page.
//
// The canonical is the important addition. The root layout used to declare
// `alternates: { canonical: "/" }`, and Next inherits that value literally
// rather than re-resolving it per route - so this page was telling Google
// "the canonical version of /courses is the homepage", i.e. asking for its
// own removal from the index. Every public page now names its own path.
//
// The description is its own too. All four public sub-pages shared the one
// layout fallback, so Google saw four different pages describing themselves
// identically - which is exactly the signal that gets a page treated as a
// near-duplicate of another.
//
// The images entry is not optional. Next does not deep-merge openGraph
// between layout and page: this block replaces the root layout's wholesale,
// so without repeating the image here the page ships og:title and og:url and
// NO og:image - measured on production 2026-09-05 on 32 of 37 sitemap pages.
// Same asset as src/app/layout.tsx, never a second copy.
export const metadata = {
  title: "SAT Courses with Uzbek Mentors",
  description:
    "Live SAT courses taught in Uzbek by mentors who have sat the exam - Math and Reading & Writing, with recorded lessons you can rewatch and a quiz after each chapter.",
  alternates: { canonical: "/courses" },
  openGraph: {
    title: "SAT Courses with Uzbek Mentors · SAT TOP",
    description:
      "Live SAT courses taught in Uzbek by mentors who have sat the exam - Math and Reading & Writing, with recorded lessons and a quiz after each chapter.",
    url: "https://sattop.uz/courses",
    images: [
      {
        url: "/hero-summit.webp",
        width: 1448,
        height: 1086,
        alt: "SAT TOP — Digital SAT practice platform",
      },
    ],
  },
};

type Tab = "all" | CourseSubject;

const TABS: { tab: Tab; label: string }[] = [
  { tab: "all", label: "All" },
  { tab: "math", label: "Math" },
  { tab: "english", label: "English" },
];

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string }>;
}) {
  const { subject: rawSubject } = await searchParams;
  const activeTab: Tab =
    rawSubject === "math" || rawSubject === "english" ? rawSubject : "all";

  // One read, filtered in memory for the "All" tab - three tabs sharing one
  // query is simpler than branching the fetch, and the catalog is small
  // enough (a handful of courses) that this never matters for load time.
  // publishedOnly: a draft course (see src/lib/courses.ts CourseStatus) is
  // only visible from the admin panel, not this public listing.
  const allCourses = await getCourses(undefined, { publishedOnly: true });
  const courses =
    activeTab === "all" ? allCourses : allCourses.filter((c) => c.subject === activeTab);

  return (
    // A <div>, not a <main>: signed in, this page renders inside
    // AppShellClient's <main> (see courses/layout.tsx), and a nested <main> is
    // invalid HTML that hands a screen reader two "main" landmarks to choose
    // between. The layout supplies the single <main> for signed-out visitors.
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="font-heading text-2xl text-text">Courses</h1>
      <p className="mt-1 text-sm text-text-2">
        Recorded lessons from real SAT TOP teachers. Watch right here on the site.
      </p>

      <div className="mt-6 flex gap-2 border-b border-divider" role="tablist">
        {TABS.map(({ tab, label }) => {
          const isActive = tab === activeTab;
          const count = tab === "all" ? allCourses.length : allCourses.filter((c) => c.subject === tab).length;
          return (
            <Link
              key={tab}
              href={tab === "all" ? "/courses" : `/courses?subject=${tab}`}
              role="tab"
              aria-selected={isActive}
              className={`flex min-h-11 items-center gap-1.5 border-b-2 px-4 text-sm font-medium transition-colors ${
                isActive ? "border-blue text-text" : "border-transparent text-text-2 hover:text-text"
              }`}
            >
              {label}
              <span className="text-xs text-text-3">{count}</span>
            </Link>
          );
        })}
      </div>

      {courses.length > 0 ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course, i) => (
            <CourseCard key={course.id} course={course} index={i} />
          ))}
        </ul>
      ) : (
        <EmptyState tab={activeTab} />
      )}
    </div>
  );
}

function CourseCard({ course, index = 0 }: { course: Course; index?: number }) {
  return (
    <li
      className="animate-rise flex flex-col overflow-hidden rounded-[2px] border border-divider bg-surface transition-colors hover:border-input-border"
      style={{ animationDelay: `${Math.min(index, 6) * 40}ms` }}
    >
      <CourseCover subject={course.subject} coverUrl={course.coverUrl} />
      <div className="flex flex-1 flex-col p-4">
        <Link href={`/courses/${course.id}`} className="block text-base font-medium text-text">
          {course.title}
        </Link>
        <p className="mt-1 text-sm text-text-2">
          {course.teacherName}
          {course.teacherTitle && <span className="text-text-3"> · {course.teacherTitle}</span>}
        </p>
        {course.summary && (
          <p className="mt-2 line-clamp-2 text-sm text-text-2">{course.summary}</p>
        )}

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="font-heading text-lg text-text">
              {course.price === 0 ? "Free" : formatPrice(course.price, course.currency)}
            </span>
            <Link
              href={`/courses/${course.id}`}
              className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent transition-[filter] hover:brightness-110"
            >
              Watch
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
}

function EmptyState({ tab }: { tab: Tab }) {
  const label = tab === "all" ? "" : tab === "math" ? "Math " : "English ";
  return (
    <div className="mt-6 rounded-[2px] border border-divider bg-surface p-8 text-center">
      <p className="text-sm text-text-2">
        No {label}courses yet. Check back soon, or message us on{" "}
        <a
          href="https://t.me/SAT_Top"
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue hover:underline"
        >
          Telegram
        </a>
        .
      </p>
    </div>
  );
}

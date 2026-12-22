import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { canOpenBooks, listBooks } from "@/lib/books";
import { formatPrice, getCourses, type Course } from "@/lib/courses";
import { syncCurrentProfile } from "@/lib/profile";
import { SITE_URL } from "@/lib/site-url";
import { BookCard } from "@/components/books/BookCard";
import { CourseCover } from "@/components/app/CourseCover";
import { CourseCatalog, type CourseTab } from "@/components/app/CourseCatalog";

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
//
// THE DESCRIPTION IS CHECKED AGAINST THE CATALOGUE, NOT WRITTEN FROM HOPE.
// The previous one read "Live SAT courses taught in Uzbek by mentors who have
// sat the exam - Math and Reading & Writing, with recorded lessons you can
// rewatch and a quiz after each chapter." Three of its clauses were false.
// Queried live 2026-09-06: the catalogue holds ONE published course
// ("Desmos lesson", subject 'math', price 0), one chapter and one quiz.
//
//   "Live"                  - every course is a recorded video embed. The
//                             page's own <p> below says so in the same breath.
//   "Reading & Writing"     - zero courses with subject 'english'. Promising a
//                             subject that is not there is the clause a
//                             student notices, and it is the one Google shows.
//   "a quiz after each chapter" - course_quizzes is keyed on course_id, not
//                             chapter_id. One quiz per course, whatever its
//                             chapter count.
//
// What replaced them is what the schema guarantees rather than what today's
// single row happens to be, so the text does not go stale the moment a second
// course is published: video lessons (courses.video_id), by our own mentors
// (courses.teacher_name), free (courses.price - see the caveat below), chapter
// links into the video (course_chapters.start_time_sec, which the detail page
// turns into ?t=), and a quiz (course_quizzes).
//
// AND THEN THE REPLACEMENT WAS WRONG TOO (2026-09-10). What went in on
// 2026-09-06 kept a quiz - "a quiz to check what stuck" - on the reasoning
// that course_quizzes guarantees one per course. It guarantees a TABLE, not a
// row. Counted in production on 2026-09-10: two published courses, zero rows
// in course_quiz_questions, zero rows in course_resources. The same clause was
// taken off the landing page's feature card that day
// (src/components/landing/Features.tsx) and this copy was missed - so the
// promise went on shipping in the one text a student reads BEFORE they ever
// reach the site, and in the preview a shared link renders in Telegram.
//
// It is gone now, and chapter markers are hedged exactly the way that card
// hedges them: chapters are rows too, and a lesson may have none.
//
// Both sentences below are held against the same registry of capabilities that
// guards the feature grid (tests/truth.test.ts), so the card and the snippet
// can no longer drift apart without a test failing.
//
// ONE THING TO RECHECK: "free" is true because every published course has
// price 0 and the owner's decision was that courses stay open with no
// enrolment gate. It is also true of the code, which is what the test pins:
// /courses/[id] mounts the player with no price, no payment and no sign-in in
// front of it. The schema still carries price and currency and the cards below
// still render a price, so if a paid course is ever published this word and
// that card contradict each other - change them together.
export const metadata = {
  title: "SAT Courses with Uzbek Mentors",
  description:
    "SAT TOP's course catalogue: video lessons recorded by our own mentors, free to watch on the site, with chapter markers where a lesson has them.",
  alternates: { canonical: "/courses" },
  openGraph: {
    title: "SAT Courses with Uzbek Mentors · SAT TOP",
    description:
      "Video lessons recorded by SAT TOP's own mentors, free to watch on the site, with chapter markers where a lesson has them, so you can jump to the part you need.",
    url: `${SITE_URL}/courses`,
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

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string }>;
}) {
  // One read of each, for every tab. It always was one read - the page fetched
  // the whole catalogue and filtered it in memory - so the round trip each tab
  // used to cost was buying a second copy of two rows the browser already
  // had. Measured 2026-09-10: 719-1287 ms per tap, for 548 bytes.
  // publishedOnly: a draft course (see src/lib/courses.ts CourseStatus) is
  // only visible from the admin panel, not this public listing. listBooks
  // leaves draft books out for the same reason.
  const [{ subject: rawSubject }, allCourses, books, booksOpen] = await Promise.all([
    searchParams,
    getCourses(undefined, { publishedOnly: true }),
    listBooks(),
    booksAreOpen(),
  ]);
  // Read once, to SEED the tab strip - not to choose what is fetched. A
  // shared or bookmarked /courses?subject=english still opens on English;
  // from then on the tab is client state and costs nothing. See
  // CourseCatalog.tsx for why a search-param tab can never be prefetched.
  const initialTab: CourseTab =
    rawSubject === "math" || rawSubject === "english" ? rawSubject : "all";

  return (
    // A <div>, not a <main>: signed in, this page renders inside
    // AppShellClient's <main> (see courses/layout.tsx), and a nested <main> is
    // invalid HTML that hands a screen reader two "main" landmarks to choose
    // between. The layout supplies the single <main> for signed-out visitors.
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="font-heading text-2xl text-text">Courses</h1>
      <p className="mt-1 text-sm text-text-2">
        {books.length > 0
          ? "Our own books for students on a SAT TOP course, and recorded lessons anyone can watch here."
          : "Recorded lessons from real SAT TOP teachers. Watch right here on the site."}
      </p>

      {/* Every card is rendered HERE, on the server, once - the phone is sent
          finished markup rather than course rows plus the code to build them.
          CourseCatalog only decides which of them the panel shows, so a tab
          is a re-render of a list already in memory and not a request. */}
      <CourseCatalog
        initialTab={initialTab}
        items={[
          ...books.map((book) => ({
            id: `book-${book.id}`,
            kind: "book" as const,
            subject: book.subject,
            card: <BookCard key={book.id} book={book} open={booksOpen} />,
          })),
          ...allCourses.map((course) => ({
            id: course.id,
            kind: "video" as const,
            subject: course.subject,
            card: <CourseCard key={course.id} course={course} />,
          })),
        ]}
      />
    </div>
  );
}

// Whether the books are open for whoever is looking. A visitor who has not
// signed in gets the same closed cover as a student who is not on the course:
// signing in is the next step for both.
async function booksAreOpen(): Promise<boolean> {
  const { userId } = await auth();
  if (!userId) return false;
  const profile = await syncCurrentProfile();
  return canOpenBooks(profile.email, profile.role);
}

function CourseCard({ course }: { course: Course }) {
  return (
    <li
      className="animate-rise flex flex-col overflow-hidden rounded-[2px] border border-divider bg-surface transition-colors hover:border-input-border"
    >
      <CourseCover subject={course.subject} coverUrl={course.coverUrl} />
      <div className="flex flex-1 flex-col p-4">
        {/* min-h-11, and it is the 44x44 rule rather than taste. This was
            `block text-base`: a 16px line in a 24px line-box, so the course
            title - the most obvious thing to tap on the card, and the one a
            student aims for first - was a 24px-tall target at every width, 20
            short of the minimum CLAUDE.md sets for every interactive element.
            flex + items-center keeps the title optically where it was while
            the hit area grows around it, and a two-line title simply makes
            the box taller than the minimum. */}
        {/* prefetch, not the default `auto`. /courses/[id] is a dynamic route
            (its layout reads auth()), so on `auto` Next stops the prefetch at
            the segment's loading.tsx and the student still pays for the whole
            read AFTER the tap - measured 2026-09-10 at 2,461 ms of serial
            reads behind that boundary. prefetch fetches the dynamic payload
            too, so the course is usually already in the router cache by the
            time the card is pressed. Two links, one destination: Next dedupes
            them into a single prefetch. */}
        <Link
          href={`/courses/${course.id}`}
          prefetch
          className="flex min-h-11 items-center text-base font-medium text-text"
        >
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
              prefetch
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

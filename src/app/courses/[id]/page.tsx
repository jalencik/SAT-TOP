import { Suspense, cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import {
  getChaptersForCourse,
  getCourseById,
  getResourcesForCourse,
  type Course,
} from "@/lib/courses";
import { getQuizForCourse, getQuizQuestions } from "@/lib/course-quiz";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";
import { CourseQuiz } from "@/components/app/CourseQuiz";
import { BackLink } from "@/components/app/BackLink";
import { ArrowRightIcon } from "@/components/app/icons";
import { CoursePlayer } from "@/components/courses/CoursePlayer";
import { getT } from "@/lib/i18n/server";

// generateMetadata and the page both need the course. React's cache() dedupes
// the two reads within one request - Next only does that for fetch(), and the
// Supabase client does not go through fetch in a way Next can memoise.
const getCourse = cache(getCourseById);

// Until 2026-09-05 this page had no metadata of its own, so the one course
// listed in the sitemap served the homepage <title>, the root description and
// og:url=https://sattop.uz - a share of a course link previewed as a share of
// the site. Everything here comes from the course row itself. Nothing is
// invented: no price, no rating, no student count (CLAUDE.md forbids
// statistics in the UI, and a share preview is UI).
function describeCourse(course: Course): string {
  const subject = course.subject === "math" ? "Math" : "English";
  const summary = course.summary.trim();
  if (summary.length === 0) {
    return `${course.title} — a recorded SAT ${subject} course by ${course.teacherName} on SAT TOP.`;
  }
  // Search results cut descriptions at roughly 160 characters. Trim on a word
  // boundary rather than mid-word, and only when the summary actually runs
  // over - a short summary is shown whole.
  const MAX = 160;
  if (summary.length <= MAX) return summary;
  const cut = summary.slice(0, MAX - 1);
  const atWord = cut.slice(0, cut.lastIndexOf(" "));
  return `${atWord.replace(/[,;:.]+$/, "")}…`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const course = await getCourse(id);
  // A draft or a missing id returns nothing here and lets the page's own
  // notFound() produce the 404 - metadata must not describe a course the
  // page is about to refuse to show.
  if (!course || course.status === "draft") return {};
  const description = describeCourse(course);
  return {
    title: course.title,
    description,
    alternates: { canonical: `/courses/${course.id}` },
    openGraph: {
      title: `${course.title} · SAT TOP`,
      description,
      url: `${SITE_URL}/courses/${course.id}`,
      // Next does not deep-merge openGraph: this block replaces the root
      // layout's wholesale, images included, so the site image has to be
      // named again here. Same asset as src/app/layout.tsx.
      images: [SHARE_PICTURE],
    },
  };
}

export default async function CourseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t: startParam } = await searchParams;

  const course = await getCourse(id);
  // A draft is only reachable from the admin panel - a direct link to one
  // (e.g. shared before it was ready) 404s the same as a course that never
  // existed, rather than leaking unpublished content.
  if (!course || course.status === "draft") notFound();

  // TWO WAVES, NOT THREE, AND THE VIDEO IS IN THE FIRST TWO.
  //
  // The owner: "it is taking too much to actually enter the course as well
  // man". Measured against the live database on 2026-09-10 this page ran
  // three reads strictly one after another before it rendered a single pixel:
  //
  //   getCourseById                              756 ms
  //   Promise.all(chapters, resources, quiz)   1,288 ms
  //   getQuizQuestions                           416 ms
  //   ----------------------------------------------- 2,461 ms
  //
  // Only the first has to be first: notFound() gates everything else on it.
  // The third was the worst of them - it waited on quiz.id, so it could not
  // join the wave above it, and it feeds a block that sits BELOW the video,
  // below the chapters and below the resources. On a 375px phone it is off
  // the bottom of the screen when the page opens. Counted the same day:
  // course_quiz_questions holds ZERO rows site-wide, so on today's catalogue
  // that read could only ever come back empty and delay the lesson.
  //
  // It is a streamed boundary now (see CourseQuizSection below), so the video
  // paints as soon as its own chapters arrive and the quiz arrives when it
  // arrives. auth() went with it: it is read only to decide whether the quiz
  // shows a sign-in prompt, and nothing above the boundary needs it.
  const [chapters, resources, t] = await Promise.all([
    getChaptersForCourse(course.id),
    getResourcesForCourse(course.id),
    getT(),
  ]);
  const parsedT = startParam !== undefined ? Number(startParam) : NaN;
  const startTimeSec =
    Number.isFinite(parsedT) && parsedT >= 0 ? parsedT : course.startTimeSec;

  return (
    // A <div> for the same reason as the catalogue page - see its comment and
    // courses/layout.tsx: the one <main> comes from the shell when signed in
    // and from the layout when signed out.
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/courses" label={t("Courses")} />

      {/* Only a picture somebody uploaded. The drawing a card shows in its
          place, play mark and all, looked like a second player right above the
          real one, and it pushed the video down the phone. */}
      {course.coverUrl && (
        <div className="relative mt-2 mb-4 h-24 overflow-hidden rounded-card">
          <Image
            src={course.coverUrl}
            alt=""
            fill
            sizes="(min-width: 768px) 728px, 100vw"
            className="object-cover"
          />
        </div>
      )}

      <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{course.title}</h1>
      <p className="mt-1 text-text-2">
        {course.teacherName}
        {course.teacherTitle && <span className="text-text-3"> · {course.teacherTitle}</span>}
      </p>
      {course.summary && <p className="mt-3 text-text-2">{course.summary}</p>}

      {/* The player and the chapter list are one client component now. Each
          chapter used to be a <Link> back to this page with a new ?t=, so
          skipping ninety seconds into a lesson cost an RSC round trip and
          re-ran every read below - the course, its chapters, the quiz and the
          quiz's questions - to change a number the browser already had.
          ?t= still works as a deep link: it seeds the player here, and the
          player keeps the address bar in step with replaceState. */}
      <CoursePlayer
        courseId={course.id}
        videoId={course.videoId}
        title={course.title}
        chapters={chapters}
        initialStartTimeSec={startTimeSec}
      />

      {resources.length > 0 && (
        <section aria-labelledby="resources-title" className="mt-8">
          <h2 id="resources-title" className="font-heading text-lg font-semibold text-text">
            {t("Resources")}
          </h2>
          <ul className="mt-3 overflow-hidden rounded-card bg-surface">
            {resources.map((resource) => (
              <li key={resource.id} className="border-t border-divider first:border-t-0">
                <a
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-13 items-center gap-3 px-4 py-2 text-text hover:bg-lift"
                >
                  <span className="min-w-0 flex-1 break-words">{resource.title}</span>
                  <span className="shrink-0 text-sm text-text-2">
                    {resource.kind === "pdf" ? "PDF" : t("Link")}
                  </span>
                  {/* Up and out: it opens beside the lesson, not in its place. */}
                  <ArrowRightIcon className="h-5 w-5 shrink-0 -rotate-45 text-text-3" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* fallback={null}, deliberately, and not a skeleton. A skeleton is the
          right answer when the content is certain to arrive - it holds the
          shape so nothing jumps. Here the content usually does NOT arrive:
          most courses have no quiz at all, so a placeholder quiz card would
          promise a section that then vanishes, which is worse than a section
          that simply appears. It is below the fold at 375px either way. */}
      <Suspense fallback={null}>
        <CourseQuizSection courseId={course.id} />
      </Suspense>
    </div>
  );
}

// Everything the quiz needs, read inside its own boundary so the lesson above
// it never waits on any of it. auth() and the quiz row do not depend on each
// other, so they go out together; the questions need quiz.id and cannot.
async function CourseQuizSection({ courseId }: { courseId: string }) {
  const [{ userId }, quiz, t] = await Promise.all([auth(), getQuizForCourse(courseId), getT()]);
  if (!quiz) return null;
  const quizQuestions = await getQuizQuestions(quiz.id);
  if (quizQuestions.length === 0) return null;
  // The link stands where the language puts it: before the words in English,
  // at the end in Uzbek. {link} is left in the line for the link to replace.
  const [signInBefore, signInAfter = ""] = t("{link} to take this quiz.").split("{link}");

  return (
    <div className="mt-8">
      {userId ? (
        <CourseQuiz quizId={quiz.id} title={quiz.title} questions={quizQuestions} />
      ) : (
        // Less at the foot: the link in the last line is 44px tall and brings
        // its own space.
        <div className="rounded-card bg-surface p-4 pb-1.5 sm:p-5 sm:pb-2.5">
          <h2 className="font-heading text-lg font-semibold text-text">{quiz.title}</h2>
          <p className="text-text-2">
            {/* Carries the way back. A bare /sign-in dropped the student
                on the dashboard afterwards, so someone who was reading a
                course, hit the quiz and signed in to take it landed
                somewhere else entirely and had to find their way back to
                the course, the chapter and the quiz on their own. The
                sign-in page uses fallbackRedirectUrl rather than
                forceRedirectUrl precisely so a deep link like this one is
                honoured. */}
            {signInBefore}
            <Link
              href={`/sign-in?redirect_url=${encodeURIComponent(`/courses/${courseId}`)}`}
              className="inline-flex min-h-11 items-center text-blue hover:underline"
            >
              {t("Sign in")}
            </Link>
            {signInAfter}
          </p>
        </div>
      )}
    </div>
  );
}

import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import {
  buildEmbedUrl,
  getChaptersForCourse,
  getCourseById,
  getResourcesForCourse,
} from "@/lib/courses";
import { getQuizForCourse, getQuizQuestions } from "@/lib/course-quiz";
import { CourseCover } from "@/components/app/CourseCover";
import { CourseQuiz } from "@/components/app/CourseQuiz";
import { BackLink } from "@/components/app/BackLink";

export default async function CourseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t } = await searchParams;

  const course = await getCourseById(id);
  // A draft is only reachable from the admin panel - a direct link to one
  // (e.g. shared before it was ready) 404s the same as a course that never
  // existed, rather than leaking unpublished content.
  if (!course || course.status === "draft") notFound();

  const { userId } = await auth();
  const [chapters, resources, quiz] = await Promise.all([
    getChaptersForCourse(course.id),
    getResourcesForCourse(course.id),
    getQuizForCourse(course.id),
  ]);
  const quizQuestions = quiz ? await getQuizQuestions(quiz.id) : [];
  const parsedT = t !== undefined ? Number(t) : NaN;
  const startTimeSec =
    Number.isFinite(parsedT) && parsedT >= 0 ? parsedT : course.startTimeSec;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <BackLink href="/courses" label="Courses" />

      <div className="mt-4 overflow-hidden rounded-[2px] border border-divider bg-surface">
        <CourseCover subject={course.subject} coverUrl={course.coverUrl} heightClassName="h-16" />
      </div>

      <h1 className="font-heading mt-4 text-2xl text-text">{course.title}</h1>
      <p className="mt-1 text-sm text-text-2">
        {course.teacherName}
        {course.teacherTitle && <span className="text-text-3"> · {course.teacherTitle}</span>}
      </p>
      {course.summary && <p className="mt-3 text-sm leading-6 text-text-2">{course.summary}</p>}

      {/* key forces the iframe to remount (and reload at the new start
          time) when a chapter link is clicked - a plain src change alone
          would not restart the embedded player. */}
      <div className="mt-5 aspect-video w-full overflow-hidden rounded-control bg-surface">
        <iframe
          key={startTimeSec}
          src={buildEmbedUrl(course.videoId, startTimeSec)}
          title={course.title}
          className="h-full w-full"
          allow="accelerometer; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>

      {chapters.length > 0 && (
        <div className="mt-5">
          <h2 className="text-sm font-medium text-text-2">Chapters</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  href={`/courses/${course.id}?t=${chapter.startTimeSec}`}
                  className={`flex min-h-11 items-center rounded-control border px-3 text-sm transition-colors ${
                    chapter.startTimeSec === startTimeSec
                      ? "border-blue text-text"
                      : "border-divider text-text-2 hover:border-input-border hover:text-text"
                  }`}
                >
                  {chapter.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {resources.length > 0 && (
        <div className="mt-5">
          <h2 className="text-sm font-medium text-text-2">Resources</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {resources.map((resource) => (
              <li key={resource.id}>
                <a
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center gap-3 rounded-[2px] border border-divider bg-surface px-3 text-sm text-text transition-colors hover:border-input-border"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-divider text-[10px] font-medium tracking-wide text-text-3 uppercase">
                    {resource.kind}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{resource.title}</span>
                  <span aria-hidden className="shrink-0 text-text-3">
                    ↗
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {quiz && quizQuestions.length > 0 && (
        <div className="mt-5">
          {userId ? (
            <CourseQuiz quizId={quiz.id} title={quiz.title} questions={quizQuestions} />
          ) : (
            <div className="rounded-[2px] border border-divider bg-surface p-4">
              <h2 className="text-sm font-medium text-text-2">{quiz.title}</h2>
              <p className="mt-2 text-sm text-text-2">
                <Link href="/sign-in" className="text-blue hover:underline">
                  Sign in
                </Link>{" "}
                to take this quiz.
              </p>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

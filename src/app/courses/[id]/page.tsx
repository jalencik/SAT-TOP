import { notFound } from "next/navigation";
import Link from "next/link";
import {
  buildEmbedUrl,
  buildEnrollUrl,
  formatPrice,
  getChaptersForCourse,
  getCourseById,
} from "@/lib/courses";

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
  if (!course) notFound();

  const chapters = await getChaptersForCourse(course.id);
  const parsedT = t !== undefined ? Number(t) : NaN;
  const startTimeSec =
    Number.isFinite(parsedT) && parsedT >= 0 ? parsedT : course.startTimeSec;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <Link href="/courses" className="text-sm text-text-2">
        ← Courses
      </Link>

      <h1 className="font-heading mt-3 text-2xl text-text">{course.title}</h1>
      <p className="mt-1 text-sm text-text-2">{course.teacherName}</p>

      {/* key forces the iframe to remount (and reload at the new start
          time) when a chapter link is clicked - a plain src change alone
          would not restart the embedded player. */}
      <div className="mt-4 aspect-video w-full overflow-hidden rounded-control bg-surface">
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
        <div className="mt-4">
          <h2 className="text-sm font-medium text-text-2">Jump to</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  href={`/courses/${course.id}?t=${chapter.startTimeSec}`}
                  className={`flex min-h-11 items-center rounded-control border px-3 text-sm ${
                    chapter.startTimeSec === startTimeSec
                      ? "border-blue text-text"
                      : "border-divider text-text-2"
                  }`}
                >
                  {chapter.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 flex items-center justify-between gap-3 border-t border-divider pt-4">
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
    </main>
  );
}

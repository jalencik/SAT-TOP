import { COURSES, buildTelegramLink, courseEnrollMessage } from "@/lib/landing-data";

function formatUzs(amount: number): string {
  return `${new Intl.NumberFormat("uz-UZ").format(amount)} so'm`;
}

export function Courses() {
  return (
    <section className="bg-canvas px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <p className="font-heading text-sm font-semibold uppercase tracking-wide text-text-3">
          Courses
        </p>
        <h2 className="mt-4 max-w-2xl font-heading text-3xl font-semibold leading-tight text-text sm:text-4xl">
          Pick a course, start this week.
        </h2>

        {COURSES.length === 0 ? (
          <div className="mt-12 border border-dashed border-input-border px-6 py-10 text-text-2">
            <p className="font-medium text-text">Courses are on the way.</p>
            <p className="mt-2 max-w-md text-sm">
              This section will show real course names, descriptions, and
              prices, each with a working Enroll button.
            </p>
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {COURSES.map((course) => (
              <div key={course.name} className="flex flex-col border border-divider bg-surface p-6">
                <h3 className="font-heading text-xl font-semibold text-text">
                  {course.name}
                </h3>
                <p className="mt-3 flex-1 text-sm leading-6 text-text-2">
                  {course.description}
                </p>
                <p className="mt-4 font-heading text-2xl font-semibold text-text">
                  {formatUzs(course.priceUzs)}
                </p>
                <a
                  href={buildTelegramLink(courseEnrollMessage(course.name))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-[2px] bg-blue-button px-6 text-base font-medium text-on-accent hover:brightness-110"
                >
                  Enroll
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

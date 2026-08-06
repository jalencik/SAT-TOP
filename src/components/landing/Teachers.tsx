import Image from "next/image";
import { TEACHERS, buildTelegramLink, teacherBookingMessage } from "@/lib/landing-data";

export function Teachers() {
  return (
    <section className="bg-canvas px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <p className="font-heading text-sm font-semibold uppercase tracking-wide text-text-3">
          Teachers
        </p>
        <h2 className="mt-4 max-w-2xl font-heading text-3xl font-semibold leading-tight text-text sm:text-4xl">
          Who you&apos;ll actually learn from.
        </h2>

        {TEACHERS.length === 0 ? (
          <div className="mt-12 border border-dashed border-input-border px-6 py-10 text-text-2">
            <p className="font-medium text-text">Teacher profiles are on the way.</p>
            <p className="mt-2 max-w-md text-sm">
              This section will show each teacher&apos;s photo, real SAT
              score, students taught, and verified results.
            </p>
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2">
            {TEACHERS.map((teacher) => (
              <div key={teacher.name} className="border border-divider bg-surface p-6">
                <Image
                  src={teacher.photoUrl}
                  alt={teacher.name}
                  width={96}
                  height={96}
                  className="h-24 w-24 rounded-[2px] object-cover"
                />
                <h3 className="mt-4 font-heading text-xl font-semibold text-text">
                  {teacher.name}
                </h3>
                <dl className="mt-3 space-y-1 text-sm text-text-2">
                  <div className="flex justify-between">
                    <dt>SAT score</dt>
                    <dd className="text-text">{teacher.satScore}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Students taught</dt>
                    <dd className="text-text">{teacher.studentsTaught}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-sm leading-6 text-text-2">
                  {teacher.verifiedResult}
                </p>
                <a
                  href={buildTelegramLink(teacherBookingMessage(teacher.name))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-[2px] bg-blue-button px-6 text-base font-medium text-on-accent hover:brightness-110"
                >
                  Book a lesson
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

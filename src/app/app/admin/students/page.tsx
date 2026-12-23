import Link from "next/link";
import { notFound } from "next/navigation";
import { AddCourseStudents } from "@/components/admin/AddCourseStudents";
import { CourseStudentRow } from "@/components/admin/CourseStudentRow";
import { BackLink } from "@/components/app/BackLink";
import { listCourseStudents } from "@/lib/course-students";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";

export const metadata = { title: "Admin: Course students" };

// WHO THE BOOKS ARE OPEN FOR. Paste the emails, and those students can open
// every book on the Courses page; everybody else sees the books and a lock.
//
// Its own guard, like every admin page: Next renders a layout and its page in
// parallel, so the layout's check alone would let the reads below run for a
// student who typed the address in.

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AdminCourseStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[]; q?: string | string[] }>;
}) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const params = await searchParams;
  const query = first(params.q).trim();
  const result = await listCourseStudents({ page: Number(first(params.page)) || 1, query });
  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
  const pageHref = (page: number) => {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    if (page > 1) search.set("page", String(page));
    return `/app/admin/students${search.size > 0 ? `?${search}` : ""}`;
  };

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Course students</h1>
      <p className="mt-1 max-w-prose text-text-2">
        The students here can open the SAT TOP books. Add the email each one signs in with.
      </p>

      {!result.ready ? (
        <p className="mt-6 rounded-card bg-orange/10 p-4 text-text-2">
          The books are not switched on in the database yet, so there is nobody to add them for. One
          file has to be run in Supabase first:{" "}
          <span className="break-all text-text">
            supabase/migrations/20261222120000_the_sat_top_books.sql
          </span>
        </p>
      ) : (
        <>
          <AddCourseStudents />

          <form method="get" action="/app/admin/students" className="mt-8 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="students-search" className="sr-only">
              Search by email
            </label>
            <input
              id="students-search"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search by email"
              className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
            />
            <button
              type="submit"
              className="min-h-11 shrink-0 rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
            >
              Search
            </button>
            {query && (
              <Link
                href="/app/admin/students"
                className="flex min-h-11 shrink-0 items-center px-2 text-sm text-text-2 hover:text-text"
              >
                Clear
              </Link>
            )}
          </form>

          <p className="mt-4 text-sm text-text-2">
            {result.total === 0
              ? query
                ? "Nobody on the list has that in their email."
                : "Nobody is on the list yet."
              : `${result.total.toLocaleString("en-US")} student${result.total === 1 ? "" : "s"}${query ? ` matching "${query}"` : ""}`}
          </p>
          {result.students.length > 0 && (
            <ul className="mt-3 divide-y divide-divider rounded-card bg-surface">
              {result.students.map((student) => (
                <CourseStudentRow key={student.key} student={student} />
              ))}
            </ul>
          )}
          {result.students.some((s) => s.openedAt === null) && (
            <p className="mt-3 max-w-prose text-sm text-text-2">
              &ldquo;Not opened yet&rdquo; can mean the email is spelled wrong, or that the student
              signs in with another one. The locked book shows a student the email they are using.
            </p>
          )}

          {lastPage > 1 && (
            <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-3">
              {result.page > 1 ? (
                <Link
                  href={pageHref(result.page - 1)}
                  className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                >
                  Previous
                </Link>
              ) : (
                <span aria-hidden="true" />
              )}
              <span className="text-sm text-text-2">
                Page {result.page} of {lastPage}
              </span>
              {result.page < lastPage ? (
                <Link
                  href={pageHref(result.page + 1)}
                  className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                >
                  Next
                </Link>
              ) : (
                <span aria-hidden="true" />
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

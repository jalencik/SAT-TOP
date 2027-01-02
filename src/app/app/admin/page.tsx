import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRightIcon } from "@/components/app/icons";
import { getAccountsSummary } from "@/lib/admin";
import { countUnreadThreadsForStaff } from "@/lib/support";
import { countCourseStudents } from "@/lib/course-students";
import { getCourses } from "@/lib/courses";
import { getCommunityAdminSummary } from "@/lib/community";
import { countUnresolvedClientErrors } from "@/lib/client-errors";
import { countLessonSignups } from "@/lib/lesson-signups-action";
import { syncCurrentProfile } from "@/lib/profile";
import { isAdminLevel, isStaffRole, mentorSubject } from "@/lib/roles";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = { title: "Admin" };

// Every staff role lands here with the same dashboard. The /app/admin layout
// turns students away with notFound(), and that is still what a student
// SEES - but Next renders a layout and its page in parallel, not layout
// first, so this page's data reads ran for every student who typed /app/admin
// into the address bar, and listAllThreads() (which re-checks the role
// itself) threw "Access denied" into the server log each time. The guard
// below is the same one every other admin page carries, placed before the
// reads so a student probe costs nothing and logs nothing. It is also the only
// check in front of the counts written in this file, which do not look at the
// role themselves.
// The only two differences for Math Mentor / English Mentor: no "Landing
// page" card (site content stays Developer/Owner only, see
// site-content-admin.ts) and the Video courses card is scoped to their own
// subject (mentorSubject), matching the same scoping /app/admin/courses
// itself enforces server-side.
//
// TILE ORDER IS BY HOW OFTEN THE OWNER NEEDS THEM, not by when each feature
// was built. The tiles that can ask him for something - Lesson sign-ups,
// Messages, Bug reports, Community - come first, because those are the only
// ones whose number going up means a person is waiting.
//
// Lesson sign-ups leads them. Everybody else on this page is already a
// student and will still be there tomorrow; somebody who left their phone
// number on a public page and has not been rung back is the one person here
// who leaves. It is the only tile that is money.
export default async function AdminOverviewPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();
  const admin = isAdminLevel(profile.role);
  const subject = mentorSubject(profile.role);

  // Three counts from SQL, not the whole roster: see listAccounts in admin.ts
  // for why fetching every profile on the admin home page stopped being viable.
  const [
    accounts,
    reports,
    openReports,
    threads,
    unreadThreads,
    courses,
    pastPapers,
    mocks,
    publishedMocks,
    community,
    clientErrors,
    lessonSignups,
    courseStudents,
  ] = await Promise.all([
    getAccountsSummary(),
    countRows("bug_reports"),
    countRows("bug_reports", "open"),
    countRows("support_threads"),
    countUnreadThreadsForStaff(),
    getCourses(subject ?? undefined),
    countPastPapers(),
    countRows("mocks"),
    countRows("mocks", "published"),
    getCommunityAdminSummary(),
    countUnresolvedClientErrors(),
    countLessonSignups(),
    countCourseStudents(),
  ]);
  const activeStudents = accounts.active;
  const publishedCourses = courses.filter((c) => c.status === "published").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">Admin</h1>
      <p className="mt-1 text-text-2">
        See who has signed up, reply to students, and check what is broken.
      </p>

      {admin && (
        <Link
          href="/app/admin/content"
          className="mt-6 flex items-center justify-between gap-4 rounded-card bg-surface p-5 hover:bg-lift"
        >
          <span>
            <span className="block text-sm text-text-2">Landing page</span>
            <span className="mt-0.5 block font-heading text-lg font-semibold text-text">
              Teachers, results, courses and prices
            </span>
            <span className="mt-0.5 block text-sm text-text-2">
              Edit what visitors read before they sign up
            </span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-text-2" />
        </Link>
      )}

      <Link
        href="/app/admin/pro"
        className={`flex items-center justify-between gap-4 rounded-card bg-surface p-5 hover:bg-lift ${admin ? "mt-4" : "mt-6"}`}
      >
        <span>
          <span className="block text-sm text-text-2">SAT TOP Pro</span>
          <span className="mt-0.5 block font-heading text-lg font-semibold text-text">
            Live lesson, teacher videos and the score promise
          </span>
          <span className="mt-0.5 block text-sm text-text-2">What Pro students see, and who has Pro</span>
        </span>
        <ChevronRightIcon className="h-5 w-5 shrink-0 text-text-2" />
      </Link>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          index={0}
          href="/app/admin/signups"
          title="Lesson sign-ups"
          value={lessonSignups}
          // Not highlighted, and that is honest rather than an oversight:
          // this is everybody who ever asked, not everybody still waiting.
          // Nothing records that a call was made yet, so colouring it would
          // be a warning that never goes out however many people he rings.
          note={
            lessonSignups === 0
              ? "nobody has asked yet"
              : "left a number for you to call back"
          }
        />
        <Card
          index={1}
          href="/app/admin/messages"
          title="Messages"
          value={unreadThreads}
          highlight={unreadThreads > 0}
          note={
            unreadThreads === 0
              ? `nothing waiting · ${threads} conversation${threads === 1 ? "" : "s"} so far`
              : `waiting for your reply, out of ${threads}`
          }
        />
        <Card
          index={2}
          href="/app/admin/bug-reports"
          title="Bug reports"
          value={openReports}
          highlight={openReports > 0}
          note={
            openReports === 0
              ? `nothing to fix · ${reports} reported so far`
              : `still to fix, out of ${reports} reported`
          }
        />
        <Card
          index={3}
          href="/app/admin/community"
          // The reports waiting, not the total ever posted. A message count
          // only ever goes up and never asks for anything, so this was the one
          // card on the page that could not tell the owner something needed
          // doing - while Messages and Bug reports beside it both can. The
          // totals move into the note.
          title="Community"
          value={community.openReports}
          highlight={community.openReports > 0}
          note={
            community.openReports === 0
              ? `nothing reported · ${community.totalMessages} message${community.totalMessages === 1 ? "" : "s"}, ${community.blockedCount} blocked`
              : `waiting to be looked at · ${community.blockedCount} blocked`
          }
        />
        <Card
          index={4}
          href="/app/admin/accounts"
          title="Accounts"
          value={accounts.registered}
          note={`signed up · ${activeStudents} have started practicing`}
        />
        <Card
          index={5}
          href="/app/admin/past-papers"
          title="Past papers"
          value={pastPapers.papers}
          note={`sittings · ${pastPapers.questions.toLocaleString("en-US")} question${
            pastPapers.questions === 1 ? "" : "s"
          } inside`}
        />
        <Card
          index={6}
          href="/app/admin/mocks"
          title="Mocks"
          value={mocks}
          note={mocks === 0 ? "none built yet" : `${publishedMocks} of them published`}
        />
        <Card
          index={7}
          href="/app/admin/courses"
          title="Video courses"
          value={courses.length}
          note={courses.length === 0 ? "none added yet" : `${publishedCourses} of them published`}
        />
        <Card
          index={8}
          href="/app/admin/students"
          title="Course students"
          value={courseStudents ?? "—"}
          note={
            courseStudents === null
              ? "the books are not switched on yet"
              : courseStudents === 0
                ? "nobody can open the books yet"
                : "can open the SAT TOP books"
          }
        />
        <Card
          index={9}
          href="/app/admin/errors"
          title="Errors"
          value={clientErrors}
          highlight={clientErrors > 0}
          note={
            clientErrors === 0
              ? "nothing broken right now"
              : `page${clientErrors === 1 ? "" : "s"} that failed for a student`
          }
        />
        {/* NOT A LINK, and deliberately dimmer than the ones above it. The
            page behind it says "Not built yet." in its own words - there is no
            admin-facing vocab bank data model at all yet - so a tile of the
            same size, weight and colour as the working ones was telling the
            owner he had one more tool than he has. Kept visible rather than
            deleted so the gap is a known gap, not a forgotten one. */}
        <div
          className="animate-rise block rounded-card bg-surface p-5 opacity-60"
          style={{ animationDelay: "400ms" }}
        >
          <p className="text-sm text-text-2">Vocabulary</p>
          <p className="mt-1 font-heading text-2xl font-semibold text-text-2">—</p>
          <p className="mt-0.5 text-sm text-text-2">Not built yet</p>
        </div>
      </div>
    </div>
  );
}

// TWO NUMBERS, COUNTED IN POSTGRES.
//
// This tile used to call listPastPapersAdmin(). That function assembles the
// whole past-paper content tree - every question's full stem_html, choices,
// correct_answer and rationale_html, paged 1000 rows at a time - and its own
// comment in src/lib/past-papers-admin.ts says as much. It is the right shape
// for /app/admin/past-papers, which renders that content. Here it was
// hundreds of kilobytes of exam HTML fetched to print "3" and "424", on the
// first screen the owner opens, on a mobile connection.
//
// head: true means PostgREST returns the count in a header and no rows at
// all, the same technique getSectionCounts uses on the student question-bank
// page. Declared below the component on purpose: tests/a11y.test.ts (ROLE-05)
// pins that the isStaffRole guard appears before the first Promise.all in
// this file, and a helper defined above it would take that position. Function
// declarations hoist, so the call site above still resolves.
async function countPastPapers(): Promise<{ papers: number; questions: number }> {
  const supabase = createServerSupabaseClient();
  const [papers, questions] = await Promise.all([
    supabase.from("past_papers").select("id", { count: "exact", head: true }),
    supabase.from("past_paper_questions").select("id", { count: "exact", head: true }),
  ]);
  if (papers.error) throw papers.error;
  if (questions.error) throw questions.error;
  return { papers: papers.count ?? 0, questions: questions.count ?? 0 };
}

// THE SAME, FOR THE NUMBERS ON MESSAGES, BUG REPORTS AND MOCKS.
//
// Those tiles loaded everything behind them to print how many there are: every
// report with its reporter and a signed link to each screenshot, every
// conversation with its student and up to 5,000 messages, every mock with its
// parts. Those lists leave no row out, so these are the same numbers.
//
// A failed read throws. Zero would tell the owner there is nothing to fix. The
// error says which count and carries the HTTP status, because a head request
// has no body to explain itself: a timeout is an error with no message, and a
// missing table is no error at all, only a null count.
async function countRows(
  table: "bug_reports" | "support_threads" | "mocks",
  status?: "open" | "published"
): Promise<number> {
  const all = createServerSupabaseClient().from(table).select("id", { count: "exact", head: true });
  const reply = await (status ? all.eq("status", status) : all);
  if (reply.error || reply.count === null) {
    const what = status ? `${status} ${table}` : table;
    throw new Error(`[admin] could not count ${what} (HTTP ${reply.status})`, { cause: reply.error });
  }
  return reply.count;
}

function Card({
  href,
  title,
  value,
  note,
  highlight = false,
  index = 0,
}: {
  href: string;
  title: string;
  value: number | string;
  note: string;
  highlight?: boolean;
  index?: number;
}) {
  // block, for the same reason as StatLink on the student dashboard: a
  // <Link> is an inline <a>, and an inline box with padding and a
  // background renders one background fragment per line rather than one
  // card, dropping those fragments on top of the text.
  return (
    <Link
      href={href}
      className="animate-rise block rounded-card bg-surface p-5 hover:bg-lift"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <p className="text-sm text-text-2">{title}</p>
      <p className={`mt-1 font-heading text-2xl font-semibold ${highlight ? "text-orange" : "text-text"}`}>{value}</p>
      <p className="mt-0.5 text-sm text-text-2">{note}</p>
    </Link>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccountsSummary, listBugReports } from "@/lib/admin";
import { countUnreadThreadsForStaff, listAllThreads } from "@/lib/support";
import { getCourses } from "@/lib/courses";
import { getCommunityAdminSummary } from "@/lib/community";
import { countUnresolvedClientErrors } from "@/lib/client-errors";
import { syncCurrentProfile } from "@/lib/profile";
import { isAdminLevel, isStaffRole, mentorSubject } from "@/lib/roles";
import { listPastPapersAdmin } from "@/lib/past-papers-admin";
import { listMocksAdmin } from "@/lib/mocks-admin";

// Every staff role lands here with the same dashboard. The /app/admin layout
// turns students away with notFound(), and that is still what a student
// SEES - but Next renders a layout and its page in parallel, not layout
// first, so this page's data reads ran for every student who typed /app/admin
// into the address bar, and listAllThreads() (which re-checks the role
// itself) threw "Access denied" into the server log each time. The guard
// below is the same one every other admin page carries, placed before the
// reads so a student probe costs nothing and logs nothing.
// The only two differences for Math Mentor / English Mentor: no "Landing
// page" card (site content stays Developer/Owner only, see
// site-content-admin.ts) and the Video courses card is scoped to their own
// subject (mentorSubject), matching the same scoping /app/admin/courses
// itself enforces server-side.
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
    threads,
    unreadThreads,
    courses,
    pastPapers,
    mocks,
    community,
    clientErrors,
  ] = await Promise.all([
    getAccountsSummary(),
    listBugReports(),
    listAllThreads(),
    countUnreadThreadsForStaff(),
    getCourses(subject ?? undefined),
    listPastPapersAdmin(),
    listMocksAdmin(),
    getCommunityAdminSummary(),
    countUnresolvedClientErrors(),
  ]);
  const pastPaperQuestionCount = pastPapers.reduce(
    (sum, p) => sum + p.sections.reduce((s, sec) => s + sec.questions.length, 0),
    0
  );
  const openReports = reports.filter((r) => r.status === "open").length;
  const activeStudents = accounts.active;
  const publishedMocks = mocks.filter((m) => m.status === "published").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Admin</h1>
      <p className="mt-1 text-text-2">Manage students, answer questions, and keep an eye on reported issues.</p>

      {admin && (
        <Link
          href="/app/admin/content"
          className="mt-6 flex items-center justify-between gap-4 rounded-[2px] border border-divider bg-surface p-5 transition-colors hover:border-blue"
        >
          <span>
            <span className="block text-sm text-text-2">Landing page</span>
            <span className="mt-0.5 block font-heading text-lg text-text">
              Teachers, results, courses and prices
            </span>
            <span className="mt-0.5 block text-xs text-text-3">
              Edit what visitors read before they sign up
            </span>
          </span>
          <span aria-hidden className="shrink-0 text-text-3">
            &rarr;
          </span>
        </Link>
      )}

      <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-4 ${admin ? "mt-4" : "mt-6"}`}>
        <Card
          index={0}
          href="/app/admin/accounts"
          title="Accounts"
          value={accounts.registered}
          note={`${activeStudents} practicing`}
        />
        <Card
          index={1}
          href="/app/admin/messages"
          title="Messages"
          value={unreadThreads}
          note={`unread of ${threads.length}`}
          highlight={unreadThreads > 0}
        />
        <Card
          index={2}
          href="/app/admin/bug-reports"
          title="Bug reports"
          value={openReports}
          note={`open of ${reports.length}`}
          highlight={openReports > 0}
        />
        <Card
          index={3}
          href="/app/admin/courses"
          title="Video courses"
          value={courses.length}
          note={
            courses.length === 0
              ? "none published yet"
              : `${courses.filter((c) => c.status === "published").length} published`
          }
        />
        <Card
          index={4}
          href="/app/admin/past-papers"
          title="Past papers"
          value={pastPapers.length}
          note={`${pastPaperQuestionCount} question${pastPaperQuestionCount === 1 ? "" : "s"}`}
        />
        <Card
          index={5}
          href="/app/admin/mocks"
          title="Mocks"
          value={mocks.length}
          note={`${publishedMocks} published`}
        />
        <Card
          index={6}
          href="/app/admin/community"
          title="Community"
          // The reports waiting, not the total ever posted. A message count
          // only ever goes up and never asks for anything, so this was the one
          // card on the page that could not tell the owner something needed
          // doing - while Messages and Bug reports beside it both can. The
          // totals move into the note.
          value={community.openReports}
          note={
            community.openReports === 0
              ? `${community.totalMessages} message${community.totalMessages === 1 ? "" : "s"}, ${community.blockedCount} blocked`
              : `report${community.openReports === 1 ? "" : "s"} waiting · ${community.blockedCount} blocked`
          }
          highlight={community.openReports > 0}
        />
        <Card
          index={7}
          href="/app/admin/errors"
          title="Errors"
          value={clientErrors}
          note={clientErrors === 0 ? "nothing outstanding" : "pages that failed"}
          highlight={clientErrors > 0}
        />
        <Card
          index={8}
          href="/app/admin/vocabulary"
          title="Vocabulary"
          value="—"
          note="Vocab bank tools coming soon"
        />
      </div>
    </div>
  );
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
      className={`animate-rise block rounded-[2px] border bg-surface p-5 transition-colors hover:border-blue ${
        highlight ? "border-orange/50" : "border-divider"
      }`}
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <p className="text-sm text-text-2">{title}</p>
      <p className={`font-heading text-2xl ${highlight ? "text-orange" : "text-text"}`}>{value}</p>
      <p className="mt-0.5 text-xs text-text-3">{note}</p>
    </Link>
  );
}

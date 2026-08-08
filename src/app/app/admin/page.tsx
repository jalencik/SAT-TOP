import Link from "next/link";
import { listAccounts, listBugReports } from "@/lib/admin";
import { listAllThreads } from "@/lib/support";
import { getCourses } from "@/lib/courses";
import { getCommunityAdminSummary } from "@/lib/community";
import { syncCurrentProfile } from "@/lib/profile";
import { isAdminLevel, mentorSubject } from "@/lib/roles";
import { listPastPapersAdmin } from "@/lib/past-papers-admin";
import { listMocksAdmin } from "@/lib/mocks-admin";

export default async function AdminOverviewPage() {
  const profile = await syncCurrentProfile();

  if (!isAdminLevel(profile.role)) {
    return <MentorOverview subject={mentorSubject(profile.role)} />;
  }

  const [accounts, reports, threads, courses, pastPapers, mocks, community] = await Promise.all([
    listAccounts(),
    listBugReports(),
    listAllThreads(),
    getCourses(),
    listPastPapersAdmin(),
    listMocksAdmin(),
    getCommunityAdminSummary(),
  ]);
  const pastPaperQuestionCount = pastPapers.reduce(
    (sum, p) => sum + p.sections.reduce((s, sec) => s + sec.questions.length, 0),
    0
  );
  const openReports = reports.filter((r) => r.status === "open").length;
  const openThreads = threads.filter((t) => t.status === "open").length;
  const activeStudents = accounts.filter((a) => a.answered > 0).length;
  const publishedMocks = mocks.filter((m) => m.status === "published").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Admin</h1>
      <p className="mt-1 text-text-2">Manage students, answer questions, and keep an eye on reported issues.</p>

      <Link
        href="/app/admin/content"
        className="mt-6 flex items-center justify-between gap-4 rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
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

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          href="/app/admin/accounts"
          title="Accounts"
          value={accounts.length}
          note={`${activeStudents} practicing`}
        />
        <Card
          href="/app/admin/messages"
          title="Messages"
          value={openThreads}
          note={`open of ${threads.length}`}
          highlight={openThreads > 0}
        />
        <Card
          href="/app/admin/bug-reports"
          title="Bug reports"
          value={openReports}
          note={`open of ${reports.length}`}
          highlight={openReports > 0}
        />
        <Card
          href="/app/admin/courses"
          title="Video courses"
          value={courses.length}
          note={courses.length === 0 ? "none published yet" : "on the Courses page"}
        />
        <Card
          href="/app/admin/past-papers"
          title="Past papers"
          value={pastPapers.length}
          note={`${pastPaperQuestionCount} question${pastPaperQuestionCount === 1 ? "" : "s"}`}
        />
        <Card
          href="/app/admin/mocks"
          title="Mocks"
          value={mocks.length}
          note={`${publishedMocks} published`}
        />
        <Card
          href="/app/admin/community"
          title="Community"
          value={community.totalMessages}
          note={`${community.blockedCount} blocked`}
        />
        <Card
          href="/app/admin/vocabulary"
          title="Vocabulary"
          value="—"
          note="Vocab bank tools coming soon"
        />
      </div>
    </div>
  );
}

// Math Mentor and English Mentor: a scoped dashboard, not the full one above.
// listAccounts()/listBugReports() would throw for them (Developer/Owner
// only), and the landing-page editor is off limits entirely ("they should
// not be able to change landing page info" - the owner's own words) - so
// this shows only the two surfaces a mentor actually has: their own
// subject's courses, and the shared Messages inbox.
async function MentorOverview({ subject }: { subject: "math" | "english" | null }) {
  const [threads, courses, community] = await Promise.all([
    listAllThreads(),
    getCourses(subject ?? undefined),
    getCommunityAdminSummary(),
  ]);
  const openThreads = threads.filter((t) => t.status === "open").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Admin</h1>
      <p className="mt-1 text-text-2">
        Manage your {subject === "english" ? "English" : "Math"} courses and answer student messages.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Card
          href="/app/admin/courses"
          title={`${subject === "english" ? "English" : "Math"} courses`}
          value={courses.length}
          note={courses.length === 0 ? "none published yet" : "on the Courses page"}
        />
        <Card
          href="/app/admin/messages"
          title="Messages"
          value={openThreads}
          note={`open of ${threads.length}`}
          highlight={openThreads > 0}
        />
        <Card
          href="/app/admin/community"
          title="Community"
          value={community.totalMessages}
          note={`${community.blockedCount} blocked`}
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
}: {
  href: string;
  title: string;
  value: number | string;
  note: string;
  highlight?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`rounded-[2px] border bg-surface p-5 hover:border-blue ${
        highlight ? "border-orange/50" : "border-divider"
      }`}
    >
      <p className="text-sm text-text-2">{title}</p>
      <p className={`font-heading text-2xl ${highlight ? "text-orange" : "text-text"}`}>{value}</p>
      <p className="mt-0.5 text-xs text-text-3">{note}</p>
    </Link>
  );
}

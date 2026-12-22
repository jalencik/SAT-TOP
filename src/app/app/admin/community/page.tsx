import { notFound } from "next/navigation";
import { listBlockedUsers, listReportedMessages, type ReportedMessage } from "@/lib/community";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { CommunityUnblockButton } from "@/components/admin/CommunityUnblockButton";
import { ReportActions } from "@/components/community/ReportActions";
import { REPORT_STATUS_LABELS } from "@/components/community/report-categories";
import { BackLink } from "@/components/app/BackLink";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

function formatWhen(iso: string): string {
  // Server component: without a timeZone this rendered in the Netlify
  // function's UTC clock, five hours behind the student it is about.
  return formatTashkentDateTime(iso);
}

// Staff-wide, same set as community.ts's own STAFF_ROLES - all four staff
// roles moderate the shared room, not just Developer/Owner. listBlockedUsers()
// and listReportedMessages() already re-check this themselves; the notFound()
// here just keeps a wrong-role visitor's experience consistent with every
// other /app/admin page.
//
// THE QUEUE COMES FIRST ON THE PAGE, and the blocked list second. Before this,
// this screen was only ever "who is currently paused" - a record of decisions
// already taken, with nothing on it that needed doing. The thing a moderator
// opens this page to find out is what is waiting.
export default async function AdminCommunityPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const [reported, blocked] = await Promise.all([listReportedMessages(), listBlockedUsers()]);
  const openCount = reported.filter((r) => r.status === "open").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />

      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Community</h1>
      <p className="mt-1 text-text-2">Reported messages, and students paused from posting.</p>

      <section aria-labelledby="reported-heading" className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="reported-heading" className="font-heading text-lg text-text">
            Reported messages
          </h2>
          {/* The honest number, not the number of reports: three students
              reporting one slur is one thing to look at. Same count as the
              badge in the sidebar (countOpenCommunityReports). */}
          <p className={`text-sm ${openCount > 0 ? "text-orange" : "text-text-3"}`}>
            {openCount} waiting
          </p>
        </div>

        {reported.length === 0 ? (
          <p className="mt-6 rounded-card border border-divider bg-surface p-4 text-center text-text-2">
            Nothing has been reported.
          </p>
        ) : (
          // Ordered by community_report_queue(): still-open first, then by how
          // many people reported it, then by when the last report landed. The
          // order is decided in Postgres and preserved here - not re-sorted on
          // this page, so the queue cannot disagree with itself.
          <ul className="mt-4 flex flex-col gap-3">
            {reported.map((r) => (
              <ReportCard key={r.messageId} report={r} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="blocked-heading" className="mt-10">
        <h2 id="blocked-heading" className="font-heading text-lg text-text">
          Paused from posting
        </h2>
        <p className="mt-1 text-sm text-text-2">
          These students can still read Community and use the rest of SAT TOP.
        </p>

        {blocked.length === 0 ? (
          <p className="mt-6 rounded-card border border-divider bg-surface p-4 text-center text-text-2">
            Nobody is currently blocked.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {blocked.map((b) => (
              <li
                key={b.userId}
                className="flex flex-col gap-3 rounded-card border border-divider bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-text">{b.name}</p>
                  <p className="text-xs text-text-3">{b.email}</p>
                  <p className="mt-1 text-xs text-text-3">
                    Blocked {formatWhen(b.blockedAt)} by {b.blockedByLabel}
                  </p>
                  {b.reason && <p className="mt-1 text-sm text-text-2">Reason: {b.reason}</p>}
                </div>
                <CommunityUnblockButton userId={b.userId} name={b.name} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// One reported message. Built to be read top-down on a 375px phone: what was
// said, who said it, how many people objected and to what, then the decisions.
function ReportCard({ report }: { report: ReportedMessage }) {
  const isOpen = report.status === "open";

  return (
    <li className={`rounded-card border bg-surface p-4 ${isOpen ? "border-orange/50" : "border-divider"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className={`rounded-chip border px-1.5 py-0.5 text-note ${
            isOpen
              ? "border-orange/50 text-orange"
              : report.status === "action_taken"
                ? "border-green/40 text-green"
                : "border-divider text-text-3"
          }`}
        >
          {REPORT_STATUS_LABELS[report.status]}
        </span>
        <span className="text-xs text-text-3">
          {report.reporterCount} {report.reporterCount === 1 ? "reporter" : "reporters"}
        </span>
        <span aria-hidden className="text-xs text-text-3">
          ·
        </span>
        <span className="text-xs text-text-3">last report {formatWhen(report.lastReportAt)}</span>
      </div>

      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-text-3">
        <span className="font-medium text-text-2">{report.authorName}</span>
        {report.authorRoleLabel && (
          <span className="rounded-chip border border-blue/40 px-1 text-note text-blue">
            {report.authorRoleLabel}
          </span>
        )}
        <span>posted {formatWhen(report.postedAt)}</span>
      </p>

      {/* break-words and whitespace-pre-wrap for the same reason the room
          itself uses them: this is student-typed text, and one unbroken token
          would otherwise give the whole admin page a horizontal scroll.
          Once the message is deleted the body is gone from the database
          entirely (deleteMessage nulls it), so this card stops showing the
          words - deleting means the words are gone, on this screen too. */}
      <p className="mt-2 rounded-card border border-divider bg-canvas p-3 text-sm break-words whitespace-pre-wrap text-text">
        {report.deleted ? <span className="text-text-3 italic">Message deleted</span> : report.body}
      </p>

      <ul className="mt-2 flex flex-wrap gap-1.5">
        {report.categories.map((c) => (
          <li
            key={c.category}
            className="rounded-chip border border-divider px-1.5 py-0.5 text-note text-text-2"
          >
            {c.label}
            {c.count > 1 && <span className="text-text-3"> ×{c.count}</span>}
          </li>
        ))}
      </ul>

      {/* Who reported it is deliberately not here, and is not fetched at all -
          community_report_queue() aggregates it away in Postgres. A moderator
          needs the message, the count and the reasons to decide; the names of
          the students who spoke up would only travel across four staff
          accounts. */}

      <ReportActions
        messageId={report.messageId}
        authorName={report.authorName}
        deleted={report.deleted}
        authorIsStudent={report.authorIsStudent}
        authorBlocked={report.authorBlocked}
        isOpen={isOpen}
      />
    </li>
  );
}

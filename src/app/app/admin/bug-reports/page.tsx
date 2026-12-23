import { notFound } from "next/navigation";
import { listBugReports, type BugReportUrgency } from "@/lib/admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BugReportStatusSelect } from "@/components/admin/BugReportStatusSelect";
import { BackLink } from "@/components/app/BackLink";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

export const metadata = { title: "Admin: Bug reports" };

const URGENCY_LABEL: Record<BugReportUrgency, string> = {
  urgent: "Urgent",
  important: "Important",
  annoying: "Annoying",
};
const URGENCY_COLOR: Record<BugReportUrgency, string> = {
  urgent: "text-red",
  important: "text-orange",
  annoying: "text-text-2",
};

// listBugReports() already throws for students (src/lib/admin.ts), but an
// uncaught throw renders Next's generic error screen - not the clean
// notFound() every other admin sub-page gives a wrong-role visitor. All four
// staff roles reach this page - bug reports aren't subject-scoped.
export default async function AdminBugReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string | string[] }>;
}) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const params = await searchParams;
  const includeResolved = (Array.isArray(params.all) ? params.all[0] : params.all) === "1";
  const reports = await listBugReports();
  const openCount = reports.filter((r) => r.status === "open").length;
  // Without this the list only ever grows, and the newest report - the one he
  // is here to read - sinks under everything he has already dealt with. The
  // Errors screen solved this first; this is deliberately the same control,
  // the same words and the same address, so the panel has one idiom and not
  // three. Filtering happens here rather than in the query because the counts
  // above have to stay honest whichever way the filter is set.
  const visible = includeResolved ? reports : reports.filter((r) => r.status === "open");

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Bug reports</h1>
      <p className="mt-1 text-text-2">
        {openCount} open of {reports.length} total.
      </p>
      {/* A LINK, not a button: ?all=1 has to survive a reload and a shared
          address. Shaped like the control it is, so it clears the 44x44
          minimum - inline-flex keeps the box only as wide as its label. */}
      <p className="mt-3">
        <a
          href={includeResolved ? "/app/admin/bug-reports" : "/app/admin/bug-reports?all=1"}
          className="inline-flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
        >
          {includeResolved ? "Show unresolved only" : "Show resolved too"}
        </a>
      </p>

      {visible.length === 0 ? (
        <p className="mt-8 rounded-card bg-surface p-5 text-text-2">
          {reports.length === 0
            ? "No bug reports yet."
            : "Nothing outstanding. Every report has been marked resolved."}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          {visible.map((r) => (
            <div key={r.id} className="rounded-card bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 flex-1 break-words text-text">{r.description}</p>
                <span className={`shrink-0 text-sm font-medium ${URGENCY_COLOR[r.urgency]}`}>
                  {URGENCY_LABEL[r.urgency]}
                </span>
              </div>
              <p className="mt-1 text-sm text-text-2">
                {r.reporterName ?? r.reporterEmail} ·{" "}
                {formatTashkentDateTime(r.createdAt)}
              </p>
              {/* "View attachment" named a database column, not the thing the
                  student actually sent - and at inline-block text-xs it was a
                  ~16px tall tap target, which fails CLAUDE.md rule 6. */}
              {r.attachmentUrl && (
                <a
                  href={r.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
                >
                  See the student&apos;s screenshot
                </a>
              )}
              <div className="mt-3">
                <BugReportStatusSelect id={r.id} status={r.status} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

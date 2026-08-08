import { notFound } from "next/navigation";
import { listBugReports, type BugReportUrgency } from "@/lib/admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BugReportStatusSelect } from "@/components/admin/BugReportStatusSelect";
import { BackLink } from "@/components/app/BackLink";

const URGENCY_LABEL: Record<BugReportUrgency, string> = {
  urgent: "Urgent",
  important: "Important",
  annoying: "Annoying",
};
const URGENCY_COLOR: Record<BugReportUrgency, string> = {
  urgent: "text-red",
  important: "text-orange",
  annoying: "text-text-3",
};

// listBugReports() already throws for students (src/lib/admin.ts), but an
// uncaught throw renders Next's generic error screen - not the clean
// notFound() every other admin sub-page gives a wrong-role visitor. All four
// staff roles reach this page - bug reports aren't subject-scoped.
export default async function AdminBugReportsPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const reports = await listBugReports();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl text-text">Bug reports</h1>
      <p className="mt-1 text-text-2">
        {reports.filter((r) => r.status === "open").length} open of {reports.length} total.
      </p>

      {reports.length === 0 ? (
        <p className="mt-10 text-center text-text-2">No bug reports yet.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          {reports.map((r) => (
            <div key={r.id} className="rounded-[2px] border border-divider bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="flex-1 text-sm text-text">{r.description}</p>
                <span className={`shrink-0 text-xs font-medium ${URGENCY_COLOR[r.urgency]}`}>
                  {URGENCY_LABEL[r.urgency]}
                </span>
              </div>
              <p className="mt-1 text-xs text-text-3">
                {r.reporterName ?? r.reporterEmail} ·{" "}
                {new Date(r.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              </p>
              {r.attachmentUrl && (
                <a
                  href={r.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-xs text-blue underline"
                >
                  View attachment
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

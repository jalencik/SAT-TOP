import Link from "next/link";
import { notFound } from "next/navigation";
import { listAllThreads } from "@/lib/support";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Messages" };

// listAllThreads() already throws for students, but an uncaught throw shows
// Next's generic error screen rather than the clean notFound() every other
// admin page gives a wrong-role visitor. All four staff roles share this inbox.
export default async function AdminMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string | string[] }>;
}) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const params = await searchParams;
  const includeClosed = (Array.isArray(params.all) ? params.all[0] : params.all) === "1";
  const threads = await listAllThreads();
  const open = threads.filter((t) => t.status === "open").length;
  // Same control, same address as the Errors and Bug reports screens - in this
  // screen's own vocabulary, because a conversation closes rather than gets
  // resolved. Filtered here, not in the query, so the counts above stay honest
  // whichever way the filter is set.
  const visible = includeClosed ? threads : threads.filter((t) => t.status === "open");

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Messages</h1>
      <p className="mt-1 text-text-2">
        {open} open of {threads.length} conversation{threads.length === 1 ? "" : "s"}.
      </p>
      {/* A LINK, not a button: ?all=1 has to survive a reload and a shared
          address. inline-flex + min-h-11 makes it a real tap target. */}
      <p className="mt-3">
        <a
          href={includeClosed ? "/app/admin/messages" : "/app/admin/messages?all=1"}
          className="inline-flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
        >
          {includeClosed ? "Show open only" : "Show closed too"}
        </a>
      </p>

      {visible.length === 0 ? (
        <p className="mt-8 rounded-card bg-surface p-5 text-text-2">
          {threads.length === 0
            ? "No student has written in yet."
            : "Nothing outstanding. Every conversation has been closed."}
        </p>
      ) : (
        <ul className="mt-6 overflow-hidden rounded-card bg-surface">
          {visible.map((t) => (
            <li key={t.id} className="border-t border-divider first:border-t-0">
              <Link
                href={`/app/admin/messages/${t.id}`}
                className="flex flex-col gap-1 px-4 py-3.5 hover:bg-lift sm:px-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-text">{t.studentName ?? t.studentEmail}</span>
                  <span
                    className={`shrink-0 rounded-chip border px-2 py-0.5 text-xs ${
                      t.status === "open" ? "border-green/50 text-green" : "border-input-border text-text-2"
                    }`}
                  >
                    {/* The database word, printed raw, was the only lowercase
                        status in the whole panel. */}
                    {t.status === "open" ? "Open" : "Closed"}
                  </span>
                </div>
                <span className="text-sm text-text-2">{t.topic}</span>
                <span className="line-clamp-2 text-sm text-text-2">{t.lastMessage}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

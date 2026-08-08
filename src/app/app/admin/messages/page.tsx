import Link from "next/link";
import { notFound } from "next/navigation";
import { listAllThreads } from "@/lib/support";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BackLink } from "@/components/app/BackLink";

// listAllThreads() already throws for students, but an uncaught throw shows
// Next's generic error screen rather than the clean notFound() every other
// admin page gives a wrong-role visitor. All four staff roles share this inbox.
export default async function AdminMessagesPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const threads = await listAllThreads();
  const open = threads.filter((t) => t.status === "open").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl text-text">Messages</h1>
      <p className="mt-1 text-text-2">
        {open} open of {threads.length} conversation{threads.length === 1 ? "" : "s"}.
      </p>

      {threads.length === 0 ? (
        <p className="mt-10 text-center text-text-2">No student has written in yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {threads.map((t) => (
            <li key={t.id}>
              <Link
                href={`/app/admin/messages/${t.id}`}
                className="flex flex-col gap-1 rounded-[2px] border border-divider bg-surface p-4 hover:border-blue"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-text">{t.studentName ?? t.studentEmail}</span>
                  <span
                    className={`shrink-0 rounded-[2px] border px-2 py-0.5 text-xs ${
                      t.status === "open" ? "border-green/50 text-green" : "border-divider text-text-3"
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <span className="text-xs text-text-3">{t.topic}</span>
                <span className="line-clamp-2 text-sm text-text-2">{t.lastMessage}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

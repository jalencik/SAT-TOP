import { notFound } from "next/navigation";
import { getThreadMessages, listAllThreads, markThreadReadByStaff } from "@/lib/support";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { MessageThread } from "@/components/support/MessageThread";
import { ThreadStatusSelect } from "@/components/admin/ThreadStatusSelect";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Conversation" };

export default async function AdminThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const { id } = await params;
  const [threads, messages] = await Promise.all([listAllThreads(), getThreadMessages(id)]);
  // Stamped on every load of this page, including the router.refresh() a
  // staff reply already triggers - so a thread staff just personally
  // answered is immediately marked read too (see countUnreadThreadsForStaff).
  // Deliberately NOT in the Promise.all above: this is a best-effort read
  // receipt, not page content - a transient DB error here (or the role
  // re-check inside it racing a role change) must never take down the one
  // page that shows staff the actual thread they came here to read.
  await markThreadReadByStaff(id).catch(() => {});
  const thread = threads.find((t) => t.id === id);
  if (!thread) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 py-6 sm:py-8">
      <BackLink href="/app/admin/messages" label="All conversations" />

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-text">{thread.studentName ?? thread.studentEmail}</h1>
          <p className="mt-1 text-sm text-text-2">
            {thread.topic} · {thread.studentEmail}
          </p>
        </div>
        <ThreadStatusSelect id={id} status={thread.status} />
      </div>

      <div className="mt-6 flex flex-1 flex-col">
        <MessageThread threadId={id} messages={messages} viewerIsStaff />
      </div>
    </div>
  );
}

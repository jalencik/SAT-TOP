import Link from "next/link";
import { notFound } from "next/navigation";
import { getThreadMessages, listAllThreads } from "@/lib/support";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { MessageThread } from "@/components/support/MessageThread";
import { ThreadStatusSelect } from "@/components/admin/ThreadStatusSelect";

export default async function AdminThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const { id } = await params;
  const [threads, messages] = await Promise.all([listAllThreads(), getThreadMessages(id)]);
  const thread = threads.find((t) => t.id === id);
  if (!thread) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8">
      <Link href="/app/admin/messages" className="text-sm text-text-2 hover:text-text">
        ← All conversations
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl text-text">{thread.studentName ?? thread.studentEmail}</h1>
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

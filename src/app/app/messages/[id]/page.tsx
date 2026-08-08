import Link from "next/link";
import { notFound } from "next/navigation";
import { getThreadMessages, listMyThreads } from "@/lib/support";
import { MessageThread } from "@/components/support/MessageThread";

export default async function StudentThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [threads, messages] = await Promise.all([listMyThreads(), getThreadMessages(id)]);
  const thread = threads.find((t) => t.id === id);
  if (!thread) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8">
      <Link href="/app/messages" className="text-sm text-text-2 transition-colors hover:text-text">
        ← All messages
      </Link>
      <h1 className="mt-3 font-heading text-2xl text-text">{thread.topic}</h1>
      <p className="mt-1 mb-6 text-sm text-text-2">
        {thread.status === "open"
          ? "We'll reply here. You'll see the answer on this page."
          : "This conversation is closed. Send a message to reopen it."}
      </p>

      <MessageThread threadId={id} messages={messages} viewerIsStaff={false} />
    </div>
  );
}

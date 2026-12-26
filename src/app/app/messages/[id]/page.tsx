import { notFound } from "next/navigation";
import { getThreadMessages, listMyThreads } from "@/lib/support";
import { MessageThread } from "@/components/support/MessageThread";
import { BackLink } from "@/components/app/BackLink";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Conversation") };
}

export default async function StudentThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [threads, messages, t] = await Promise.all([listMyThreads(), getThreadMessages(id), getT()]);
  const thread = threads.find((t) => t.id === id);
  if (!thread) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 py-6 sm:py-8">
      <BackLink href="/app/messages" label={t("All messages")} />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">{t(thread.topic)}</h1>
      <p className="mt-1 mb-6 text-text-2">
        {thread.status === "open"
          ? t("We'll reply here. You'll see the answer on this page.")
          : t("This conversation is closed. Send a message to reopen it.")}
      </p>

      <MessageThread threadId={id} messages={messages} viewerIsStaff={false} />
    </div>
  );
}

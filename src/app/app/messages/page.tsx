import Link from "next/link";
import { listMyThreads } from "@/lib/support";
import { MessageIcon } from "@/components/app/icons";
import { formatTashkentDate } from "@/lib/tashkent-time";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const threads = await listMyThreads();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">Messages</h1>
      <p className="mt-1 text-text-2">Your conversations with the SAT TOP team.</p>

      {threads.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <MessageIcon width={28} height={28} className="text-text-2" />
          <h2 className="font-heading text-lg font-semibold text-text">No conversations yet</h2>
          <p className="max-w-md text-text-2">
            {/* There is no sidebar on a phone - below md it is the More tab in
                the bottom bar - and most students are on a phone, so naming
                only the desktop location sent them looking for something that
                was not on their screen. */}
            Use Contact support to ask your teacher something. It&apos;s under{" "}
            <span className="text-text">More</span> at the bottom on a phone, and in the sidebar on a
            computer.
          </p>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {threads.map((t) => (
            <li key={t.id}>
              <Link
                href={`/app/messages/${t.id}`}
                className="flex items-center justify-between gap-3 rounded-card bg-surface p-4 hover:bg-lift"
              >
                <div>
                  <p className="font-medium text-text">{t.topic}</p>
                  <p className="mt-0.5 text-sm text-text-2">
                    Last activity{" "}
                    {formatTashkentDate(t.lastMessageAt)}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-chip border px-2 py-0.5 text-xs ${
                    t.status === "open" ? "border-green/50 text-green" : "border-input-border text-text-2"
                  }`}
                >
                  {t.status === "open" ? "Open" : "Closed"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

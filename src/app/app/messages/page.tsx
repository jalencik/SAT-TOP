import Link from "next/link";
import { listMyThreads } from "@/lib/support";
import { MessageIcon } from "@/components/app/icons";
import { formatTashkentDate } from "@/lib/tashkent-time";

export default async function MessagesPage() {
  const threads = await listMyThreads();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Messages</h1>
      <p className="mt-1 text-text-2">Your conversations with the SAT TOP team.</p>

      {threads.length === 0 ? (
        <div className="animate-rise mt-10 flex flex-col items-center gap-2 text-center">
          <MessageIcon className="text-text-3" />
          <p className="text-text">No conversations yet.</p>
          <p className="text-sm text-text-2">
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
                className="flex items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface p-4 transition-colors hover:border-blue"
              >
                <div>
                  <p className="text-sm text-text">{t.topic}</p>
                  <p className="mt-0.5 text-xs text-text-3">
                    Last activity{" "}
                    {formatTashkentDate(t.lastMessageAt)}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-[2px] border px-2 py-0.5 text-xs ${
                    t.status === "open" ? "border-green/50 text-green" : "border-divider text-text-3"
                  }`}
                >
                  {t.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

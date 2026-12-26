import Link from "next/link";
import { listMyThreads } from "@/lib/support";
import { MessageIcon } from "@/components/app/icons";
import { formatTashkentDate } from "@/lib/tashkent-time";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatDay, makeT } from "@/lib/i18n/translate";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Messages") };
}

export default async function MessagesPage() {
  const [threads, locale] = await Promise.all([listMyThreads(), getLocale()]);
  const t = makeT(locale);
  // "6 Sep" / "6-sentabr", the day in Tashkent.
  // "Open" is also a button elsewhere ("Ochish"); a conversation that is open
  // reads "Ochiq", so the status has a line of its own in Uzbek.
  const openLabel = locale === "uz" ? t("Open (conversation status)") : "Open";
  const day = (iso: string) => (locale === "uz" ? formatDay(locale, new Date(iso), { year: false }) : formatTashkentDate(iso));

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">{t("Messages")}</h1>
      <p className="mt-1 text-text-2">{t("Your conversations with the SAT TOP team.")}</p>

      {threads.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <MessageIcon width={28} height={28} className="text-text-2" />
          <h2 className="font-heading text-lg font-semibold text-text">{t("No conversations yet")}</h2>
          <p className="max-w-md text-text-2">
            {/* There is no sidebar on a phone - below md it is the More tab in
                the bottom bar - and most students are on a phone, so naming
                only the desktop location sent them looking for something that
                was not on their screen. */}
            {t(
              "Use Contact support to ask your teacher something. It's under More at the bottom on a phone, and in the sidebar on a computer."
            )}
          </p>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {threads.map((thread) => (
            <li key={thread.id}>
              <Link
                href={`/app/messages/${thread.id}`}
                className="flex items-center justify-between gap-3 rounded-card bg-surface p-4 hover:bg-lift"
              >
                <div>
                  <p className="font-medium text-text">{t(thread.topic)}</p>
                  <p className="mt-0.5 text-sm text-text-2">
                    {t("Last activity {when}", { when: day(thread.lastMessageAt) })}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-chip border px-2 py-0.5 text-xs ${
                    thread.status === "open" ? "border-green/50 text-green" : "border-input-border text-text-2"
                  }`}
                >
                  {thread.status === "open" ? openLabel : t("Closed")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

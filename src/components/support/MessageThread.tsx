"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatTashkentClock, formatTashkentDateTime } from "@/lib/tashkent-time";
import { markThreadReadByUser, replyToThread, type SupportMessage } from "@/lib/support";
import { useLocale, useT } from "@/lib/i18n/client";
import { formatDay } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";

// Pinned, because this is a client component that is also server-rendered:
// unpinned it wrote UTC into the first HTML and the device timezone after
// hydration. See src/lib/tashkent-time.ts. In Uzbek: "6-sentabr, 14:30", the
// Uzbek month name and the 24-hour clock, still in Tashkent.
function formatWhen(iso: string, locale: Locale): string {
  if (locale !== "uz") return formatTashkentDateTime(iso);
  return `${formatDay("uz", new Date(iso), { year: false })}, ${formatTashkentClock(iso, "en-GB")}`;
}

export function MessageThread({
  threadId,
  messages,
  viewerIsStaff,
}: {
  threadId: string;
  messages: SupportMessage[];
  viewerIsStaff: boolean;
}) {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // CLEAR THE UNREAD BADGE THE STUDENT JUST EARNED BY READING THIS.
  //
  // markThreadReadByUser was written for exactly this and had no caller
  // anywhere in the app - a repo-wide grep found only its own definition and
  // the comment pointing at it. getThreadMessages does mark the rows read,
  // but that write happens inside a page render, where revalidatePath is
  // illegal; and countUnreadForUser is read once in the /app layout, which
  // Next's partial rendering never re-runs on a client navigation.
  //
  // So a student saw "2" beside Messages, opened and read both replies, and
  // the badge stayed on "2" for the rest of their session. The action is what
  // revalidates the "/app" layout, which is the only thing that can take the
  // number down.
  //
  // Staff excluded: this marks the row read BY THE STUDENT, and a mentor
  // opening the thread must not clear the student's own unread state.
  useEffect(() => {
    if (viewerIsStaff) return;
    void markThreadReadByUser(threadId).catch(() => {
      // A badge that fails to clear is not worth an error in front of a
      // student who is here to read a reply. The next page load fixes it.
    });
  }, [threadId, viewerIsStaff]);

  // THE MESSAGE IS IN THE THREAD THE MOMENT SEND IS PRESSED (Jan 2 2027). It
  // used to stay in the box under "Sending..." through the save and a full
  // redraw of the page. Now it moves into the thread at once, marked as on
  // its way, and the box empties; the redraw then puts the stored copy in
  // its place. A refused or failed send takes it back out, puts the words
  // back in the box and says why.
  const [outgoing, setOutgoing] = useState<{ body: string } | null>(null);
  // The stored copy has arrived once the list from the server grows.
  const [countAtSend, setCountAtSend] = useState(0);
  if (outgoing && messages.length > countAtSend) setOutgoing(null);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = body;
    if (!text.trim()) return;
    setSending(true);
    setErrorMsg(null);
    setCountAtSend(messages.length);
    setOutgoing({ body: text });
    setBody("");
    const takeBack = (message: string) => {
      setOutgoing(null);
      setBody((now) => (now.trim() ? now : text));
      setErrorMsg(message);
    };
    try {
      // See ContactSupportPanel: refusals arrive as values because React
      // strips the message off anything a server action throws in production.
      const result = await replyToThread(threadId, text);
      if (!result.ok) {
        takeBack(t(result.message));
        return;
      }
      router.refresh();
    } catch {
      takeBack(t("Could not send. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <ul className="flex flex-col gap-3">
        {messages.map((m) => {
          // "Mine" flips depending on who is looking at the same thread.
          const mine = viewerIsStaff ? m.fromAdmin : !m.fromAdmin;
          // Staff replies show the sender's actual role - "Math Mentor",
          // "English Mentor", "Admin" or "Developer / Owner" - instead of a
          // generic team label, so a student can see who is answering.
          const label = mine ? t("You") : m.fromAdmin ? t(m.senderRoleLabel ?? "SAT TOP team") : t("Student");
          // Read receipt for staff only, on staff's own messages only - a
          // student never sees whether their own message was read, and
          // read_by_user is only meaningful for staff messages in the first
          // place (the student's own messages don't track it).
          const showSeen = viewerIsStaff && mine && m.readByUser;
          return (
            <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-card px-4 py-3 ${mine ? "bg-lift" : "bg-surface"}`}
              >
                <p className="text-sm text-text-2">
                  {label} · {formatWhen(m.createdAt, locale)}
                  {showSeen && ` · ${t("Seen")}`}
                </p>
                {/* break-words alongside pre-wrap: pre-wrap keeps the
                    student's line breaks, but on its own it lets one long
                    unbroken token - a pasted link, a run of "!!!!" - push
                    the bubble past the 85% cap and the whole thread wider
                    than a 375px screen. */}
                <p className="mt-1 whitespace-pre-wrap break-words text-text">{m.body}</p>
              </div>
            </li>
          );
        })}
        {outgoing && (
          <li className="animate-rise flex justify-end">
            <div className="max-w-[85%] rounded-card bg-lift px-4 py-3">
              <p className="text-sm text-text-2">
                {t("You")} · {t("Sending…")}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-text">{outgoing.body}</p>
            </div>
          </li>
        )}
      </ul>

      <form onSubmit={handleSend} className="mt-6 flex flex-col gap-2">
        <label htmlFor="thread-reply" className="text-sm text-text-2">
          {viewerIsStaff ? t("Your reply") : t("Your message")}
        </label>
        {/* text-base (16px) at every width, not text-sm: iOS Safari zooms
            the whole page when a field under 16px takes focus, and leaves it
            zoomed past the edge of a 375px screen. An iPad is iOS Safari too. */}
        <textarea
          id="thread-reply"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder={viewerIsStaff ? t("Write your reply…") : t("Write a message…")}
          className="w-full rounded-control border border-input-border bg-canvas p-3 text-base text-text placeholder:text-text-3"
        />
        {errorMsg && (
          <p role="alert" className="text-sm text-red">
            {errorMsg}
          </p>
        )}
        <button
          type="submit"
          disabled={sending || !body.trim()}
          className="flex min-h-11 items-center justify-center self-end rounded-control bg-blue-button px-6 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
        >
          {sending ? t("Sending…") : t("Send")}
        </button>
      </form>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startThread } from "@/lib/support";
import { SUPPORT_TOPICS } from "@/lib/support-topics";
import { useDialog } from "@/components/app/useDialog";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

// The conversation now lives on the site rather than handing off to Telegram,
// so the history stays attached to the student's account and an admin can
// pick it up from the admin panel.
export function ContactSupportPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const t = useT();
  const [topic, setTopic] = useState<string>(SUPPORT_TOPICS[0]);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const { ref: dialogRef, dialogProps } = useDialog({
    open,
    onClose,
    labelledBy: "contact-support-title",
  });

  if (!open) return null;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setState("sending");
    try {
      // A refusal comes back as a value now. React strips the message off
      // anything thrown out of a server action in production, so "Write a
      // message first" and "You're sending messages too fast" used to reach
      // the student as "Minified React error #xxx" - on the screen they had
      // opened specifically to ask for help.
      const result = await startThread(topic, body);
      if (!result.ok) {
        setState("error");
        setErrorMsg(t(result.message));
        return;
      }
      setBody("");
      setState("idle");
      onClose();
      router.push(`/app/messages/${result.threadId}`);
    } catch {
      // Still reached for a genuine fault, where there is no written message
      // to show and this is the one true thing that can be said.
      setState("error");
      setErrorMsg(t("Could not send your message. Check your connection and try again."));
    }
  }

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="animate-slide-in-right flex h-full w-full max-w-md flex-col border-l border-divider bg-surface"
      >
        <div className="flex items-center justify-between border-b border-divider px-5 py-4">
          <h2 id="contact-support-title" className="font-heading text-lg font-semibold text-text">
            {t("Contact support")}
          </h2>
          <button
            onClick={onClose}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
            aria-label={t("Close")}
          >
            <CloseIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSend} className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <p className="text-sm text-text-2">
            {t("Your teacher replies here on the site. You'll find the answer under Messages.")}
          </p>

          <div>
            <p className="mb-2 text-sm text-text-2">{t("What do you need?")}</p>
            <div className="flex flex-col gap-2">
              {SUPPORT_TOPICS.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setTopic(name)}
                  className={`flex min-h-11 items-center rounded-control border px-3 text-left text-sm transition-colors ${
                    topic === name
                      ? "border-blue bg-blue/10 text-text"
                      : "border-divider text-text-2 hover:text-text"
                  }`}
                >
                  {t(name)}
                </button>
              ))}
            </div>
            {topic === "Other" && (
              <p className="mt-2 text-sm text-text-3">
                {t("Doesn't fit those? Tell us what's on your mind below - any question is welcome.")}
              </p>
            )}
          </div>

          <div className="flex flex-1 flex-col">
            <label htmlFor="support-body" className="mb-2 text-sm text-text-2">
              {t("Your message")}
            </label>
            {/* text-base (16px) at every width, not text-sm: iOS Safari zooms
                the whole page when a field under 16px takes focus, and leaves
                it zoomed past the edge of a 375px screen. An iPad is iOS
                Safari too. */}
            <textarea
              id="support-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={6}
              placeholder={topic === "Other" ? t("Tell us what's going on…") : t("Write your question here…")}
              className="min-h-32 w-full flex-1 rounded-control border border-input-border bg-canvas p-3 text-base text-text placeholder:text-text-3"
            />
          </div>

          {state === "error" && (
            <p role="alert" className="text-sm text-red">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={state === "sending" || !body.trim()}
            className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-4 font-medium text-on-accent disabled:opacity-60"
          >
            {state === "sending" ? t("Sending…") : t("Send message")}
          </button>
        </form>
      </div>
    </div>
  );
}

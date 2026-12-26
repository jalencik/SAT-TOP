"use client";

import { useState } from "react";
import { useDialog } from "@/components/app/useDialog";
import { reportMessage } from "@/lib/community";
import { REPORT_CATEGORIES, type ReportCategory } from "@/components/community/report-categories";
import { useT } from "@/lib/i18n/client";

// The one way a student can raise a hand about a message. Before this, the
// only people who could act on the slur in the owner's screenshot of the live
// room were the four staff accounts, and only if one of them happened to be
// scrolling past it.
//
// WHY THIS IS A REAL <button> AND NOT A LONG-PRESS. Long-press is what every
// chat app uses and it is invisible to a keyboard, invisible to a screen
// reader, and undiscoverable to a 13-year-old who has never been told it is
// there. A persistent control costs vertical space; a gesture costs the
// students most likely to need it.
//
// WHERE IT SITS, which the brief singles out and which is the part that is
// easy to get wrong. It is in the GUTTER beside an incoming bubble, never
// inside it and never in a row with anything else:
//
//   - Students only. Staff already have Delete and Block in the bubble's own
//     footer, and a third control jammed in beside a destructive one is
//     exactly the mis-tap this is supposed to avoid. Staff who want a message
//     gone press Delete; they do not need to queue it for themselves.
//   - Never on the student's own messages, and never on a deleted one.
//   - Its only neighbours are other Report buttons. Measured at 375px: the
//     composer and Send are below the list's own top border, the jump-to-newest
//     button is pinned bottom-right over the scroller, and "Read by N" only
//     ever renders under the viewer's OWN messages - which never carry this.
//   - The first tap opens a dialog and files nothing. There is no single tap
//     anywhere in this flow that reports a classmate, so a stray thumb during
//     a flick costs one dismissal.
//
// It is 44x44 (CLAUDE.md non-negotiable #6) laid out in the flex row rather
// than absolutely positioned. Positioning it absolutely would have kept the
// room denser, and it would also have let two 44px targets overlap in the gap
// between two short consecutive messages - a tap landing on the wrong
// message's report button is the mis-tap this whole placement exists to stop.
export function ReportMessageButton({
  messageId,
  authorName,
  body,
}: {
  messageId: string;
  authorName: string;
  body: string | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Client-side memory only, and deliberately so. Persisting it would mean
  // listMessages() and listMessagesSince() each carrying an extra read of
  // community_message_reports on every render and every 10-second poll, per
  // open tab, to redraw a label - while the server is already idempotent
  // (unique (message_id, reporter_id), ON CONFLICT DO NOTHING) and answers a
  // repeat report with the same calm acknowledgement. A reload showing the
  // button again costs a student one wasted tap; the query costs every student
  // on mobile data, all evening.
  const [done, setDone] = useState(false);

  const { ref: panelRef, dialogProps } = useDialog({
    open,
    onClose: () => setOpen(false),
    labelledBy: `report-title-${messageId}`,
  });

  function close() {
    setOpen(false);
    setErrorMsg(null);
  }

  async function send() {
    if (!category || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      // A VALUE, not a thrown error - see reportMessage() in
      // src/lib/community.ts for why every sentence it writes for a student
      // has to come back this way to survive a production build.
      const result = await reportMessage(messageId, category);
      if (!result.ok) {
        setErrorMsg(t(result.message));
        return;
      }
      setDone(true);
    } catch {
      setErrorMsg(t("Could not send that. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  if (done && !open) {
    // Same 44px box so nothing in the room shifts when the button becomes a
    // label. Not a disabled button: there is nothing left to press, and a
    // disabled control is a focus stop that leads nowhere.
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center self-start text-text-3">
        <CheckIcon />
        <span className="sr-only">{t("You reported this message.")}</span>
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        // Named for the message, not just "Report" - a screen-reader user
        // moving through the room meets one of these per message and needs to
        // hear which one they are on.
        aria-label={t("Report message from {name}", { name: authorName })}
        title={t("Report this message")}
        className="flex h-11 w-11 shrink-0 items-center justify-center self-start rounded-control text-text-3 transition-colors hover:bg-surface hover:text-text-2 focus-visible:bg-surface focus-visible:text-text-2"
      >
        <FlagIcon />
      </button>

      {open && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
          onClick={close}
        >
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            {...dialogProps}
            className="animate-rise max-h-[85vh] w-full overflow-y-auto overscroll-contain rounded-t-card bg-surface p-5 outline-none sm:max-w-sm sm:rounded-card"
          >
            {done ? (
              <>
                {/* THE ACKNOWLEDGEMENT SAYS NOTHING ABOUT THE OTHER STUDENT.
                    Not what will happen to them, not whether anyone else has
                    reported the same message, not even whether this was the
                    first report - all of that is somebody else's business, and
                    a room of 300 teenagers should not be able to use the report
                    button as a way of finding things out about each other. */}
                <h2 id={`report-title-${messageId}`} className="font-heading text-lg font-semibold text-text">
                  {t("Thanks for telling us")}
                </h2>
                <p className="mt-2 text-text-2">
                  {t("A staff member will look at this message. You don't need to do anything else.")}
                </p>
                <button
                  type="button"
                  onClick={close}
                  data-dialog-autofocus
                  className="mt-4 flex min-h-11 w-full items-center justify-center rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110"
                >
                  {t("Done")}
                </button>
              </>
            ) : (
              <>
                <h2 id={`report-title-${messageId}`} className="font-heading text-lg font-semibold text-text">
                  {t("Report this message")}
                </h2>
                {/* Which message, in the student's own view of it, so a stray
                    tap on the wrong row is obvious before anything is sent.
                    line-clamp rather than a slice: the text is student-typed
                    and can be one long unbroken token. */}
                {body && (
                  <p className="mt-2 line-clamp-3 rounded-control bg-canvas px-3 py-2 text-sm break-words text-text-2">
                    {authorName}: {body}
                  </p>
                )}
                <p className="mt-4 text-text">{t("What is wrong with it?")}</p>

                {/* aria-pressed rather than a radio group: a toggle button is
                    announced correctly by every screen reader without this
                    component having to implement arrow-key roving focus, and
                    Tab reaching each option in turn is the behaviour a
                    keyboard student expects from five stacked buttons. */}
                <ul className="mt-2 flex flex-col gap-1.5">
                  {REPORT_CATEGORIES.map((c) => {
                    const chosen = category === c.key;
                    return (
                      <li key={c.key}>
                        <button
                          type="button"
                          aria-pressed={chosen}
                          onClick={() => {
                            setCategory(c.key);
                            setErrorMsg(null);
                          }}
                          className={`flex min-h-11 w-full items-center rounded-control border px-3 text-left ${
                            chosen
                              ? "border-blue bg-blue/10 text-text"
                              : "border-input-border text-text hover:bg-lift"
                          }`}
                        >
                          {t(c.label)}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {/* There is no free-text field, on purpose. At this size a note
                    written by one 14-year-old about another is a second stream
                    of unmoderated text about a named classmate, and the
                    category plus the message is everything a moderator needs.
                    See migration 20260906210000. */}

                <p role="alert" className="mt-2 text-sm text-red empty:hidden">
                  {errorMsg}
                </p>

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={close}
                    data-dialog-autofocus
                    className="flex min-h-11 flex-1 items-center justify-center rounded-control border border-input-border px-4 text-text hover:bg-lift"
                  >
                    {t("Cancel")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void send()}
                    disabled={!category || sending}
                    className="flex min-h-11 flex-1 items-center justify-center rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
                  >
                    {sending ? t("Sending…") : t("Send report")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// Its own mark rather than one from components/app/icons: nothing in that set
// means "report", and borrowing one that already means something else in this
// app would say the wrong thing twice.
function FlagIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

"use client";

import { useState, useTransition } from "react";
import {
  blockReportedAuthor,
  deleteReportedMessage,
  setReportStatus,
  type ModerationResult,
} from "@/lib/community";

// The four decisions a moderator can make about one reported message, wrapping
// four server actions. Mirrors CommunityUnblockButton's shape: one small
// client component with useTransition, split out of the (server) admin page
// for the same reason that one is.
//
// NONE OF THESE BUTTONS IS THE SECURITY BOUNDARY. Every one of the four
// actions re-checks requireRole(STAFF_ROLES) inside the action itself - a
// "use server" export is a public HTTP endpoint whose id ships in the browser
// bundle, so hiding a button hides nothing. See the section header in
// src/lib/community.ts.
//
// Order is not cosmetic: the two reversible decisions come first, the two that
// change something for a student come last, with the destructive pair on their
// own row. Both of those confirm first, INLINE - see ConfirmDelete and
// ConfirmBlock at the bottom of this file.
//
// This used to be window.confirm and window.prompt, which was two problems.
// The panel's other destructive controls (PastPaperEditor's ConfirmDelete)
// arm in place instead, so a moderator met two different idioms in one admin
// area. And window.prompt cannot express "no reason": it returns null for
// Cancel and "" for an empty box, and an empty box is the NORMAL case here
// because the reason is optional - so backing out and blocking someone with no
// stated reason were one keystroke apart and looked identical on screen.
export function ReportActions({
  messageId,
  authorName,
  deleted,
  authorIsStudent,
  authorBlocked,
  isOpen,
}: {
  messageId: string;
  authorName: string;
  deleted: boolean;
  authorIsStudent: boolean;
  authorBlocked: boolean;
  isOpen: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Refusals arrive as values, not thrown errors - React strips the message
  // off anything thrown out of a server action in a production build, so
  // "Only students can be blocked from Community." would reach a moderator as
  // a minified React error code.
  function run(action: () => Promise<ModerationResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError(result.message);
      } catch {
        setError("Could not reach the server. Nothing was changed.");
      }
    });
  }

  const buttonBase =
    "flex min-h-11 items-center justify-center rounded-control border px-3 text-xs transition-colors disabled:opacity-50";

  return (
    <div className="mt-3 border-t border-divider pt-3">
      {/* flex-wrap is load-bearing, not tidying: both armed states below are
          w-full, so they drop onto a line of their own instead of being pushed
          off the right edge of a 375px screen - and the app shell is
          overflow-hidden, so anything pushed off is clipped, not scrollable.
          The element that would go first is the cancel button. */}
      <div className="flex flex-wrap gap-2">
        {isOpen && (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setReportStatus(messageId, "reviewed"))}
              className={`${buttonBase} border-divider text-text-2 hover:border-blue hover:text-text`}
            >
              Mark reviewed
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setReportStatus(messageId, "dismissed"))}
              className={`${buttonBase} border-divider text-text-2 hover:border-blue hover:text-text`}
            >
              Dismiss report
            </button>
          </>
        )}

        {!deleted && (
          <ConfirmDelete
            disabled={pending}
            className={`${buttonBase} border-red/50 text-red hover:border-red`}
            onConfirm={() => run(() => deleteReportedMessage(messageId))}
          />
        )}

        {/* Only for students, and only once. community_blocks is students-only
            by design (blockUser in src/lib/community.ts refuses anything else,
            and re-checks the target's role itself), so offering this against a
            mentor would be a button that can only fail. */}
        {authorIsStudent && !authorBlocked && (
          <ConfirmBlock
            authorName={authorName}
            disabled={pending}
            className={`${buttonBase} border-red/50 text-red hover:border-red`}
            onConfirm={(reason) => run(() => blockReportedAuthor(messageId, reason))}
          />
        )}
      </div>

      {authorBlocked && <p className="mt-2 text-xs text-text-3">This student is already paused from posting.</p>}
      {pending && <p className="mt-2 text-xs text-text-3">Working…</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}

// Two taps, in React state - deliberately NOT ContentFields.tsx's version,
// which sets button.textContent by hand and re-arms itself on a setTimeout.
// That fights React's own rendering: the next render restores the original
// label while dataset.armed is still "yes", leaving a button that reads
// "Remove" and deletes on a single tap.
function ConfirmDelete({
  disabled,
  className,
  onConfirm,
}: {
  disabled?: boolean;
  className: string;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <button type="button" disabled={disabled} onClick={() => setArmed(true)} className={className}>
        Delete message
      </button>
    );
  }

  // text-sm text-text, not text-xs text-text-2: this sentence names what is
  // about to be destroyed and is the one thing here that has to be read.
  return (
    <span className="flex w-full flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-sm text-text">
        Delete this message for everyone? The text is erased, not hidden.
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        className="min-h-11 rounded-control border border-red px-3 text-xs text-red disabled:opacity-50"
      >
        Delete
      </button>
      <button
        type="button"
        onClick={() => setArmed(false)}
        className="min-h-11 rounded-control border border-divider px-3 text-xs text-text-2 hover:text-text"
      >
        Keep
      </button>
    </span>
  );
}

// The same two taps, with a box for the reason in between. The reason is
// genuinely optional and the student is shown it, so both facts are stated
// where it is typed rather than left to be guessed - an empty box here is a
// normal outcome, not an unfinished form.
function ConfirmBlock({
  authorName,
  disabled,
  className,
  onConfirm,
}: {
  authorName: string;
  disabled?: boolean;
  className: string;
  onConfirm: (reason: string) => void;
}) {
  const [armed, setArmed] = useState(false);
  const [reason, setReason] = useState("");

  if (!armed) {
    return (
      <button type="button" disabled={disabled} onClick={() => setArmed(true)} className={className}>
        Block {authorName}
      </button>
    );
  }

  return (
    <span className="flex w-full flex-wrap items-center justify-end gap-2">
      {/* The input is inside its own label, so the sentence IS the accessible
          name - no generated id to keep unique across a queue of reports. */}
      <label className="flex w-full flex-col gap-2 text-sm text-text">
        Pause {authorName} from posting in Community? Optional reason (shown to them) - leave it blank if you like.
        <input
          type="text"
          value={reason}
          autoFocus
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (optional)"
          className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-sm text-text placeholder:text-text-3"
        />
      </label>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setArmed(false);
          onConfirm(reason);
        }}
        className="min-h-11 rounded-control border border-red px-3 text-xs text-red disabled:opacity-50"
      >
        Pause {authorName}
      </button>
      <button
        type="button"
        onClick={() => {
          setArmed(false);
          setReason("");
        }}
        className="min-h-11 rounded-control border border-divider px-3 text-xs text-text-2 hover:text-text"
      >
        Keep
      </button>
    </span>
  );
}

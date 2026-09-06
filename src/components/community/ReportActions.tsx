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
// own row. Both of those also confirm first - the same window.confirm /
// window.prompt pattern the room's own moderation controls use, so a moderator
// meets one idiom in both places.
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
        setError("Could not do that. Check your connection and try again.");
      }
    });
  }

  const buttonBase =
    "flex min-h-11 items-center justify-center rounded-[2px] border px-3 text-xs transition-colors disabled:opacity-50";

  return (
    <div className="mt-3 border-t border-divider pt-3">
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
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Delete this message for everyone? The text is erased, not hidden.")) return;
              run(() => deleteReportedMessage(messageId));
            }}
            className={`${buttonBase} border-red/50 text-red hover:border-red`}
          >
            Delete message
          </button>
        )}

        {/* Only for students, and only once. community_blocks is students-only
            by design (blockUser in src/lib/community.ts refuses anything else,
            and re-checks the target's role itself), so offering this against a
            mentor would be a button that can only fail. */}
        {authorIsStudent && !authorBlocked && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const reason = window.prompt(
                `Pause ${authorName} from posting in Community? Optional reason (shown to them):`,
                ""
              );
              if (reason === null) return; // cancelled
              run(() => blockReportedAuthor(messageId, reason));
            }}
            className={`${buttonBase} border-red/50 text-red hover:border-red`}
          >
            Block {authorName}
          </button>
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

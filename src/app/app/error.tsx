"use client";

import { useEffect } from "react";
import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";
import { reportClientError } from "@/lib/client-errors";

// The signed-in app had no error boundary at all. Anything a server component
// or a server action under /app threw - a dropped database connection, a
// server action that no longer exists because a deploy landed while the tab
// was open - fell through to Next's own error screen: a bare frame with no
// wording a student can act on and, in production, no way back except the
// browser's reload button. This is that missing recovery path.
//
// Scope note: an error boundary catches its own page and everything BELOW it,
// but never its own layout. So a throw inside /app/layout.tsx itself (auth,
// the profile sync, the unread count) is NOT caught here - it bubbles to
// src/app/error.tsx, which is why that one exists too. Neither file may be
// removed on the assumption the other covers it.
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The console is where a developer can still read what actually threw.
    // It deliberately does NOT reach the page: a stack trace on screen tells a
    // 15-year-old nothing and reads like they broke something. In production
    // React replaces the message with a digest anyway, which is the one piece
    // worth showing, and it is shown below.
    console.error("App route error:", error);
    // And into the database, where the owner can see it without a student
    // having to report it. See src/lib/client-errors.ts - it never throws.
    void reportClientError({
      path: window.location.pathname,
      message: error.message,
      digest: error.digest,
      boundary: "app",
    });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full flex-1 flex-col items-center justify-center gap-5 bg-canvas px-4 py-16 text-center">
      <MountainMark className="h-16 w-16 text-divider" />
      <div className="max-w-sm">
        <h1 className="font-heading text-xl text-text">This page did not load</h1>
        <p className="mt-2 text-sm text-text-2">
          Something broke on our side, not yours. Your answers are safe - every
          one of them is saved the moment you give it.
        </p>
      </div>
      {/* Column-first so both controls are full width on a 375px phone, where
          two 44px targets side by side leave neither enough room to read. */}
      <div className="flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          // reset() re-renders the segment that threw. On a transient failure -
          // which is most of them - the page simply comes back, with no reload
          // and nothing lost from the rest of the app around it.
          onClick={reset}
          className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110"
        >
          Try again
        </button>
        <Link
          href="/app"
          className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
        >
          Go to home
        </Link>
      </div>
      {error.digest ? (
        // Not a stack trace - an opaque id. It is the only thing that lets
        // someone match this student's screen to a server log, so it is worth
        // the one dim line when they report the problem.
        <p className="text-xs text-text-3">Reference: {error.digest}</p>
      ) : null}
    </div>
  );
}

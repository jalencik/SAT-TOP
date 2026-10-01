"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";
import { reportClientError } from "@/lib/client-errors";

// The outermost catchable boundary. Two things reach it that src/app/app/
// error.tsx cannot catch, and both are real:
//
//  1. Anything thrown by /app/layout.tsx itself - auth.protect(), the profile
//     sync, the unread-message count. A boundary never catches its own layout,
//     only the tree below it, so without this file a failed profile sync gave
//     the whole signed-in app Next's bare error frame.
//  2. The public tree - the landing page, /courses, the legal pages - which
//     has no boundary of its own.
//
// It cannot catch a throw in src/app/layout.tsx (the root layout is above it);
// that case would need a global-error.tsx, and the root layout does no data
// work at all today, so there is nothing there to fail.
export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  // retry, NOT reset. reset() re-renders from the router cache, and for a
  // server-side failure - the /app layout's profile sync or unread count,
  // which is most of what reaches this file - that cached payload still holds
  // the error, so the same screen came straight back. retry() (Next 16.3) is
  // router.refresh() plus reset() in one transition: it actually re-asks the
  // server. src/app/app/error.tsx explains the same choice at more length.
  retry: () => void;
}) {
  // Disabled and saying so while the refetch is in flight, so a slow
  // connection does not read as a dead button.
  const [retrying, startRetry] = useTransition();

  useEffect(() => {
    console.error("Root route error:", error);
    // Also record it where the owner can see it. Until this existed, the only
    // way he learned a page was broken was if the student who hit it happened
    // to fill in a bug report - and most people just close the tab.
    //
    // void, and reportClientError never throws: the student is already looking
    // at an error screen and the one thing this must not do is make it worse.
    void reportClientError({
      path: window.location.pathname,
      message: error.message,
      digest: error.digest,
      boundary: "root",
    });
  }, [error]);

  // min-h-dvh, not min-h-screen. min-h-screen is 100vh - the viewport as it
  // would be with a phone's URL bar hidden - so inside a body whose minimum is
  // 100dvh this page is taller than the visible area and picks up a scroll it
  // does not need. On the two screens a student reaches when something has
  // ALREADY gone wrong, an unnecessary scroll into bare canvas is the worst
  // possible extra confusion. src/app/app/error.tsx already avoided this; these
  // two disagreed with it.
  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-center gap-5 bg-canvas px-4 py-16 text-center">
      <MountainMark className="h-16 w-16 text-divider" />
      <div className="max-w-sm">
        <h1 className="font-heading text-xl text-text">Something went wrong</h1>
        <p className="mt-2 text-sm text-text-2">
          This page could not load. It is a problem on our side - trying again
          usually fixes it.
        </p>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          onClick={() => startRetry(() => retry())}
          disabled={retrying}
          aria-busy={retrying}
          className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
        >
          {retrying ? "Trying again…" : "Try again"}
        </button>
        <Link
          href="/"
          className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
        >
          Go to the home page
        </Link>
      </div>
      {error.digest ? <p className="text-xs text-text-3">Reference: {error.digest}</p> : null}
    </div>
  );
}

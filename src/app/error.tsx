"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { OffPath, OTHER_WAY, WAY_ON } from "@/components/climb/OffPath";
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

  return (
    <OffPath
      full
      title="This page did not load"
      note={error.digest && `Reference: ${error.digest}`}
      actions={
        <>
          <button
            type="button"
            onClick={() => startRetry(() => retry())}
            disabled={retrying}
            aria-busy={retrying}
            className={WAY_ON}
          >
            {retrying ? "Trying again…" : "Try again"}
          </button>
          <Link href="/" className={OTHER_WAY}>
            Go to the home page
          </Link>
        </>
      }
    >
      <p>This is usually a short problem on our side, not yours. Wait a moment and try again.</p>
    </OffPath>
  );
}

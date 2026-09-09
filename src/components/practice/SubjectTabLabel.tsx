"use client";

import { useLinkStatus } from "next/link";

// THE GAP BETWEEN TAPPING A SUBJECT TAB AND THE PAGE CHANGING.
//
// The owner: "turning between math and reading is not being clickable even if
// so, it is taking sooo much fucking time". Both halves of that are one thing:
// the tab is not slow AND unresponsive, it is unresponsive BECAUSE it is slow
// and says nothing while it waits.
//
// WHY loading.tsx DOES NOT COVER THIS, which is the part worth writing down.
// /app/past-papers is a dynamic route - it awaits searchParams, and
// listPastPaperSections reaches getCurrentUserId, so every switch is a real
// server round trip. There IS a loading.tsx beside the page, and it cannot fire
// here: Next keys a segment's React tree by the cache key WITHOUT the search
// params, on the reasoning that search params should not throw away component
// state. So ?subject=math and ?subject=reading are the same key, the Suspense
// boundary is already mounted, and the router navigates inside a transition -
// React keeps showing the old UI rather than falling back. From the tap until
// the server answers, nothing on screen changes at all.
//
// So the feedback has to come from the link itself. useLinkStatus reads the
// pending state the Link provides to its own children, which is why this is a
// child component rather than a rewrite of the tab: the anchor, the href and
// the aria-current stay in the server component, so middle-click, open-in-new-
// tab and prefetch all still work, and the tests that pin aria-current and the
// 44px target keep passing untouched.
//
// STATIC, NOT ANIMATED. globals.css nulls .animate-ring, .animate-rise,
// .animate-pop and .animate-spin BY NAME under prefers-reduced-motion, so a
// pulsing bar here would be an infinite animation none of those rules cover.
//
// FULL-STRENGTH bg-blue, not blue/50. A half-opacity blue composited on this
// canvas lands near 2:1 against the surrounding surface, under the 3:1 that
// globals.css already cites when it rejected a lighter input border. A cue the
// student cannot see is not a cue.
export function SubjectTabLabel({
  label,
  isActive,
}: {
  label: string;
  isActive: boolean;
}) {
  const { pending } = useLinkStatus();
  // The tab already showing is already underlined, so it has nothing to say
  // while it reloads itself. Only the one being travelled to responds.
  const responding = pending && !isActive;

  return (
    <>
      <span className={responding ? "text-text" : undefined}>{label}</span>
      {responding ? (
        // Sits exactly on the anchor's own 2px bottom border, so the tab reads
        // as filling in rather than growing. aria-hidden and not interactive:
        // it is a repaint of a control that already announced itself, and the
        // 44px target is the whole anchor around it.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-[-2px] h-[2px] bg-blue"
        />
      ) : null}
    </>
  );
}

"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";
import { usePathname } from "next/navigation";

// BACK RETURNS TO THE SAME PLACE IN A LIST.
//
// A browser does this by itself when the PAGE scrolls. The signed-in app
// scrolls inside its own <main> (see AppShellClient), which no browser
// remembers: a student 60 mistakes down opened one, pressed Back and stood at
// the top again. This remembers for that one <main>, so every screen in the
// app gets it from here.
//
// All of it is kept outside the hook, because Courses has a layout of its own:
// between Home and Courses the <main> itself is replaced by another one.
//
// In memory only: a reload starts at the top, as it always did.

const GIVE_UP_MS = 4000;

// How far down each page was, by its path. A filter in the address changes
// nothing: it is the same page, and its last place is the right one.
const places = new Map<string, number>();
// Where Back or Forward has to end up. Null for every other way to a page.
let target: { pathname: string; top: number } | null = null;
// The page that is on screen. The address can already name the next one.
let shown: { main: HTMLElement; pathname: string } | null = null;

// The list can still be loading, so this waits until the page is long enough
// to hold the place. Clearing `target` stops it.
function settle(started: number) {
  if (target === null || shown === null) return;
  const { main, pathname } = shown;
  if (pathname !== target.pathname || performance.now() - started > GIVE_UP_MS) {
    target = null;
  } else if (main.scrollHeight - main.clientHeight >= target.top) {
    main.scrollTo({ top: target.top, behavior: "instant" });
    target = null;
  } else {
    requestAnimationFrame(() => settle(started));
  }
}

function onPopState() {
  const { pathname } = window.location;
  const top = places.get(pathname);
  target = top === undefined ? null : { pathname, top };
  // Next has its own listener for Back, and it can have the page in place
  // before this one is called. Otherwise the layout effect below does this.
  if (shown?.pathname === pathname) settle(performance.now());
}

// The student's own finger, mouse or key always wins.
function letGo() {
  target = null;
}

export function useScrollMemory(scroller: RefObject<HTMLElement | null>) {
  const pathname = usePathname();

  useLayoutEffect(() => {
    if (!scroller.current) return;
    shown = { main: scroller.current, pathname };
    settle(performance.now());
  }, [pathname, scroller]);

  useEffect(() => {
    const main = scroller.current;
    if (!main) return;
    const remember = () => {
      // Under the page on screen, not the address: after Back the old page can
      // go on scrolling for a moment under the address of the next one.
      if (shown) places.set(shown.pathname, main.scrollTop);
    };
    main.addEventListener("scroll", remember, { passive: true });
    // Never removed, and adding one twice changes nothing: Back can be pressed
    // while neither the old <main> nor the new one is there.
    window.addEventListener("popstate", onPopState);
    for (const type of ["pointerdown", "wheel", "keydown"] as const) {
      window.addEventListener(type, letGo, { passive: true });
    }
    return () => main.removeEventListener("scroll", remember);
  }, [scroller]);
}

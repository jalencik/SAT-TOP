"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

// A TAP IS A TAP, NOT THE END OF A SCROLL (Dec 26, the owner: the topic rows in
// Question Bank are "sensitive", a scroll on a phone could tick one).
//
// A thumb that lands on a row to stop a scroll, or drags a little while
// pressing, still produces a click. This lets a click through only when the
// finger stayed within 10px of where it went down and the list was not moving
// in the 150ms before. A keyboard press (detail 0) always counts.
const SLOP_PX = 10;
const SETTLE_MS = 150;

export function useTapGuard() {
  const down = useRef<{ x: number; y: number } | null>(null);
  const lastScroll = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      lastScroll.current = performance.now();
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  return {
    onPointerDown(event: PointerEvent) {
      down.current = { x: event.clientX, y: event.clientY };
      // A press that lands while the list is still gliding is a stop, not a pick.
      if (performance.now() - lastScroll.current < SETTLE_MS) down.current = null;
    },
    /** Wrap a click handler: it runs only for a real tap or a key press. */
    guard<E extends MouseEvent>(handler: (event: E) => void) {
      return (event: E) => {
        if (event.detail === 0) return handler(event);
        const start = down.current;
        down.current = null;
        if (!start) return;
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        if (moved > SLOP_PX) return;
        handler(event);
      };
    },
  };
}

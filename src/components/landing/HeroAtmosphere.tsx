"use client";

import { useEffect, useRef, type ReactNode } from "react";

// THE HERO PHOTOGRAPH LEANS TOWARDS THE CURSOR.
//
// The owner: "we gotta add some kind of effect that when you actually move
// your cursor you know, there should be background effect".
//
// WHY A WRAPPER AND NOT A HOOK IN Hero.tsx. Hero is an async server component -
// it awaits the question count and the mentor score - so it cannot hold state
// or an effect. This is the smallest possible client boundary: it renders its
// children untouched and only ever writes two CSS custom properties on its own
// element. The photograph, the washes and every word above them stay server-
// rendered, so none of that markup enters the client bundle.
//
// WHAT IT COSTS, WHICH IS THE PART THAT MATTERS HERE. This audience is on
// cheap Android phones on slow data:
//
//   - A touchscreen never runs any of it. The listener is only attached when
//     (pointer: fine) matches, so a phone does not download a behaviour it
//     cannot use, does not bind a move handler, and does not wake the
//     compositor. Same for prefers-reduced-motion.
//   - pointermove fires far faster than the screen refreshes. Writing a style
//     on every event would do the same work several times per frame, so the
//     event only records the coordinates and a single rAF writes them once per
//     frame. That is the difference between ~240 style writes a second and 60.
//   - The values go out as numbers on a custom property, and the transform
//     that reads them lives in globals.css. Nothing here touches layout: the
//     rule animates transform only, which the compositor can do without the
//     main thread.
//
// The damping - the way the image trails the cursor instead of snapping to it -
// is a CSS transition on the same rule, not a spring in JavaScript. It costs
// nothing per frame and stops the moment the cursor does.

export function HeroAtmosphere({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // THE BOX IS THE SECTION, NOT THIS WRAPPER. This component renders with
    // display:contents so it adds nothing to the layout - which also means it
    // has no box of its own, and getBoundingClientRect() on it is zeros. The
    // panel the cursor is actually moving over is the hero <section>, so the
    // listener and the custom properties both go there; the properties
    // inherit down to the photograph from anywhere above it.
    const host = ref.current?.closest("section");
    if (!(host instanceof HTMLElement)) return;
    const el = host;

    // A cursor to follow, and permission to move. Checked here rather than in
    // CSS alone so the listener itself is never attached on a phone.
    const finePointer = window.matchMedia("(pointer: fine)");
    const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || stillness.matches) return;

    let frame = 0;
    let px = 0;
    let py = 0;

    const write = () => {
      frame = 0;
      el.style.setProperty("--hero-px", px.toFixed(3));
      el.style.setProperty("--hero-py", py.toFixed(3));
    };

    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      // -1 at one edge, 0 in the middle, 1 at the other. Negated so the
      // photograph leans INTO the cursor rather than fleeing it, which is what
      // reads as depth rather than as a bug.
      px = -((event.clientX - box.left) / box.width - 0.5) * 2;
      py = -((event.clientY - box.top) / box.height - 0.5) * 2;
      if (frame === 0) frame = requestAnimationFrame(write);
    };

    // Leaving the panel settles it back to centre instead of stranding the
    // photograph wherever the cursor happened to exit.
    const onLeave = () => {
      px = 0;
      py = 0;
      if (frame === 0) frame = requestAnimationFrame(write);
    };

    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave, { passive: true });
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="contents">
      {children}
    </div>
  );
}

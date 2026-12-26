"use client";

import { useEffect, useRef, type ReactNode } from "react";

// SECTIONS ARRIVE AS THE PAGE IS SCROLLED TO THEM.
//
// The owner: "you gotta animate the landing page as well, some things should
// actually animate there in a solid and professional way".
//
// THE ONE RULE THIS IS BUILT AROUND: IT MUST FAIL VISIBLE.
//
// The obvious way to write this is to render the content hidden and let a
// script reveal it. That is also how a landing page ends up blank: if the
// script does not run - a slow phone that hydrates late, a stalled bundle on a
// bad connection, a browser without IntersectionObserver - the content never
// arrives, and the visitor sees an empty page instead of an unanimated one.
// This audience is exactly the one that hits all three.
//
// So the markup ships with no starting state at all. This component adds the
// .reveal class itself, and only after it has confirmed IntersectionObserver
// exists and motion is allowed. Nothing this file does can leave content
// hidden, because hiding is the last thing it does rather than the first.
//
// WHY THERE IS NO FLASH. The class is added in an effect, after paint, so an
// element already on screen would be painted, then hidden, then faded back in.
// That is why this is used only BELOW the fold - Features down. Those sections
// are off-screen when the effect runs, so the state they are put into is never
// the state anyone sees. The hero, which is on screen immediately, is not
// wrapped in this at all.
//
// Motion is opacity and transform only, and both are switched off under
// prefers-reduced-motion in globals.css as well as here - belt and braces,
// because the CSS also covers a visitor who turns the preference on after the
// page has loaded.

export function Reveal({
  children,
  delayMs = 0,
  className = "",
}: {
  children: ReactNode;
  /** Stagger for a row of cards. Kept small - this is punctuation, not a show. */
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // A section whose parts are marked data-reveal-item brings them in one by
    // one, each as IT is scrolled to, rather than all at once with the
    // section: on a phone the last card of a grid is a screen below the
    // first. The section itself then holds still, so nothing fades twice.
    const items = Array.from(el.querySelectorAll<HTMLElement>("[data-reveal-item]"));
    const targets: HTMLElement[] = items.length > 0 ? items : [el];
    if (items.length > 0) {
      el.classList.add("reveal-items");
      for (const item of items) {
        const own = Number(item.dataset.revealItem);
        if (own > 0) item.style.setProperty("--reveal-delay", `${own}ms`);
      }
    } else {
      if (delayMs > 0) el.style.setProperty("--reveal-delay", `${delayMs}ms`);
      el.classList.add("reveal");
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-revealed", "true");
          // Once only. A section that fades out again when scrolled past is
          // the thing that makes a page feel restless rather than considered,
          // and it keeps an observer alive for the life of the page.
          observer.unobserve(entry.target);
        }
      },
      // Fires a little before the top edge arrives, so the movement finishes
      // as the section settles rather than starting after it has stopped.
      // A part waits until a fifth of it is in view, and 12% up from the
      // bottom edge (Dec 26 audit, F-122: the motion "plays before the
      // content is on screen"). A whole section still starts at its edge.
      { rootMargin: "0px 0px -12% 0px", threshold: items.length > 0 ? 0.2 : 0.05 }
    );

    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [delayMs]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

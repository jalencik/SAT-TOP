"use client";

import { useEffect, useRef } from "react";

// A FIGURE THAT COUNTS UP TO ITSELF, once, when it is first scrolled to.
//
// Fails visible, like Reveal: the server draws the real figure and nothing
// here can hide it. It only counts when the figure is still below the screen
// when the page arrives - a figure already in view keeps its value rather than
// jumping to 0 and back - and never when less motion is asked for. Only the
// digits move; a "+" or a comma stays where it is.
export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const match = value.match(/^(\D*)([\d,]+)(\D*)$/);
    if (!match) return;
    const [, before, digits, after] = match;
    const target = Number(digits.replace(/,/g, ""));
    if (!Number.isFinite(target) || target === 0) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;

    const write = (n: number) => {
      el.textContent = `${before}${digits.includes(",") ? n.toLocaleString("en-US") : String(n)}${after}`;
    };
    let frame = 0;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1100);
        const eased = 1 - Math.pow(1 - t, 3);
        write(Math.round(target * eased));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      write(0);
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      el.textContent = value;
    };
  }, [value]);

  return (
    <span ref={ref} className="tabular-nums">
      {value}
    </span>
  );
}

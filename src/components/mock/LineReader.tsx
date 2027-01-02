"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useT } from "@/lib/i18n/client";

// BLUEBOOK'S LINE READER (Pro, Jan 2 2027): a clear band a few lines tall with
// the rest of the screen dimmed, to keep the eye on one line of a passage. It
// is moved by the grip on its right, by a finger or the mouse, or by the arrow
// keys once the grip has focus. The dimmed parts take no taps, so the answers
// under them can still be picked, as on the real test.

const BAND = 96;
const STEP = 24;

export function LineReader({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [top, setTop] = useState(() => (typeof window === "undefined" ? 240 : Math.round(window.innerHeight * 0.4)));
  const grab = useRef<number | null>(null);

  const place = (next: number) => {
    const max = (typeof window === "undefined" ? 800 : window.innerHeight) - BAND;
    setTop(Math.min(Math.max(0, Math.round(next)), Math.max(0, max)));
  };

  function down(e: ReactPointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = e.clientY - top;
  }
  function move(e: ReactPointerEvent<HTMLButtonElement>) {
    if (grab.current === null) return;
    place(e.clientY - grab.current);
  }
  function up() {
    grab.current = null;
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-30" data-line-reader>
      <div className="absolute inset-x-0 top-0 bg-bar/70" style={{ height: top }} />
      <div
        className="absolute inset-x-0 border-y-2 border-sun"
        style={{ top, height: BAND }}
      >
        <div className="pointer-events-auto absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-1">
          <button
            type="button"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                place(top - STEP);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                place(top + STEP);
              }
            }}
            aria-label={t("Move the line reader. Arrow keys move it up and down.")}
            className="flex h-11 w-11 touch-none cursor-grab items-center justify-center rounded-control bg-sun text-on-sun active:cursor-grabbing"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Hide line reader")}
            className="flex h-11 w-11 items-center justify-center rounded-control bg-surface text-text"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-bar/70" style={{ top: top + BAND }} />
    </div>
  );
}

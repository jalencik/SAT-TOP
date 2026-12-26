"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

// THE BREAK BEFORE MATH (Dec 26 audit, F-074). The real Digital SAT gives ten
// minutes between Reading & Writing and Math. The intro used to say only "Take
// your break before you press it", so most students went straight on.
//
// Nothing is timed on the server here: the module clock starts only when the
// student presses Start, so this countdown is advice, not a rule. It is
// remembered per attempt in sessionStorage, so a reload does not hand back a
// fresh ten minutes, and at zero it offers Math without starting it.
const BREAK_MS = 10 * 60 * 1000;

function startedAt(sessionId: string): number {
  const key = `sat-top-mock-break-${sessionId}`;
  try {
    const saved = Number(window.sessionStorage.getItem(key));
    if (saved > 0) return saved;
    const now = Date.now();
    window.sessionStorage.setItem(key, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function BreakCard({ sessionId }: { sessionId: string }) {
  const t = useT();
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const from = startedAt(sessionId);
    const tick = () => setLeft(Math.max(0, BREAK_MS - (Date.now() - from)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sessionId]);

  const over = left === 0;
  return (
    <div className="rounded-card bg-surface px-5 py-5 text-center">
      <p className="text-base font-medium text-text-2">{over ? t("Break over") : t("Break")}</p>
      <p className="mt-1 font-heading text-4xl font-semibold tabular-nums text-text" aria-live="off">
        {left === null ? "10:00" : clock(left)}
      </p>
      <p className="mt-2 text-base text-text-2">
        {over
          ? t("Start Math when you are ready.")
          : t("Reading and Writing is done. Rest before Math, as you would on test day.")}
      </p>
      {!over && (
        <ul className="mx-auto mt-4 flex max-w-xs flex-col gap-1.5 text-left text-sm text-text-2">
          <li>{t("Stand up, stretch and look away from the screen.")}</li>
          <li>{t("Drink some water.")}</li>
          <li>{t("Keep this page open. Math waits until you press Start.")}</li>
        </ul>
      )}
    </div>
  );
}

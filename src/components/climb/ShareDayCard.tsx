"use client";

import { useRef, useState } from "react";
import { DayCard } from "@/components/climb/DayCard";
import { heightOfDay, stageOfDay } from "@/components/climb/ClimbScene";
import { sharePicture, svgToPng } from "@/lib/card-image";

// SHARE A DAY OF THE CLIMB (the owner's pick, Jan 2 2027): the card of the
// last finished day, made into a picture in the phone and handed to its share
// sheet, so a student can post it to Telegram or Instagram. Nothing leaves the
// phone unless they choose where it goes; where a browser cannot share a file
// the picture is saved instead.
//
// The card is drawn once more out of sight, at the size of the picture, so the
// one on screen is never touched.
export function ShareDayCard({
  day,
  label,
  shareLabel,
  busyLabel,
  savedLabel,
  shareText,
  className = "",
}: {
  day: number;
  /** Read aloud for the hidden card. */
  label: string;
  shareLabel: string;
  busyLabel: string;
  savedLabel: string;
  shareText: string;
  className?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");

  async function share() {
    const svg = holder.current?.querySelector("svg");
    if (!svg || state === "busy") return;
    setState("busy");
    const file = await svgToPng(svg, 1080, `sat-top-day-${day}.png`);
    if (!file) {
      setState("idle");
      return;
    }
    const how = await sharePicture(file, shareText);
    setState(how === "saved" ? "saved" : "idle");
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={share}
        disabled={state === "busy"}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-control border-2 border-divider px-5 font-semibold text-text transition-colors hover:bg-lift disabled:opacity-70"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0" aria-hidden="true">
          <path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
        </svg>
        {state === "busy" ? busyLabel : shareLabel}
      </button>
      {state === "saved" && (
        <p role="status" className="mt-1.5 text-center text-sm text-text-2">
          {savedLabel}
        </p>
      )}
      <div ref={holder} aria-hidden="true" className="pointer-events-none fixed top-0 -left-[9999px] w-[600px] opacity-0">
        <DayCard stage={stageOfDay(day)} height={heightOfDay(day)} number={day} title="DAILY PRACTICE" label={label} />
      </div>
    </div>
  );
}

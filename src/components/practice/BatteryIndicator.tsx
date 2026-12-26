"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

// Battery level above the More button while focus mode is on (spec item 23).
// It stands in the blank top of that button's box, so the two together are no
// taller than the strip, and a tap on it is a tap on More.
//
// navigator.getBattery() is a Chromium-only API: Firefox removed it in 2017
// over fingerprinting, and Safari never shipped it. So this renders NOTHING at
// all where it is unavailable. A placeholder or a guessed percentage would be
// worse than an empty space - a student deciding whether to start a module
// needs a real number or no number.

type BatteryManager = {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
};

type BatteryReading = { percent: number; charging: boolean };

export function BatteryIndicator() {
  const t = useT();
  const [reading, setReading] = useState<BatteryReading | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
    if (typeof nav.getBattery !== "function") return;

    let cancelled = false;
    let manager: BatteryManager | null = null;
    function update() {
      if (cancelled || !manager) return;
      setReading({ percent: Math.round(manager.level * 100), charging: manager.charging });
    }
    nav
      .getBattery()
      .then((battery) => {
        if (cancelled) return;
        manager = battery;
        update();
        battery.addEventListener("levelchange", update);
        battery.addEventListener("chargingchange", update);
      })
      // Some Chromium builds expose the method and reject the call (insecure
      // context, embedded webview). Same outcome as not having it: show
      // nothing.
      .catch(() => {});

    return () => {
      cancelled = true;
      manager?.removeEventListener("levelchange", update);
      manager?.removeEventListener("chargingchange", update);
    };
  }, []);

  if (!reading) return null;

  const low = reading.percent <= 20 && !reading.charging;

  return (
    <div
      className={`pointer-events-none relative z-10 -mb-2.5 flex items-center gap-1 pt-1 text-note leading-none tabular-nums ${
        low ? "text-red" : "text-text-2"
      }`}
      title={reading.charging ? t("Battery, charging") : t("Battery")}
    >
      <svg width="18" height="12" viewBox="0 0 26 14" aria-hidden="true" className="shrink-0">
        <rect
          x="0.75"
          y="0.75"
          width="21"
          height="12.5"
          rx="1.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path d="M23.5 4.5v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="2.75" y="2.75" width={Math.max(1, (reading.percent / 100) * 17)} height="8.5" fill="currentColor" />
      </svg>
      <span>
        {reading.percent}%{reading.charging ? "+" : ""}
      </span>
    </div>
  );
}

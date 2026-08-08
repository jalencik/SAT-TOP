"use client";

import { useEffect, useState } from "react";
import { SocialModal } from "@/components/app/SocialModal";

// Dashboard-only nudge to follow Instagram/Telegram, at most once per
// Tashkent calendar day (matches the day-boundary convention in
// src/lib/ai-budget.ts) - a device preference, not account data, so
// localStorage is enough; no round trip to Supabase for this.
const LAST_SHOWN_KEY = "sat-top-social-prompt-last-shown";

function todayInTashkent(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
}

export function DailySocialPrompt() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const today = todayInTashkent();
    let lastShown: string | null = null;
    try {
      lastShown = window.localStorage.getItem(LAST_SHOWN_KEY);
    } catch {
      // Private-browsing/localStorage-disabled: skip the prompt rather than
      // showing it on every single page load with no way to remember it.
      return;
    }
    if (lastShown === today) return;

    // A beat after paint, so it never competes with the dashboard's own
    // first render for a student's attention on a slow connection.
    const timer = setTimeout(() => {
      setOpen(true);
      try {
        window.localStorage.setItem(LAST_SHOWN_KEY, today);
      } catch {
        // Nothing to do - worst case the prompt reappears next load.
      }
    }, 800);
    return () => clearTimeout(timer);
  }, []);

  return <SocialModal open={open} onClose={() => setOpen(false)} />;
}

"use client";

import { useEffect, useState } from "react";
import { SocialNudgeModal, type SocialPlatform } from "@/components/app/SocialNudgeModal";

// Dashboard-only nudge to follow Instagram/Telegram - Changes.pdf item 14.
// At most ONE of the two shows, at most once per Tashkent calendar day
// (matches the day-boundary convention in src/lib/ai-budget.ts), alternating
// which platform between days so the same one never repeats back to back -
// his own words: "show one on a visit, the other on a later visit, not both
// back to back", "so [the student] isn't fed up". A device preference, not
// account data, so localStorage is enough; no round trip to Supabase.
const STORAGE_KEY = "sat-top-social-prompt-state";

type StoredState = { date: string; platform: SocialPlatform };

function todayInTashkent(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
}

function readStored(): StoredState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    if (typeof parsed.date === "string" && (parsed.platform === "instagram" || parsed.platform === "telegram")) {
      return { date: parsed.date, platform: parsed.platform };
    }
  } catch {
    // Corrupt or inaccessible storage (private browsing) - treat as
    // "never shown" rather than throwing.
  }
  return null;
}

export function DailySocialPrompt() {
  const [platform, setPlatform] = useState<SocialPlatform | null>(null);

  useEffect(() => {
    const today = todayInTashkent();
    const last = readStored();
    if (last?.date === today) return; // Already shown once today.

    // Alternate rather than repeat. Instagram first on a brand-new device -
    // it is named first in the spec - then whichever one the last shown day
    // was not.
    const next: SocialPlatform = last?.platform === "instagram" ? "telegram" : "instagram";

    // A beat after paint, so it never competes with the dashboard's own
    // first render for a student's attention on a slow connection.
    const timer = setTimeout(() => {
      setPlatform(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ date: today, platform: next }));
      } catch {
        // Nothing to do - worst case the prompt reappears next load.
      }
    }, 800);
    return () => clearTimeout(timer);
  }, []);

  if (!platform) return null;
  return <SocialNudgeModal platform={platform} open onClose={() => setPlatform(null)} />;
}

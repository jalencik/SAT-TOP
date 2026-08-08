"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon } from "@/components/app/icons";

// Changes.pdf item 13: a one-time confirmation banner right after a
// successful sign-in or sign-up, green, top of screen, auto-dismissing.
//
// There is no Clerk client event for "a sign-in/up JUST completed" - the
// signed-in state looks identical whether the session is one second or one
// month old. So the signal rides on the redirect itself instead:
// src/app/sign-in and src/app/sign-up set fallbackRedirectUrl to
// /app?auth=login or /app?auth=signup, and src/app/app/page.tsx reads that
// once and hands it down here as `variant`. The very first effect below
// scrubs the query param with router.replace so refreshing or sharing the
// URL never re-shows it.
//
// Green needs a per-theme ink, the same problem --color-on-yellow already
// solved: dark mode's --color-green (#3DD68C) is light and needs dark text
// (white-on-it is ~1.9:1, far under AA), light mode's (#15803d) is dark and
// needs light text (dark-on-it is ~4.2:1, under AA). --color-canvas already
// sits at the correct end of the scale in both themes - near-black in dark
// mode, near-white in light mode - so text-canvas gives the right ink for
// free without a new token: ~11:1 in dark mode, ~4.7:1 in light mode.
const MESSAGES = {
  login: "Login successful! Welcome back.",
  signup: "Sign up successful! Welcome to our platform.",
} as const;

const VISIBLE_MS = 4500;
const LEAVE_MS = 300;

export function AuthToast({ variant }: { variant: "login" | "signup" | null }) {
  const router = useRouter();
  const [state, setState] = useState<"shown" | "leaving" | "hidden">(variant ? "shown" : "hidden");

  // Strip ?auth=... immediately - the toast's own state carries it from here,
  // so the URL does not need to keep announcing "you just signed in" after
  // the first paint.
  useEffect(() => {
    if (!variant) return;
    router.replace("/app", { scroll: false });
    // Only ever meant to run once, off the variant this page loaded with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state !== "shown") return;
    const timer = setTimeout(() => setState("leaving"), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (state !== "leaving") return;
    const timer = setTimeout(() => setState("hidden"), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  if (!variant || state === "hidden") return null;

  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4" role="status" aria-live="polite">
      <div
        className={`animate-rise flex max-w-sm items-center gap-3 rounded-[2px] bg-green py-3 pr-2 pl-4 shadow-lg transition-opacity duration-300 ${
          state === "leaving" ? "opacity-0" : "opacity-100"
        }`}
      >
        <CheckIcon className="h-5 w-5 shrink-0 text-canvas" aria-hidden="true" />
        <p className="flex-1 text-sm font-medium text-canvas">{MESSAGES[variant]}</p>
        <button
          type="button"
          onClick={() => setState("leaving")}
          aria-label="Dismiss"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-canvas/70 hover:text-canvas"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

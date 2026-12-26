"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon } from "@/components/app/icons";
import { CloseIcon } from "@/components/practice/exam-icons";
import { DailySocialPrompt } from "@/components/app/DailySocialPrompt";
import { useT } from "@/lib/i18n/client";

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
// The words themselves are deliberately flat. These two were the only
// exclamation marks in the entire product, and "Welcome to our platform" is
// the voice of a landing page written for whoever is buying, not of a study
// tool talking to a 15-year-old who has just made an account to do maths on
// their phone. Everywhere else the app confirms things the way it confirms an
// answer: it says what happened and stops. The green bar and the tick already
// carry the good news; the sentence does not need to carry it twice.
// "SAT TOP", not "our platform" - a student joins a named thing.
const MESSAGES = {
  login: "Signed in. Welcome back.",
  signup: "Account created. Welcome to SAT TOP.",
} as const;

const VISIBLE_MS = 4500;
const LEAVE_MS = 300;

export function AuthToast({ variant }: { variant: "login" | "signup" | null }) {
  const router = useRouter();
  const t = useT();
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
        className={`animate-rise flex max-w-sm items-center gap-3 rounded-card bg-green py-3 pr-2 pl-4 shadow-lg transition-opacity duration-300 ${
          state === "leaving" ? "opacity-0" : "opacity-100"
        }`}
      >
        <CheckIcon className="h-5 w-5 shrink-0 text-canvas" aria-hidden="true" />
        <p className="flex-1 text-sm font-medium text-canvas">{t(MESSAGES[variant])}</p>
        <button
          type="button"
          onClick={() => setState("leaving")}
          aria-label={t("Dismiss")}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-canvas/70 hover:text-canvas"
        >
          <CloseIcon aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

// Wraps the AuthToast-vs-DailySocialPrompt choice src/app/app/page.tsx used
// to make inline as `{authVariant ? <AuthToast ... /> : <DailySocialPrompt />}`.
// That ternary was a real bug: AuthToast's own mount effect strips ?auth=...
// from the URL via router.replace(), and AppHomePage reads searchParams
// (making it a dynamic segment Next always re-fetches on navigation), so
// that replace causes AppHomePage to re-render moments later with
// authVariant back to null. With the ternary living in the server component,
// that re-render swapped the JSX from <AuthToast> to <DailySocialPrompt> -
// two different component types in the same slot - which unmounts AuthToast
// immediately instead of letting its own 4.5s-visible/300ms-fade timers run.
// The toast was disappearing in well under a second, with no fade, every
// single time, instead of "auto-dismissing" the way Changes.pdf item 13
// and the copy above describe.
//
// The fix has to live in a client component so it can remember the variant
// this page loaded with independent of that later re-render: useState's
// initializer runs once, on mount, and does not re-run just because the
// `authVariant` prop changes on a subsequent render - so the toast/prompt
// choice made here is made exactly once, for good, the instant this mounts.
export function DashboardNotice({ authVariant }: { authVariant: "login" | "signup" | null }) {
  const [initialVariant] = useState(authVariant);
  if (initialVariant) return <AuthToast variant={initialVariant} />;
  return <DailySocialPrompt />;
}

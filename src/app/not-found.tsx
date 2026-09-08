import type { Metadata } from "next";
import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";

// The page behind every 404: an unmatched URL, and every notFound() thrown
// from a route with no not-found.tsx of its own (all of them - this is the
// only one). Without this file production showed Next's default frame, a
// white box saying "404 | This page could not be found." in a font and
// palette that are nobody's, with no way onward except the browser's Back.
//
// A 404 here is usually a shared link that was mistyped in a Telegram chat
// or a question-bank URL from before a route moved, so the three exits are
// the three places such a student was most likely trying to reach: the home
// page, the public topic guide, and sign-in for the app itself. Uzbek first,
// English alongside - this is the one page a student may land on without
// having chosen a language yet.
//
// It renders inside the root layout, so the fonts, tokens and theme script
// are all present; nothing here is special-cased.
//
// WHY EVERY UZBEK RUN BELOW CARRIES lang="uz". The document is lang="en" (see
// the note on <html> in src/app/layout.tsx), which is the right call for a
// site whose chrome, legal pages and app are English. This is the one page
// that mixes both languages inside single sentences, so without the markers a
// screen reader reads "Sahifa topilmadi" and "Bosh sahifa" with English
// pronunciation rules, and a translation tool skips them as already-English.
// Same convention as ScoreExplorer's Uzbek quotes and the lang="uz" wrappers
// on the topic pages. The <title> is Uzbek and cannot be marked - HTML has no
// per-title language - which is a limitation, not an oversight.

export const metadata: Metadata = {
  title: "Sahifa topilmadi",
  // A missing page must never be indexed as if it were content.
  robots: { index: false, follow: false },
};

export default function NotFound() {
  // min-h-dvh, not min-h-screen. min-h-screen is 100vh - the viewport as it
  // would be with a phone's URL bar hidden - so inside a body whose minimum is
  // 100dvh this page is taller than the visible area and picks up a scroll it
  // does not need. On the two screens a student reaches when something has
  // ALREADY gone wrong, an unnecessary scroll into bare canvas is the worst
  // possible extra confusion. src/app/app/error.tsx already avoided this; these
  // two disagreed with it.
  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-center gap-5 bg-canvas px-4 py-16 text-center">
      <MountainMark className="h-16 w-16 text-divider" />
      <div className="max-w-sm">
        <p className="font-heading text-sm text-text-3">404</p>
        <h1 lang="uz" className="mt-2 font-heading text-xl text-text">
          Sahifa topilmadi
        </h1>
        <p className="mt-2 text-sm text-text-2">
          Page not found.{" "}
          <span lang="uz">
            Bu havola eskirgan yoki noto&lsquo;g&lsquo;ri bo&lsquo;lishi mumkin
          </span>{" "}
          - the link may be old or mistyped.
        </p>
      </div>
      <nav
        aria-label="Where to go instead"
        className="flex w-full max-w-sm flex-col gap-2 sm:w-auto sm:flex-row sm:justify-center"
      >
        <Link
          href="/"
          className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110"
        >
          <span lang="uz">Bosh sahifa</span>&nbsp;&middot;&nbsp;Home
        </Link>
        <Link
          href="/sat-mavzulari"
          className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
        >
          <span lang="uz">SAT mavzulari</span>&nbsp;&middot;&nbsp;Topics
        </Link>
        <Link
          href="/sign-in"
          className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
        >
          <span lang="uz">Kirish</span>&nbsp;&middot;&nbsp;Sign in
        </Link>
      </nav>
    </div>
  );
}

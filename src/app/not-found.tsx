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

export const metadata: Metadata = {
  title: "Sahifa topilmadi",
  // A missing page must never be indexed as if it were content.
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center gap-5 bg-canvas px-4 py-16 text-center">
      <MountainMark className="h-16 w-16 text-divider" />
      <div className="max-w-sm">
        <p className="font-heading text-sm text-text-3">404</p>
        <h1 className="mt-2 font-heading text-xl text-text">Sahifa topilmadi</h1>
        <p className="mt-2 text-sm text-text-2">
          Page not found. Bu havola eskirgan yoki noto&lsquo;g&lsquo;ri bo&lsquo;lishi mumkin - the link
          may be old or mistyped.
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
          Bosh sahifa &middot; Home
        </Link>
        <Link
          href="/sat-mavzulari"
          className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
        >
          SAT mavzulari &middot; Topics
        </Link>
        <Link
          href="/sign-in"
          className="flex min-h-11 items-center justify-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
        >
          Kirish &middot; Sign in
        </Link>
      </nav>
    </div>
  );
}

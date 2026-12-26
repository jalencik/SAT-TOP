import type { Metadata } from "next";
import Link from "next/link";
import { OffPath, OTHER_WAY, WAY_ON } from "@/components/climb/OffPath";

// THE PAGE BEHIND EVERY 404 outside the app: an address that does not exist, and
// every notFound() on a public page. A page missing inside the app is
// src/app/app/not-found.tsx, which keeps the menu.
//
// Somebody who lands here mostly followed a link that was cut off or mistyped in
// a Telegram chat, and has not chosen a language yet. So the page says what
// happened in Uzbek and then in English, and each button is in one language.
//
// THE SECOND BUTTON GOES TO /app AND NOT TO /sign-in. This page can't know who is
// looking. /app opens for a student who is signed in and asks everybody else to
// sign in first, so it is right for both; "Sign in" was a strange thing to offer
// a student in the middle of practice.
//
// Every Uzbek run carries lang="uz", because the document is lang="en": without
// it a screen reader reads "Sahifa topilmadi" by English rules. The <title> is
// Uzbek too and can't be marked, HTML has no way to do that.

export const metadata: Metadata = {
  title: "Page not found",
  // A missing page must never be indexed as if it were content.
  robots: { index: false, follow: false },
};

export default function NotFound() {
  // English first (Dec 26 audit, F-130): the buttons were Uzbek only, and an
  // English visitor could not read where they led. The Uzbek line stays, as
  // the second line under the title and the second paragraph.
  return (
    <OffPath
      full
      title={
        <>
          Page not found
          <span lang="uz" className="mt-1 block text-lg font-normal">
            Sahifa topilmadi
          </span>
        </>
      }
      note="404"
      actions={
        <nav aria-label="Where to go instead" className="contents">
          <Link href="/" className={WAY_ON}>
            Home
          </Link>
          <Link href="/app" className={OTHER_WAY}>
            Practice
          </Link>
          <Link href="/sat-mavzulari" lang="uz" className={OTHER_WAY}>
            SAT mavzulari
          </Link>
        </nav>
      }
    >
      <p>The link may be old or mistyped.</p>
      <p lang="uz">Havola eskirgan yoki noto&apos;g&apos;ri yozilgan bo&apos;lishi mumkin.</p>
    </OffPath>
  );
}

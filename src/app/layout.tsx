import type { Metadata } from "next";
import { Unbounded, Onest } from "next/font/google";
import "./globals.css";

const unbounded = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin"],
});

// Site-wide fallback only. The landing page generates its own description
// from the database - CLAUDE.md forbids hardcoding student statistics in the
// UI, and a share preview is UI. The previous text here also advertised mocks
// and a calculator, neither of which exists in the app yet.
export const metadata: Metadata = {
  title: {
    default: "SAT TOP — Reach your Summit",
    template: "%s · SAT TOP",
  },
  description:
    "Digital SAT practice for Uzbek students: real questions with the official written explanation, live courses, and mentors who scored 1500+.",
};

// <ClerkProvider> deliberately does NOT wrap this layout. It is a client
// component, so mounting it here put Clerk's browser SDK in the shared chunk
// that every route downloads - measured at 99.4 KB of the landing page's
// 331.1 KB of JavaScript, for a page with no Clerk component on it. It is now
// mounted only in the two subtrees that use client-side Clerk components:
// src/app/app/layout.tsx and src/app/sign-in. Server-side auth() and
// currentUser() read from middleware and never needed the provider.
// The appearance config those two share lives in src/lib/clerk-appearance.ts.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${unbounded.variable} ${onest.variable} h-full antialiased dark`}
    >
      <head>
        {/* Runs before first paint so a light-mode student never sees a
            dark flash on load. Reads the same key ThemeToggle writes. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('sat-top-theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-canvas text-text">
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Unbounded, Onest } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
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

const clerkAppearance = {
  variables: {
    colorPrimary: "#3D7BFF",
    colorBackground: "#141820",
    colorText: "#F2F4F7",
    colorTextSecondary: "#98A2B3",
    colorInputBackground: "#0A0C10",
    colorInputText: "#F2F4F7",
    colorDanger: "#FF6B6B",
    colorSuccess: "#3DD68C",
    colorWarning: "#FFC53D",
    colorNeutral: "#242A35",
    borderRadius: "2px",
    fontFamily: "var(--font-onest), Arial, Helvetica, sans-serif",
  },
  elements: {
    card: "shadow-none border border-divider",
    footer: "hidden",
  },
} as const;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/">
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
    </ClerkProvider>
  );
}

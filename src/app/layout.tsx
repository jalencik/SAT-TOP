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

export const metadata: Metadata = {
  title: "SAT TOP — Reach your Summit",
  description:
    "Real-exam-style Digital SAT mocks with the official explanation for every question, for Uzbek students. 15 students, average +111 points.",
};

// Clerk renamed these appearance variables and the old names are silently
// ignored - which is why the sign-in card rendered Clerk's default dark text
// on our dark background, with a white input: every colour we set was being
// dropped. The mapping (deprecated -> current) is:
//   colorText           -> colorForeground
//   colorTextSecondary  -> colorMutedForeground
//   colorInputText      -> colorInputForeground
//   colorInputBackground-> colorInput
//
// Values are our own design tokens rather than hard-coded hex, so the sign-in
// screen follows the light/dark theme with everything else instead of being a
// second palette that has to be kept in sync by hand. Each carries a hex
// fallback in case the stylesheet has not applied yet on first paint.
const clerkAppearance = {
  variables: {
    colorPrimary: "var(--color-blue, #3d7bff)",
    colorBackground: "var(--color-surface, #141820)",
    colorForeground: "var(--color-text, #f2f4f7)",
    colorMutedForeground: "var(--color-text-2, #98a2b3)",
    colorInput: "var(--color-canvas, #0a0c10)",
    colorInputForeground: "var(--color-text, #f2f4f7)",
    colorPrimaryForeground: "#ffffff",
    colorBorder: "var(--color-divider, #242a35)",
    colorNeutral: "var(--color-text-2, #98a2b3)",
    colorDanger: "var(--color-red, #ff6b6b)",
    colorSuccess: "var(--color-green, #3dd68c)",
    colorWarning: "var(--color-yellow, #ffc53d)",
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

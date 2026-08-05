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
    "Real-exam-style Digital SAT mocks, a built-in calculator, and an SAT community for Uzbek students. 15 students, average +111 points.",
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
        className={`${unbounded.variable} ${onest.variable} h-full antialiased dark`}
      >
        <body className="min-h-full flex flex-col font-sans bg-canvas text-text">
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}

import { SignIn, ClerkProvider } from "@clerk/nextjs";
import Link from "next/link";
import { MountainIcon } from "@/components/app/icons";
import { clerkAppearance } from "@/lib/clerk-appearance";

export const metadata = { title: "Sign in" };

// The provider is mounted here rather than in the root layout so that visitors
// who never reach this page do not download Clerk at all - see the note in
// src/app/app/layout.tsx.
export default function SignInPage() {
  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/">
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-16">
        {/* The wordmark carries the summit mark here the same way it does in the
            app sidebar and the landing nav - a sign-in page with a bare text
            heading reads like a developer placeholder, and this is the first
            screen a student sees. Links home so an accidental arrival is not a
            dead end. */}
        <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="SAT TOP home">
          <MountainIcon className="h-8 w-8 text-yellow" />
          <span className="font-heading text-2xl tracking-wide text-text">SAT TOP</span>
        </Link>

        <SignIn withSignUp fallbackRedirectUrl="/app" />

        <p className="max-w-xs text-center text-xs text-text-3">
          Your practice history is tied to this account, so use the same one each time.
        </p>
      </div>
    </ClerkProvider>
  );
}

import { SignUp, ClerkProvider } from "@clerk/nextjs";
import Link from "next/link";
import { MountainIcon } from "@/components/app/icons";
import { clerkAppearance } from "@/lib/clerk-appearance";

export const metadata = { title: "Sign up" };

// Mirrors src/app/sign-in/[[...sign-in]]/page.tsx exactly - see that file's
// comment for why this is a separate route rather than <SignIn withSignUp>.
export default function SignUpPage() {
  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/">
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-16">
        <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="SAT TOP home">
          <MountainIcon className="h-8 w-8 text-yellow" />
          <span className="font-heading text-2xl tracking-wide text-text">SAT TOP</span>
        </Link>

        {/* ?auth=signup fires the Changes.pdf item 13 welcome toast - see
            src/components/app/AuthToast.tsx and the matching comment in
            src/app/sign-in/[[...sign-in]]/page.tsx. */}
        <SignUp signInUrl="/sign-in" fallbackRedirectUrl="/app?auth=signup" />

        <p className="max-w-xs text-center text-xs text-text-3">
          Your practice history is tied to this account, so use the same one each time.
        </p>

        <p className="max-w-xs text-center text-xs text-text-3">
          By continuing, you agree to our{" "}
          <Link href="/terms" className="text-text-2 underline hover:text-text">
            Terms
          </Link>
          ,{" "}
          <Link href="/terms#acceptable-use" className="text-text-2 underline hover:text-text">
            Acceptable Use
          </Link>
          , and{" "}
          <Link href="/privacy" className="text-text-2 underline hover:text-text">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </ClerkProvider>
  );
}

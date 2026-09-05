import { SignUp, ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MountainIcon } from "@/components/app/icons";
import { clerkAppearance } from "@/lib/clerk-appearance";

export const metadata = {
  title: "Sign up",
  // Same as sign-in, for the same reason: nothing to index, and the page is
  // reachable with query strings that would otherwise mint near-duplicate
  // URLs. This was missing while sign-in had it - measured on production
  // 2026-09-05 as `index, follow` - and tests/seo.test.ts now pins both.
  robots: { index: false, follow: true },
};

// Mirrors src/app/sign-in/[[...sign-in]]/page.tsx exactly - see that file's
// comment for why this is a separate route rather than <SignIn withSignUp>.
export default async function SignUpPage() {
  // Same guard, same reason as the sign-in page - see the long comment there
  // for the measured failure. This side matters just as much: the two pages
  // link to each other, so a signed-in student who lands on one can reach the
  // other in a single tap, and creating a second session from either one is
  // what leaves the session token permanently older than __client_uat.
  const { userId } = await auth();
  if (userId) redirect("/app");

  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/" telemetry={{ disabled: true }}>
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

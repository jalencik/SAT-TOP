import { SignIn, ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MountainIcon } from "@/components/app/icons";
import { clerkAppearance } from "@/lib/clerk-appearance";

export const metadata = { title: "Sign in" };

// The provider is mounted here rather than in the root layout so that visitors
// who never reach this page do not download Clerk at all - see the note in
// src/app/app/layout.tsx.
export default async function SignInPage() {
  // A student who is ALREADY signed in must never be shown this form.
  //
  // Measured in a production build (next build && next start) on 2026-09-03:
  // a signed-in student with a perfectly healthy session who opens /sign-in -
  // from a bookmark, the browser back button, or the landing page's own
  // "Sign in" button - was shown the full sign-in form indefinitely. It reads
  // as "I have been logged out", and the natural response is to sign in again.
  //
  // Signing in while a session already exists is what actually breaks things.
  // Clerk mints the new session token, then writes __client_uat one second
  // later, leaving the token permanently older than the marker:
  //
  //   __session.iat = 1788448769   __client_uat = 1788448770
  //   x-clerk-auth-reason: session-token-iat-before-client-uat
  //   x-clerk-auth-status: signed-out
  //
  // From that moment clerkMiddleware reads userId as null and bounces every
  // /app request back here, so the student sits on the sign-in page holding an
  // "active" session. Reproduced 2 times out of 2, and it does NOT recover on
  // its own - the token was still unreplaced 60 seconds after its own expiry.
  //
  // The check is deliberately on the SERVER, from auth(), not from Clerk's
  // client state: this page is a public endpoint, and a redirect decided by
  // the browser would be a redirect the browser can lie about. Signed-out
  // visitors are unaffected and still get the form, so no authentication is
  // weakened - this only ever fires for someone Clerk has already vouched for.
  //
  // Straight to /app rather than honouring ?redirect_url: when auth() says
  // signed in, the middleware cannot have been what sent them here, so that
  // parameter is only ever attacker- or bookmark-supplied. Ignoring it keeps
  // this free of any open-redirect surface.
  const { userId } = await auth();
  if (userId) redirect("/app");

  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/" telemetry={{ disabled: true }}>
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

        {/* Not withSignUp: that prop is Clerk's unified sign-in-or-up flow,
            which has no "Don't have an account? Sign up" switch at all - the
            same form silently detects new vs. existing email instead. The
            owner explicitly asked for the classic switch link, which needs
            separate sign-in/sign-up routes pointing at each other instead. */}
        {/* ?auth=login only fires the Changes.pdf item 13 welcome toast on the
            landing dashboard itself - see src/components/app/AuthToast.tsx.
            fallbackRedirectUrl (not forceRedirectUrl) so a student who was
            bounced here from a deep link, e.g. /sign-in?redirect_url=/app/mistakes,
            still lands back on that page rather than always at /app. */}
        <SignIn signUpUrl="/sign-up" fallbackRedirectUrl="/app?auth=login" />

        {/* Clerk's own footerAction switch link renders correctly on the
            SignUp side (confirmed live: "Already have an account? Sign in"
            shows up there) but never renders here even with signUpUrl set and
            a clean signed-out session - confirmed by inspecting the DOM
            directly, .cl-footer contains only the "Secured by Clerk" badge,
            no .cl-footerAction element at all. That is instance-level Clerk
            Dashboard behaviour we cannot see or change from this repo, so
            this link is our own rather than something depending on it. */}
        <p className="text-sm text-text-2">
          Don&apos;t have an account?{" "}
          <Link href="/sign-up" className="font-medium text-blue hover:text-blue">
            Sign up
          </Link>
        </p>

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

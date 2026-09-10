import { SignIn, ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MountainIcon } from "@/components/app/icons";
import { clerkAppearance } from "@/lib/clerk-appearance";

export const metadata = {
  title: "Sign in",
  // Nothing to index here, and /sign-in is linked from the homepage four
  // times with a ?redirect_url query that generates endless near-duplicate
  // URLs. noindex rather than a robots.txt Disallow, because a crawler has to
  // be allowed to FETCH the page to see the noindex and drop it.
  robots: { index: false, follow: true },
};

// The provider is mounted here rather than in the root layout so that visitors
// who never reach this page do not download Clerk at all - see the note in
// src/app/app/layout.tsx.
export default async function SignInPage() {
  // A student who is ALREADY signed in must never be shown this form.
  //
  // Measured in a production build: a signed-in student with a healthy session
  // who opened /sign-in - from a bookmark, the back button, or the landing
  // page's own "Sign in" button - was shown the full form indefinitely. It
  // reads as "I have been logged out", and the natural response is to sign in
  // again. Signing in while a session already exists leaves Clerk writing
  // __client_uat one second after the new token's iat:
  //
  //   __session.iat = 1788448769   __client_uat = 1788448770
  //   x-clerk-auth-reason: session-token-iat-before-client-uat
  //
  // From then on the middleware reads userId as null and bounces every /app
  // request back here. Reproduced 3/3, and it never recovers on its own.
  //
  // Server-side auth(), not Clerk's client state: the two genuinely disagree
  // during that failure, and a redirect decided in the browser is one the
  // browser can lie about. Signed-out visitors are unaffected.
  const { userId } = await auth();
  if (userId) redirect("/app");

  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/" telemetry={{ disabled: true }}>
      <div className="flex flex-1 flex-col items-center justify-center gap-7 px-6 py-14">
        <div className="flex flex-col items-center gap-3">
          <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="SAT TOP home">
            <MountainIcon className="h-8 w-8 text-yellow" />
            <span className="font-heading text-2xl tracking-wide text-text">SAT TOP</span>
          </Link>
          {/* One line that says where the student has landed and what happens
              next. The screen used to open on a bare form with no orientation
              at all beyond Clerk's own "Welcome back", which is wrong half the
              time now that this page also creates accounts. */}
          <p className="max-w-xs text-center text-sm text-text-2">
            Sign in or create your account — the same box does both.
          </p>
        </div>

        {/* ONE FLOW, NOT TWO.
            withSignUp is Clerk's combined sign-in-or-up: the student enters an
            email, Clerk works out whether that account already exists, and
            either asks for the password or starts creating the account. That
            is exactly the owner's ask - "automatically recognizing that the
            user has no account" - and it removes the dead end where a new
            student typed their email into the sign-in form and was bounced
            back to it with nothing explaining why.
            This reverses an earlier decision to keep two separate screens with
            a "Don't have an account? Sign up" switch. That switch only existed
            to rescue people from landing on the wrong one of two forms; with
            one form there is no wrong one to land on, so the link is gone
            rather than sitting there contradicting the box above it.
            Continue with Google needs none of this: OAuth auto-provisions, so
            a first-time Google student has an account created for them on the
            spot and never sees a "no account" state at all.
            fallbackRedirectUrl, not forceRedirectUrl, so a student bounced
            here from a deep link (/sign-in?redirect_url=/app/mistakes) still
            lands back where they were going. ?auth=login fires the welcome
            toast on the dashboard - see AuthToast.tsx. */}
        <SignIn withSignUp signUpUrl="/sign-up" fallbackRedirectUrl="/app?auth=login" />

        <div className="flex max-w-xs flex-col gap-2 text-center">
          <p className="text-xs text-text-3">
            Your practice history is tied to this account, so use the same one each time.
          </p>
          {/* THESE THREE LINKS WERE 34x16, 89x16 AND 78x16 CSS PIXELS.
              Measured in this dev build at 1280 and at 375: 33.5x16, 88.5x16,
              78.4x16. CLAUDE.md rule 6 puts the floor at 44x44, and this is
              the first screen a new student touches, on a phone.

              They are still inline links inside a sentence - nothing here is
              a button, and the text sits exactly where it sat before. The
              tap target is bigger than the ink:

                py-3.5  14px above and below the 16px line box = 44px tall.
                        Vertical padding on an INLINE box does not affect
                        layout at all, so the sentence does not grow; only
                        the hit area does.
                px-1.5 -mx-1.5
                        6px of hit area each side, cancelled by an equal
                        negative margin, so "Terms" (33.5px of ink) is a
                        45.5px target while the comma after it stays put.
                leading-11
                        44px line box. Without it the two lines of this
                        sentence sit 16px apart and the 44px targets on line
                        one would overlap the one on line two - the lower
                        link would swallow taps meant for the upper. With it
                        the boxes meet edge to edge and never overlap.

              If this sentence is ever re-worded, keep the three utilities
              together: they only work as a set. */}
          <p className="text-xs leading-11 text-text-3">
            By continuing, you agree to our{" "}
            <Link
              href="/terms"
              className="inline -mx-1.5 px-1.5 py-3.5 text-text-2 underline hover:text-text"
            >
              Terms
            </Link>
            ,{" "}
            <Link
              href="/terms#acceptable-use"
              className="inline -mx-1.5 px-1.5 py-3.5 text-text-2 underline hover:text-text"
            >
              Acceptable Use
            </Link>
            , and{" "}
            <Link
              href="/privacy"
              className="inline -mx-1.5 px-1.5 py-3.5 text-text-2 underline hover:text-text"
            >
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </ClerkProvider>
  );
}

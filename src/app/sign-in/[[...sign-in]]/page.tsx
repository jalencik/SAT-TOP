import { SignIn, ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AuthBoxSkeleton, AuthFrame } from "@/components/landing/AuthFrame";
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
      <AuthFrame line="Sign in or create your account. The same box does both.">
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
            toast on the dashboard - see AuthToast.tsx.

            fallback, NOT <ClerkLoading> (Jan 2 2027). The owner saw the grey
            placeholder card stay on screen ABOVE the real form: two boxes.
            <ClerkLoading> follows Clerk's loading status, which is not the
            same moment as this form appearing, so for a while both were
            drawn. Clerk's own fallback is shown exactly until the form has
            mounted and hidden the moment it has, in the same place, so there
            is only ever one box. */}
        <SignIn
          withSignUp
          signUpUrl="/sign-up"
          fallbackRedirectUrl="/app?auth=login"
          fallback={<AuthBoxSkeleton />}
        />
      </AuthFrame>
    </ClerkProvider>
  );
}

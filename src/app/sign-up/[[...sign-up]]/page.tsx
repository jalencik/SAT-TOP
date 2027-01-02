import { SignUp, ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AuthBoxSkeleton, AuthFrame } from "@/components/landing/AuthFrame";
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
      <AuthFrame line="It is free, and every answer you give is saved in your account.">
        {/* ?auth=signup fires the Changes.pdf item 13 welcome toast - see
            src/components/app/AuthToast.tsx and the matching comment in
            src/app/sign-in/[[...sign-in]]/page.tsx. fallback rather than
            <ClerkLoading>, for the two-boxes reason given there. */}
        <SignUp signInUrl="/sign-in" fallbackRedirectUrl="/app?auth=signup" fallback={<AuthBoxSkeleton />} />
      </AuthFrame>
    </ClerkProvider>
  );
}

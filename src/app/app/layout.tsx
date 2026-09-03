import type { ReactNode } from "react";
import type { Viewport } from "next";
import { auth } from "@clerk/nextjs/server";
import { ClerkProvider } from "@clerk/nextjs";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole, ROLE_LABELS } from "@/lib/roles";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { AppShellClient } from "@/components/app/AppShellClient";
import { countUnreadForUser } from "@/lib/support";

// Every route under /app is protected here, once, so future steps never
// have to remember to add their own auth check (CLAUDE.md non-negotiable #3).
//
// <ClerkProvider> sits here rather than in the root layout on purpose. It is a
// client component, so mounting it at the root pulled Clerk's browser SDK into
// the chunk every route loads - 99.4 KB of the landing page's 331.1 KB of
// JavaScript, on a page with no Clerk component on it. Server-side auth()
// and currentUser() read from middleware and do not need the provider, so only
// the two subtrees with client-side Clerk components mount it: this one (for
// <SignOutButton> on settings and profile) and /sign-in (for <SignIn>).
// No pinch-zoom inside the app. An accidental two-finger spread mid-question
// rescales the exam surface and leaves the student fighting the layout instead
// of the question, which is what the owner reported. Desktop zoom is
// untouched: Ctrl +/- and browser text-size settings ignore user-scalable
// entirely, so the accessible way to make everything bigger still works.
//
// Scoped to /app rather than the root layout deliberately. The complaint is
// about the exam surface, and the public marketing pages have no fragile
// layout to protect - taking pinch-zoom away from a visitor who needs it to
// read the landing page would be a real accessibility loss for no gain.
//
// The meta viewport alone is not enough: iOS Safari has ignored
// user-scalable=no since iOS 10. AppShellClient carries a matching
// touch-action so the gesture is refused there too.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  await auth.protect();
  const [profile, unreadMessages] = await Promise.all([syncCurrentProfile(), countUnreadForUser()]);

  return (
    // telemetry off, in CODE rather than by environment variable.
    //
    // Clerk's SDK collects usage telemetry by default and POSTs it to
    // clerk-telemetry.com from the STUDENT'S browser. CLAUDE.md forbids
    // analytics and tracking outright, and this is a third party being told
    // about our students' sessions.
    //
    // .env.local already set CLERK_TELEMETRY_DISABLED=1 and it was doing
    // nothing: @clerk/nextjs reads NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED for
    // this (see mergeNextClerkPropsWithEnv and server/constants) - the
    // non-public name is not the one the browser bundle is compiled against.
    // Passing the prop directly sidesteps the whole question: it does not
    // depend on anyone remembering a variable in Netlify, and it cannot be
    // switched back on by a deploy that forgets one.
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/" telemetry={{ disabled: true }}>
      <AppShellClient
        isStaff={isStaffRole(profile.role)}
        profileName={profile.name ?? profile.email}
        roleLabel={ROLE_LABELS[profile.role]}
        unreadMessages={unreadMessages}
      >
        {children}
      </AppShellClient>
    </ClerkProvider>
  );
}

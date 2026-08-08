import type { ReactNode } from "react";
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
export default async function AppLayout({ children }: { children: ReactNode }) {
  await auth.protect();
  const [profile, unreadMessages] = await Promise.all([syncCurrentProfile(), countUnreadForUser()]);

  return (
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/">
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

import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole, ROLE_LABELS } from "@/lib/roles";
import { AppShellClient } from "@/components/app/AppShellClient";

// /courses is deliberately public - courses.ts's getCourses() has no auth
// check, so a visitor can browse the catalog before ever signing up,
// matching the "Enroll through Telegram - no card, no checkout" copy on the
// page itself. But a SIGNED-IN student landing here got no sidebar and no
// way back except the browser's own back button - Changes.pdf, describing
// this exact screen: "left sidebar has been gone, and there is no even go
// back button as you can see here."
//
// Vocabulary had the same underlying bug and was fixed by moving the whole
// route under /app, which works there because vocabulary was already
// auth-only in its data layer. That fix does not apply here: /courses must
// keep working for a signed-out visitor. So the shell is conditional
// instead - present when signed in, exactly what always rendered here when
// not. None of AppShellClient's own component tree touches a Clerk
// component directly (checked: Sidebar, MobileBottomBar, BugReportModal,
// ContactSupportPanel, SocialModal - no "@clerk" import in any of them), so
// this does not need its own <ClerkProvider>; /app/settings mounts one
// fresh if the student follows the sidebar's Settings link there.
export default async function CoursesLayout({ children }: { children: ReactNode }) {
  // WHERE THE ONE <main> COMES FROM. Both course pages render a <div>, not a
  // <main>, because signed in they sit inside AppShellClient's <main> below
  // and a nested <main> is invalid HTML - two "main" landmarks for a screen
  // reader to pick between, on a page that has one. Signed out there is no
  // shell, so this branch supplies the landmark the pages no longer carry.
  // Exactly one <main> either way.
  const { userId } = await auth();
  if (!userId) return <main className="flex flex-1 flex-col">{children}</main>;

  const profile = await syncCurrentProfile();
  return (
    <AppShellClient
      isStaff={isStaffRole(profile.role)}
      profileName={profile.name ?? profile.email}
      roleLabel={ROLE_LABELS[profile.role]}
    >
      {children}
    </AppShellClient>
  );
}

import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { syncCurrentProfile } from "@/lib/profile";
import { AppShellClient } from "@/components/app/AppShellClient";

// Every route under /app is protected here, once, so future steps never
// have to remember to add their own auth check (CLAUDE.md non-negotiable #3).
export default async function AppLayout({ children }: { children: ReactNode }) {
  await auth.protect();
  const profile = await syncCurrentProfile();

  return (
    <AppShellClient isAdmin={profile.role === "admin"} profileName={profile.name ?? profile.email}>
      {children}
    </AppShellClient>
  );
}

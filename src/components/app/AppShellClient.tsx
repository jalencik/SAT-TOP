"use client";

import { useState, type ReactNode } from "react";
import { Sidebar } from "@/components/app/Sidebar";
import { MobileBottomBar } from "@/components/app/MobileBottomBar";
import { BugReportModal } from "@/components/app/BugReportModal";
import { ContactSupportPanel } from "@/components/app/ContactSupportPanel";

export function AppShellClient({
  isAdmin,
  profileName,
  children,
}: {
  isAdmin: boolean;
  profileName: string;
  children: ReactNode;
}) {
  const [bugOpen, setBugOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  return (
    // The shell owns the viewport height and only the main column scrolls, so
    // the sidebar can never drift down the page behind a long math question.
    <div className="flex h-screen overflow-hidden">
      <Sidebar
        isAdmin={isAdmin}
        profileName={profileName}
        onBugReport={() => setBugOpen(true)}
        onContactSupport={() => setContactOpen(true)}
      />
      <div className="flex min-h-0 flex-1 flex-col pb-14 md:pb-0">
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
      </div>
      <MobileBottomBar
        isAdmin={isAdmin}
        onBugReport={() => setBugOpen(true)}
        onContactSupport={() => setContactOpen(true)}
      />
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
      <ContactSupportPanel open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}

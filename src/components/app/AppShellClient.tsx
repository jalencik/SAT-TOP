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
    <div className="flex min-h-screen">
      <Sidebar
        isAdmin={isAdmin}
        profileName={profileName}
        onBugReport={() => setBugOpen(true)}
        onContactSupport={() => setContactOpen(true)}
      />
      <div className="flex flex-1 flex-col pb-14 md:pb-0">
        <main className="flex flex-1 flex-col">{children}</main>
      </div>
      <MobileBottomBar />
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
      <ContactSupportPanel open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}

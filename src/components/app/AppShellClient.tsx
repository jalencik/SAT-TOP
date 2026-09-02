"use client";

import { useState, type ReactNode } from "react";
import { Sidebar } from "@/components/app/Sidebar";
import { MobileBottomBar } from "@/components/app/MobileBottomBar";
import { BugReportModal } from "@/components/app/BugReportModal";
import { ContactSupportPanel } from "@/components/app/ContactSupportPanel";

export function AppShellClient({
  isStaff,
  profileName,
  roleLabel,
  unreadMessages = 0,
  children,
}: {
  isStaff: boolean;
  profileName: string;
  roleLabel: string;
  unreadMessages?: number;
  children: ReactNode;
}) {
  const [bugOpen, setBugOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  return (
    // The shell owns the viewport height and only the main column scrolls, so
    // the sidebar can never drift down the page behind a long math question.
    //
    // h-dvh, not h-screen: h-screen is 100vh, which on Android Chrome is the
    // height the page WOULD have with the URL bar hidden. The URL bar is drawn
    // on top of that, so the last ~56px of the shell sits underneath it - and
    // because this same element is overflow-hidden there is nothing to scroll
    // to reach it. That put the pinned mobile bottom bar out of reach. 100dvh
    // tracks the viewport that is actually visible right now.
    //
    // [touch-action:pan-x_pan-y] is the second half of the no-pinch-zoom rule
    // declared in src/app/app/layout.tsx. That meta viewport covers Android and
    // desktop, but iOS Safari has ignored user-scalable=no since iOS 10 and
    // only honours touch-action - so without this line the gesture the owner
    // asked us to refuse still rescales the exam on an iPhone. Panning is
    // explicitly still allowed, so every scroll in the app is unaffected;
    // pinch is the only gesture withdrawn.
    <div className="flex h-dvh overflow-hidden [touch-action:pan-x_pan-y]">
      <Sidebar
        isStaff={isStaff}
        profileName={profileName}
        roleLabel={roleLabel}
        unreadMessages={unreadMessages}
        onBugReport={() => setBugOpen(true)}
        onContactSupport={() => setContactOpen(true)}
      />
      {/* min-w-0: without it this flex item refuses to shrink below its
          widest descendant's intrinsic width (Flexbox's default min-width:
          auto). Past Papers' 58-wide question-jump strip and long native
          MathML equations are wide enough to trip this - the excess was
          silently clipped by this shell's own overflow-hidden rather than
          scrolling, cutting question text off on any narrow viewport. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col pb-14 md:pb-0">
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
      </div>
      <MobileBottomBar
        isStaff={isStaff}
        onBugReport={() => setBugOpen(true)}
        onContactSupport={() => setContactOpen(true)}
      />
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
      <ContactSupportPanel open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}

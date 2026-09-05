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
    // Pinch-zoom is deliberately NOT refused on this element.
    //
    // It used to be: [touch-action:pan-x_pan-y] lived here, as the second
    // half of the no-pinch rule in src/app/app/layout.tsx, because iOS Safari
    // has ignored user-scalable=no since iOS 10 and only honours touch-action.
    // The intent was right and the placement was wrong - this div wraps the
    // WHOLE signed-in app, so it also withdrew zoom from Performance,
    // Settings, Messages, Community, Vocabulary and every other screen. A
    // student with low vision could not zoom in on anything in the product,
    // which is WCAG 1.4.4 and a real loss for an audience of 13-18 year olds
    // on 375px phones.
    //
    // The refusal now lives on .exam-surface in globals.css - the question
    // itself, which is the only place the owner asked for it.
    <div className="flex h-dvh overflow-hidden">
      {/* Skip link. A keyboard or screen-reader student otherwise tabs through
          the whole sidebar - eleven destinations, the profile block and two
          support buttons - before reaching the question they came for, on
          every single page load. Invisible until focused, then a real
          44px-tall target in the top-left, which is where every browser's
          "skip to content" convention puts it. */}
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:flex focus-visible:min-h-11 focus-visible:items-center focus-visible:rounded-[2px] focus-visible:bg-blue-button focus-visible:px-4 focus-visible:text-sm focus-visible:font-medium focus-visible:text-on-accent"
      >
        Skip to content
      </a>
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
        {/* tabIndex -1 so the skip link above can actually move focus here.
            Without it the browser scrolls to the landmark but leaves focus
            where it was, and the next Tab carries on through the sidebar -
            which is the failure mode that makes most skip links useless. */}
        <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {children}
        </main>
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

"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDialog } from "@/components/app/useDialog";
import {
  HomeIcon,
  BookIcon,
  TimerIcon,
  SavedIcon,
  MistakesIcon,
  PerformanceIcon,
  VocabIcon,
  CoursesIcon,
  MessageIcon,
  CommunityIcon,
  SettingsIcon,
  ProfileIcon,
  BugIcon,
  ShieldIcon,
  ListIcon,
} from "@/components/app/icons";
import { ThemeToggle } from "@/components/app/ThemeToggle";

// Five tabs at 375px is 75px each - comfortably past the 44px minimum
// (CLAUDE.md non-negotiable #6), and mocks are too central to bury in a menu.
const ITEMS = [
  { label: "Practice", href: "/app/question-bank", icon: BookIcon },
  { label: "Mocks", href: "/app/mocks", icon: TimerIcon },
  { label: "Home", href: "/app", icon: HomeIcon },
  { label: "Saved", href: "/app/saved", icon: SavedIcon },
];

// Everything the desktop sidebar has that the four tabs above don't. Without
// this sheet, Vocabulary, Mistakes, Messages, Courses, Settings, bug reports
// and support had no entry point at all below the `md` breakpoint - finished
// features a phone-only student could never open, on a product whose audience
// is "mostly on phones".
const MORE_LINKS = [
  { label: "Mistakes", href: "/app/mistakes", icon: MistakesIcon },
  { label: "Performance", href: "/app/performance", icon: PerformanceIcon },
  { label: "Vocabulary", href: "/app/vocabulary", icon: VocabIcon },
  { label: "Available courses", href: "/courses", icon: CoursesIcon },
  { label: "Messages", href: "/app/messages", icon: MessageIcon },
  { label: "Community", href: "/app/community", icon: CommunityIcon },
  { label: "Profile", href: "/app/profile", icon: ProfileIcon },
  { label: "Settings", href: "/app/settings", icon: SettingsIcon },
];

export function MobileBottomBar({
  isStaff = false,
  onBugReport,
  onContactSupport,
}: {
  isStaff?: boolean;
  onBugReport?: () => void;
  onContactSupport?: () => void;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  // This sheet declared role="dialog" aria-modal="true" by hand and did none
  // of the work those attributes promise: no focus move-in, no trap, no
  // Escape, no focus restore, no scroll lock.
  //
  // aria-modal="true" tells assistive tech to hide everything OUTSIDE this
  // node. Focus was still on the More button, which is outside it - so a
  // screen-reader user who opened this sheet had their cursor parked in a
  // region that had just been hidden from them, could read nothing, and Tab
  // walked straight into the page behind.
  //
  // That matters more here than anywhere else in the app: on a phone this
  // sheet is the ONLY route to Vocabulary, Mistakes, Messages, Community,
  // Courses and Settings.
  //
  // useDialog already does all of it and is used correctly by seven other
  // overlays. This is the one that hand-rolled it.
  const { ref: sheetRef, dialogProps } = useDialog({
    open: moreOpen,
    onClose: () => setMoreOpen(false),
    labelledBy: "more-sheet-title",
  });

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-divider bg-surface md:hidden">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              // Same reason as Sidebar's: colour alone is not a state a
              // screen reader can hear, and this bar is the ONLY navigation
              // a phone gets.
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                active ? "text-blue" : "text-text-3"
              }`}
            >
              <Icon />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-text-3"
        >
          <ListIcon />
          More
        </button>
      </nav>

      {moreOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end bg-black/60 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            ref={sheetRef}
            onClick={(e) => e.stopPropagation()}
            {...dialogProps}
            className="animate-rise max-h-[80vh] w-full overflow-y-auto overscroll-contain rounded-t-[2px] border-t border-divider bg-surface pb-6 outline-none"
          >
            <div className="flex items-center justify-between border-b border-divider px-5 py-4">
              <p id="more-sheet-title" className="font-heading text-lg text-text">More</p>
              <button
                onClick={() => setMoreOpen(false)}
                aria-label="Close"
                className="min-h-11 min-w-11 text-text-2 transition-colors hover:text-text"
              >
                ✕
              </button>
            </div>

            <ul className="flex flex-col p-2">
              {MORE_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className="flex min-h-12 items-center gap-3 rounded-[2px] px-3 text-sm text-text-2 hover:bg-canvas hover:text-text"
                    >
                      <Icon className="text-text-3" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}

              {isStaff && (
                <li>
                  <Link
                    href="/app/admin"
                    onClick={() => setMoreOpen(false)}
                    className="flex min-h-12 items-center gap-3 rounded-[2px] px-3 text-sm text-text-2 hover:bg-canvas hover:text-text"
                  >
                    <ShieldIcon className="text-text-3" />
                    Admin
                  </Link>
                </li>
              )}

              {onContactSupport && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onContactSupport();
                    }}
                    className="flex min-h-12 w-full items-center gap-3 rounded-[2px] px-3 text-left text-sm text-text-2 hover:bg-canvas hover:text-text"
                  >
                    <MessageIcon className="text-text-3" />
                    Contact support
                  </button>
                </li>
              )}
              {onBugReport && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onBugReport();
                    }}
                    className="flex min-h-12 w-full items-center gap-3 rounded-[2px] px-3 text-left text-sm text-text-2 hover:bg-canvas hover:text-text"
                  >
                    <BugIcon className="text-text-3" />
                    Report a problem
                  </button>
                </li>
              )}

              <li className="mt-1 border-t border-divider px-3 pt-3">
                {/* The light theme exists because official exam figures are
                    black line art. Its only toggles were Settings and the
                    practice overflow menu, so a phone student could only find
                    it mid-question. */}
                <ThemeToggle withLabel className="text-text-2 hover:text-text" />
              </li>
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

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
  PastPapersIcon,
  BugIcon,
  ShieldIcon,
  ListIcon,
} from "@/components/app/icons";
import { ThemeToggle } from "@/components/app/ThemeToggle";

// Five tabs at 375px is 75px each - comfortably past the 44px minimum
// (CLAUDE.md non-negotiable #6), and mocks are too central to bury in a menu.
//
// LABELS MATCH THE SIDEBAR, EXACTLY. This tab used to read "Practice" while
// the desktop sidebar called the same route "Question Bank" and the page it
// opens titles itself "Question Bank" - so the phone was the only surface
// using a name the destination never uses, and "Practice" is additionally the
// sidebar's GROUP heading (the category that contains Question Bank, Mocks,
// Past Papers and Vocabulary). A student who uses the app on both reads that
// as two different features. tests/copy.test.ts compares the two files and fails
// on any new divergence.
//
// "Question Bank" wraps to two lines in a 75px tab where every other label
// fits on one; the label box below reserves both lines for every tab so the
// icons stay on one baseline across the bar.
//
// COMMUNITY TOOK THE FOURTH SLOT FROM SAVED on 2026-09-08, the owner's call.
// Saved is a list one student keeps for themselves and can wait two taps;
// Community is the room where they talk to each other and to a mentor, and a
// room nobody can find is a room nobody posts in. Saved did not leave the
// app - it is the first row of the More sheet below, and the sidebar still
// lists it.
//
// The label fits, measured rather than eyeballed. Advance widths summed at
// 11px from the Onest subset this site actually ships
// (.next/static/media/8800dfc60902df36-s.p.*.woff2): "Community" is 58.2px.
// A tab's usable width is 71px at 375px and 60px at 320px - the narrowest
// phone this product supports - so it stays on ONE line at both, and the
// two-line box further down is still reserved only because "Question Bank"
// needs 74.6px. The number is written down because "Community" is a single
// unbreakable word: if a future label change ever pushed it past 60px it
// would spill sideways into the tabs beside it rather than wrap.
const ITEMS = [
  { label: "Question Bank", href: "/app/question-bank", icon: BookIcon },
  { label: "Mocks", href: "/app/mocks", icon: TimerIcon },
  { label: "Home", href: "/app", icon: HomeIcon },
  { label: "Community", href: "/app/community", icon: CommunityIcon },
];

// Everything the desktop sidebar has that the four tabs above don't. Without
// this sheet, Vocabulary, Mistakes, Messages, Courses, Settings, bug reports
// and support had no entry point at all below the `md` breakpoint - finished
// features a phone-only student could never open, on a product whose audience
// is "mostly on phones".
//
// Past Papers was still one of those: it sits in the sidebar's first group on
// desktop and appeared nowhere on a phone, so the audience this product was
// built for could not reach it at all. Same reason the rest of this list
// exists.
const MORE_LINKS = [
  // Saved leads the list because it used to be a tab: a student who has been
  // using the app looks for it first, and this is the row their thumb lands
  // on when they open the sheet. It also puts it next to Mistakes, which is
  // the pair the sidebar already groups together.
  { label: "Saved", href: "/app/saved", icon: SavedIcon },
  { label: "Mistakes", href: "/app/mistakes", icon: MistakesIcon },
  { label: "Performance", href: "/app/performance", icon: PerformanceIcon },
  { label: "Past Papers", href: "/app/past-papers", icon: PastPapersIcon },
  { label: "Vocabulary", href: "/app/vocabulary", icon: VocabIcon },
  // Capitalised to match the sidebar. The route is /courses either way; two
  // spellings of one name is one more thing for a student to wonder about.
  { label: "Available Courses", href: "/courses", icon: CoursesIcon },
  { label: "Messages", href: "/app/messages", icon: MessageIcon },
  // Community is NOT listed here any more - it is the fourth tab. Two rows
  // pointing at /app/community would read as two different places, which is
  // the exact failure tests/copy.test.ts was written for.
  { label: "Profile", href: "/app/profile", icon: ProfileIcon },
  { label: "Settings", href: "/app/settings", icon: SettingsIcon },
];

export function MobileBottomBar({
  isStaff = false,
  onBugReport,
  onContactSupport,
  // THE UNREAD COUNT HAD NOWHERE TO APPEAR ON A PHONE.
  //
  // The badge existed only in Sidebar.tsx, whose root is `hidden ... md:flex`
  // - so below 768px it does not render at all. CLAUDE.md says most of these
  // students are on phones at 375px. On theirs, the four tabs are Question
  // Bank / Mocks / Home / Community and Messages is two taps deep inside
  // this sheet with no count on it anywhere.
  //
  // So a mentor answered a student's question and the student had no way to
  // find out, other than remembering to go and look - which, together with
  // support messages notifying nobody on the other side (src/lib/support.ts),
  // meant a conversation could stall indefinitely with neither person aware
  // there was anything to read.
  unreadMessages = 0,
  // Community messages waiting on a moderator. Admin is inside the More sheet
  // on a phone, exactly like Messages, so without this a mentor on a phone -
  // which is what most people here use - has nothing telling them a student
  // reported something. Always 0 for a student.
  openCommunityReports = 0,
}: {
  isStaff?: boolean;
  onBugReport?: () => void;
  onContactSupport?: () => void;
  unreadMessages?: number;
  openCommunityReports?: number;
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
  // sheet is the ONLY route to Saved, Vocabulary, Mistakes, Messages,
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
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] ${
                active ? "text-blue" : "text-text-3"
              }`}
            >
              <Icon />
              {/* A fixed two-line box, not a bare text node. At 375px each tab
                  is 75px wide and "Question Bank" is the one label that needs
                  two lines; letting it grow while the others stay one line
                  would push its icon ~7px higher than the four beside it, on
                  the only navigation a phone gets. h-[26px] is two lines at
                  leading-[13px], and items-start keeps single-line labels
                  hard under their icon rather than floating in the middle of
                  the reserved space. 20px icon + 2px gap + 26px = 48px, still
                  inside the 56px bar. */}
              <span className="flex h-[26px] w-full items-start justify-center text-center leading-[13px]">
                {item.label}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          className="relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] text-text-3"
        >
          <ListIcon />
          {/* Messages lives inside this sheet, so an unread reply has to be
              visible on the sheet's own tab or it is invisible on a phone.
              A dot rather than a number: this tab stands for six destinations,
              so the honest claim is "there is something in here", and the
              exact count is on the Messages row once the sheet is open.
              aria-hidden with the count in the button's accessible name
              instead - a bare dot says nothing out loud. */}
          {(unreadMessages > 0 || openCommunityReports > 0) && (
            <span
              aria-hidden
              className="absolute top-2 right-[calc(50%-14px)] h-2 w-2 rounded-full bg-blue"
            />
          )}
          {/* Same reserved label box as the four tabs, so this one's icon sits
              on the same baseline as theirs. */}
          <span className="flex h-[26px] w-full items-start justify-center text-center leading-[13px]">
            More
          </span>
          {unreadMessages > 0 && (
            <span className="sr-only">
              {unreadMessages} unread {unreadMessages === 1 ? "message" : "messages"}
            </span>
          )}
          {/* Its own sentence rather than folded into the one above: the dot
              now stands for two different things, and "3 unread messages"
              said about a moderation queue would be untrue. */}
          {openCommunityReports > 0 && (
            <span className="sr-only">
              {openCommunityReports} reported {openCommunityReports === 1 ? "message" : "messages"} waiting
            </span>
          )}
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
                      {item.href === "/app/messages" && unreadMessages > 0 && (
                        <span className="ml-auto min-w-5 rounded-full bg-blue px-1.5 text-center text-[11px] font-medium text-on-accent">
                          {unreadMessages > 99 ? "99+" : unreadMessages}
                        </span>
                      )}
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
                    {openCommunityReports > 0 && (
                      <span className="ml-auto min-w-5 rounded-full bg-blue px-1.5 text-center text-[11px] font-medium text-on-accent">
                        {openCommunityReports > 99 ? "99+" : openCommunityReports}
                        <span className="sr-only"> reported messages waiting</span>
                      </span>
                    )}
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

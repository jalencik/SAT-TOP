"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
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
  MaterialsIcon,
  BugIcon,
  ShieldIcon,
  ListIcon,
  FlagIcon,
  TargetIcon,
} from "@/components/app/icons";
import { ThemeToggle } from "@/components/app/ThemeToggle";
import { LanguageToggle } from "@/components/app/LanguageSwitch";
import { useT } from "@/lib/i18n/client";
import { CloseIcon } from "@/components/practice/exam-icons";

// Next's app-router Link takes unstable_dynamicOnHover, but `next/link`'s
// type file is the pages-router one, which does not list it. Spread as a
// plain object so the prop reaches the Link without a type error.
const START_ON_INTENT = { unstable_dynamicOnHover: true } as object;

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
  { label: "30-day climb", href: "/app/climb", icon: FlagIcon },
  { label: "My plan", href: "/app/plan", icon: TargetIcon },
  { label: "Saved", href: "/app/saved", icon: SavedIcon },
  { label: "Mistakes", href: "/app/mistakes", icon: MistakesIcon },
  { label: "Performance", href: "/app/performance", icon: PerformanceIcon },
  { label: "Past Papers", href: "/app/past-papers", icon: PastPapersIcon },
  { label: "Materials", href: "/app/materials", icon: MaterialsIcon },
  // The word bank itself, not /app/vocabulary: that page only redirect()s
  // here, which made every tap on this row two server round trips. Same
  // change, same reason, as the sidebar's row.
  { label: "Vocabulary", href: "/app/vocabulary/bank", icon: VocabIcon },
  { label: "Courses", href: "/courses", icon: CoursesIcon },
  { label: "Messages", href: "/app/messages", icon: MessageIcon },
  // Community is NOT listed here any more - it is the fourth tab. Two rows
  // pointing at /app/community would read as two different places, which is
  // the exact failure tests/copy.test.ts was written for.
  { label: "Profile", href: "/app/profile", icon: ProfileIcon },
  { label: "Settings", href: "/app/settings", icon: SettingsIcon },
];

// Whether a tab stands for the section the student is in. It used to be exact
// equality, so a student who tapped Question Bank and then Math watched the
// tab go grey at once, and a whole practice session or mock review showed a
// bar where they were nowhere. Each tab now stays lit on every page beneath
// it, matched by whole path segments ("/app/mocks/..." but never a sibling
// like "/app/mocks-archive"). Home is the exception: every page in the app
// sits under /app, so Home lights on Home alone.
//
// Kept free of type annotations in its body and of anything at module scope:
// tests/mobile-bottom-bar.test.ts lifts it out and runs it against every page
// route that exists, so a new child route is covered the day it is added.
function isTabCurrent(href: string, pathname: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(href + "/");
}

// Whether a More-sheet row stands for the page on screen: the section rule,
// so Messages stays marked inside a conversation (/app/messages/<id>) the way
// the tabs above stay marked inside theirs. Vocabulary is a section of four
// tabs whose row links the word bank, so its section is /app/vocabulary.
// Character-for-character the same body as Sidebar.tsx's isCurrent(), so the
// phone and the desktop never disagree about where the student is -
// tests/mobile-bottom-bar.test.ts compares the two and runs this one.
function isCurrent(href: string, pathname: string): boolean {
  if (href === "/app") return pathname === "/app";
  const section = href.startsWith("/app/vocabulary/") ? "/app/vocabulary" : href;
  return pathname === section || pathname.startsWith(section + "/");
}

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
  const t = useT();
  // THE SHEET STAYS UP UNTIL THE PAGE IT OPENED ONTO HAS CHANGED.
  //
  // It used to close the instant a row was tapped. On a phone that meant the
  // row, and with it any sign of the tap, vanished at once, and the student
  // was left looking at the page they had just asked to leave for however
  // long the next one took to start arriving - the "not smooth enough when
  // you're tapping the buttons" the owner described, in its purest form.
  //
  // So the sheet remembers the path it was opened on, and is open only while
  // that is still the path. A tapped row stays on screen showing its pending
  // bar (PendingBar, below) and the sheet goes the moment the navigation
  // commits - which, for a destination with a loading.tsx, is almost at once.
  // Derived rather than closed from an effect, the same tagged-state idiom
  // CommunityChat uses for its pulled messages: nothing has to watch the
  // pathname.
  //
  // Everything that closed it before still closes it: the backdrop, the X,
  // Escape (useDialog's onClose), the two action rows, and a row for the
  // page already on screen, which would otherwise never change the path.
  const [moreOpenOn, setMoreOpenOn] = useState<string | null>(null);
  const moreOpen = moreOpenOn !== null && moreOpenOn === pathname;
  const setMoreOpen = (open: boolean) => setMoreOpenOn(open ? pathname : null);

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
      <nav
        data-bar="tabs"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-bar bg-bar md:hidden"
      >
        {ITEMS.map((item) => {
          // Two different questions. `active`: is the student somewhere in
          // this tab's section (colour, and what a screen reader hears).
          // `here`: is this tab's own page the one on screen (the pending
          // bar, below).
          const active = isTabCurrent(item.href, pathname);
          const here = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              // Starts the page on the server as the finger touches down,
              // before it lifts - the same head start the sidebar gets on
              // hover (see Sidebar.tsx, SidebarLink).
              {...START_ON_INTENT}
              // Same reason as Sidebar's: colour alone is not a state a
              // screen reader can hear, and this bar is the ONLY navigation
              // a phone gets. "page" only on the tab's own route; inside its
              // section it is "true" - the tab stands for where the student
              // is, but it is not literally the page on screen.
              aria-current={here ? "page" : active ? "true" : undefined}
              // relative: PendingBar is positioned against the tab.
              className={`relative flex min-h-14 min-w-11 flex-1 basis-auto flex-col items-center justify-center gap-0.5 px-0.5 text-xs ${
                active ? "font-semibold text-text" : "text-text-3"
              }`}
            >
              {/* Along the tab's top edge, directly under the bar's own
                  border-t, so the tapped tab reads as lighting up.
                  Keyed on `here`, NOT `active`: PendingBar draws nothing for
                  the current destination, and tapping Question Bank from a
                  filter page or a practice session is a real navigation -
                  half a second or more on mobile data - that must still
                  show the tap landed. */}
              <PendingBar isActive={here} className="inset-x-3 top-0 h-[2px]" />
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
                {t(item.label)}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          className="relative flex min-h-14 min-w-11 flex-1 basis-auto flex-col items-center justify-center gap-0.5 px-0.5 text-xs text-text-3"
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
            {t("More")}
          </span>
          {unreadMessages > 0 && (
            <span className="sr-only">
              {unreadMessages === 1 ? t("{n} unread message", { n: 1 }) : t("{n} unread messages", { n: unreadMessages })}
            </span>
          )}
          {/* Its own sentence rather than folded into the one above: the dot
              now stands for two different things, and "3 unread messages"
              said about a moderation queue would be untrue. */}
          {openCommunityReports > 0 && (
            <span className="sr-only">
              {openCommunityReports === 1
                ? t("{n} reported message waiting", { n: 1 })
                : t("{n} reported messages waiting", { n: openCommunityReports })}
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
            data-bar="menu"
            onClick={(e) => e.stopPropagation()}
            {...dialogProps}
            className="animate-rise max-h-[80vh] w-full overflow-y-auto overscroll-contain rounded-t-[20px] bg-bar pb-6 outline-none"
          >
            <div className="flex items-center justify-between border-b border-divider px-5 py-4">
              <p id="more-sheet-title" className="font-heading text-lg font-semibold text-text">{t("More")}</p>
              <button
                onClick={() => setMoreOpen(false)}
                aria-label={t("Close")}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
              >
                <CloseIcon aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>

            <ul className="flex flex-col p-2">
              {MORE_LINKS.map((item) => {
                const Icon = item.icon;
                const current = isCurrent(item.href, pathname);
                return (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      {...START_ON_INTENT}
                      // Only the row for the page already on screen closes the
                      // sheet itself - the path will not change for it. Every
                      // other row leaves the sheet up, showing its pending
                      // bar, until the new page commits (see moreOpenOn).
                      onClick={current ? () => setMoreOpen(false) : undefined}
                      aria-current={current ? "page" : undefined}
                      className={`relative flex min-h-12 items-center gap-3 rounded-control px-3 text-sm ${
                        current ? "bg-lift font-semibold text-text" : "text-text-2 hover:bg-canvas hover:text-text"
                      }`}
                    >
                      <PendingBar isActive={current} className="inset-y-2 left-0 w-[2px]" />
                      <Icon className="text-text-3" />
                      {t(item.label)}
                      {item.href === "/app/messages" && unreadMessages > 0 && (
                        <span className="ml-auto min-w-5 rounded-full bg-blue px-1.5 text-center text-xs font-medium text-on-blue">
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
                    onClick={pathname === "/app/admin" ? () => setMoreOpen(false) : undefined}
                    className="relative flex min-h-12 items-center gap-3 rounded-control px-3 text-sm text-text-2 hover:bg-canvas hover:text-text"
                  >
                    <PendingBar isActive={pathname === "/app/admin"} className="inset-y-2 left-0 w-[2px]" />
                    <ShieldIcon className="text-text-3" />
                    {t("Admin")}
                    {openCommunityReports > 0 && (
                      <span className="ml-auto min-w-5 rounded-full bg-blue px-1.5 text-center text-xs font-medium text-on-blue">
                        {openCommunityReports > 99 ? "99+" : openCommunityReports}
                        <span className="sr-only"> {t("reported messages waiting")}</span>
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
                    className="flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-left text-sm text-text-2 hover:bg-canvas hover:text-text"
                  >
                    <MessageIcon className="text-text-3" />
                    {t("Contact support")}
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
                    className="flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-left text-sm text-text-2 hover:bg-canvas hover:text-text"
                  >
                    <BugIcon className="text-text-3" />
                    {t("Report a problem")}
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
              <li className="px-3">
                <LanguageToggle className="text-text-2 hover:text-text" onDone={() => setMoreOpen(false)} />
              </li>
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

// THE TAPPED TAB OR ROW SAYS SO WHILE ITS PAGE LOADS.
//
// Between a tap and the next page arriving - half a second or more on a
// dynamic route over mobile data - a tab here used to look exactly as it did
// before the tap, and a student who sees nothing happen taps again.
// globals.css dims a control while a finger is on it; this covers the rest of
// the wait, after the finger has lifted.
//
// It has to be a component rendered INSIDE the <Link>: useLinkStatus reads the
// pending state a Link provides to its own children, so called in
// MobileBottomBar itself it would read the idle default and never be true.
// Same pattern as the vocabulary tab strip's TabLabel.
//
// A 2px bar in full-strength blue, absolutely positioned against the control
// (the caller says which edge), so it takes no space and moves nothing, and
// static rather than animated so reduced motion has nothing to switch off.
// The destination already on screen has nothing to say while it reloads, so it
// never shows there. aria-hidden: the link announced itself when it was
// pressed.
function PendingBar({ isActive, className }: { isActive: boolean; className: string }) {
  const { pending } = useLinkStatus();
  if (!pending || isActive) return null;
  return <span aria-hidden="true" className={`pointer-events-none absolute bg-blue ${className}`} />;
}

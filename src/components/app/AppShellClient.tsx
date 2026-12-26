"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Sidebar } from "@/components/app/Sidebar";
import { MobileBottomBar } from "@/components/app/MobileBottomBar";
import { BugReportModal } from "@/components/app/BugReportModal";
import { ContactSupportPanel } from "@/components/app/ContactSupportPanel";
import { useScrollMemory } from "@/components/app/useScrollMemory";
import { LocaleProvider, useLocale, useT } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/locale";

// ---------------------------------------------------------------------------
// Taking the app chrome out of the tab order for the length of a mock exam
// ---------------------------------------------------------------------------
// The mock exam surface is `fixed inset-0 z-50`: it paints over the whole
// viewport, and it is deliberately the only thing a student can see for
// 2h14m. It covered the sidebar, the mobile tab bar and the skip link - it
// never CONFINED them. All three stayed in the tab order behind it, so a
// keyboard student in a timed, three-strike exam could Tab straight out of
// the paper into eleven navigation destinations they cannot see, land on one,
// press Enter, and be routed off the exam. Painting over something is not the
// same as removing it, and only the keyboard path ever noticed.
//
// `inert` is the fix, and it is one attribute: an inert subtree is untabbable,
// unclickable and gone from the accessibility tree, all at once. React 19
// passes it through as a real boolean attribute (FlashcardSession.tsx already
// uses it for the hidden face of a card). It goes on the three pieces of
// CHROME rather than on the shell, because the exam itself renders inside
// this component's <main> and marking that inert would disable the exam.
//
// A tiny module store rather than context, for two reasons. The exam screen is
// nowhere near this component in the tree and threading a provider through
// every route between them buys nothing. And a count, not a boolean, so two
// overlapping holders (a remount during a resync, say) cannot have the first
// one to unmount hand the sidebar back while the exam is still on screen -
// the same counter discipline useDialog.ts uses for the body scroll lock, and
// for the same reason.
let chromeLockCount = 0;
const chromeLockListeners = new Set<() => void>();

function emitChromeLock() {
  for (const listener of chromeLockListeners) listener();
}

/**
 * Marks the signed-in app's navigation chrome inert for as long as the caller
 * holds the lock. Call from an effect and return the releaser:
 *
 *     useEffect(() => lockAppChrome(), []);
 */
export function lockAppChrome(): () => void {
  chromeLockCount += 1;
  emitChromeLock();
  let released = false;
  return () => {
    // Guarded: React can call an effect cleanup once, but a caller that stores
    // the releaser and invokes it by hand should not be able to decrement
    // twice and unlock the chrome under a second holder.
    if (released) return;
    released = true;
    chromeLockCount = Math.max(0, chromeLockCount - 1);
    emitChromeLock();
  };
}

function subscribeToChromeLock(onChange: () => void) {
  chromeLockListeners.add(onChange);
  return () => {
    chromeLockListeners.delete(onChange);
  };
}

function chromeLocked() {
  return chromeLockCount > 0;
}

// The server snapshot is always false. It has to be: the server renders the
// shell before any exam screen has mounted, and claiming otherwise would
// hydrate a mismatch. Same useSyncExternalStore shape FlashcardSession.tsx
// uses for speech support, and for the same reason - a boolean that differs
// between server and client belongs in a store, not in an effect + setState.
function useChromeLocked(): boolean {
  return useSyncExternalStore(subscribeToChromeLock, chromeLocked, () => false);
}

// The language wraps the whole shell, so the sidebar, the phone bar and every
// page read the same choice. It comes from the server (the cookie), so the
// first paint is already in the student's language.
export function AppShellClient(props: ShellProps & { locale?: Locale }) {
  return (
    <LocaleProvider locale={props.locale ?? "en"}>
      <Shell {...props} />
    </LocaleProvider>
  );
}

type ShellProps = {
  isStaff: boolean;
  profileName: string;
  roleLabel: string;
  unreadMessages?: number;
  openCommunityReports?: number;
  children: ReactNode;
};

function Shell({
  isStaff,
  profileName,
  roleLabel,
  unreadMessages = 0,
  // Community messages waiting on a moderator. Always 0 for a student - the
  // layout only asks for it when the viewer is staff.
  openCommunityReports = 0,
  children,
}: {
  isStaff: boolean;
  profileName: string;
  roleLabel: string;
  unreadMessages?: number;
  openCommunityReports?: number;
  children: ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const [bugOpen, setBugOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  // True while a mock exam is on screen - see lockAppChrome above.
  const chromeInert = useChromeLocked();
  const mainRef = useRef<HTMLElement>(null);
  useScrollMemory(mainRef);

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
    <div className="flex h-dvh overflow-hidden" lang={locale}>
      {/* Skip link. A keyboard or screen-reader student otherwise tabs through
          the whole sidebar - eleven destinations, the profile block and two
          support buttons - before reaching the question they came for, on
          every single page load. Invisible until focused, then a real
          44px-tall target in the top-left, which is where every browser's
          "skip to content" convention puts it.

          inert during a mock, for the opposite reason: this is the FIRST
          thing a keyboard student reaches on the page, so during a timed exam
          it was a one-press exit out of the paper into the app behind it. */}
      <a
        href="#main"
        inert={chromeInert}
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:flex focus-visible:min-h-11 focus-visible:items-center focus-visible:rounded-control focus-visible:bg-blue-button focus-visible:px-4 focus-visible:text-sm focus-visible:font-medium focus-visible:text-on-accent"
      >
        {t("Skip to content")}
      </a>
      {/* `contents` on the wrapper, so it generates no box of its own and the
          sidebar stays the same flex child of the shell it has always been -
          inert is not a layout property and needs no layout of its own. */}
      <div inert={chromeInert} className="contents">
        <Sidebar
          isStaff={isStaff}
          profileName={profileName}
          roleLabel={roleLabel}
          unreadMessages={unreadMessages}
          openCommunityReports={openCommunityReports}
          onBugReport={() => setBugOpen(true)}
          onContactSupport={() => setContactOpen(true)}
        />
      </div>
      {/* min-w-0: without it this flex item refuses to shrink below its
          widest descendant's intrinsic width (Flexbox's default min-width:
          auto). Past Papers' 58-wide question-jump strip and long native
          MathML equations are wide enough to trip this - the excess was
          silently clipped by this shell's own overflow-hidden rather than
          scrolling, cutting question text off on any narrow viewport. */}
      {/* pb-[57px] RESERVES THE BAR, AND 57 IS NOT A TYPO FOR 56.
          MobileBottomBar's items are min-h-14 (56px) and the bar adds
          `border-t border-divider` on top of that, so the thing occupying the
          bottom of the screen is 57px tall. This reserved 56 (pb-14), which
          left exactly one pixel of the scroll container underneath the bar -
          measured at 375px, the bar's top edge at 755 against main's bottom at
          756. The bar's own sizing comment budgets to 56 and does not count the
          border it adds, which is how the two drifted.
          The two numbers now live one line apart on purpose: 56px of items plus
          a 1px border is 57px of reserve. Change one, change the other. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col pb-[57px] md:pb-0">
        {/* tabIndex -1 so the skip link above can actually move focus here.
            Without it the browser scrolls to the landmark but leaves focus
            where it was, and the next Tab carries on through the sidebar -
            which is the failure mode that makes most skip links useless.

            overscroll-contain IS WHAT STOPS THE APP BOUNCING. The owner, for
            the third time: "it is still bouncing man, it should not bounce at
            all man".

            The two earlier fixes were both about the SIZE of the document -
            body and shell pinned to the same viewport unit (see
            tests/app-shell-scroll.test.ts), and [contain:layout] on the
            sidebar's list so its height stopped leaking into the root
            scroller. Both are still in place. Neither touches this, because
            this is not about size: it is about where a scroll GOES once this
            scroller runs out.

            When a nested scroller hits its end and the gesture keeps going,
            the browser hands the leftover delta to the nearest scrollable
            ancestor, by default all the way up to the viewport. This <main> is
            the only scroller on the dashboard, so that delta lands on the
            document. Give the document any scroll range at all - a descendant
            leaking a few pixels, a fractional viewport height from Windows
            display scaling, or a phone browser retracting its URL bar
            mid-gesture and growing 100dvh underneath a shell that is pinned to
            it - and the whole app slides up with bare canvas below it. html's
            `scroll-behavior: smooth` then animates it back, which is the bounce
            he is describing.

            Measured in Chrome against the shipped production stylesheet, with
            this exact markup and 200px of scroll range on the document:

                overscroll-behavior: auto      window.scrollY -> 200
                overscroll-behavior: contain   window.scrollY -> 0

            `contain`, not `none`: none would also kill this scroller's own
            rubber-band, and the springy end-of-list feel is the only signal a
            phone student gets that there is nothing more to read. contain
            keeps that and refuses only the handover.

            The rest of the app already did this and said why - QuestionBody's
            exam surface, CommunityChat's message log, the More sheet in
            MobileBottomBar, ReportMessageButton's sheet. This one, the scroller
            every screen in the product actually uses, was the one that never
            got it. tests/no-overscroll.test.ts fails if any shell scroller
            loses it again. */}
        <main
          ref={mainRef}
          id="main"
          tabIndex={-1}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
        >
          {children}
        </main>
      </div>
      {/* Same wrapper, same reason. The bar is `fixed` and paints under the
          exam surface, but "painted under" is not "unreachable" - Tab does
          not care what is on top. */}
      <div inert={chromeInert} className="contents">
        <MobileBottomBar
          isStaff={isStaff}
          // The same count the Sidebar above already gets. It was passed only
          // to the sidebar, which is `hidden ... md:flex` - so on a phone,
          // which is what most of these students use, an unread reply had
          // nowhere at all to appear.
          unreadMessages={unreadMessages}
          openCommunityReports={openCommunityReports}
          onBugReport={() => setBugOpen(true)}
          onContactSupport={() => setContactOpen(true)}
        />
      </div>
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
      <ContactSupportPanel open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}

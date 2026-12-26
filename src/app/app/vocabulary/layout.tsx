"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useT } from "@/lib/i18n/client";

// "Word bank", not "Vocab bank". Both navigations call this section
// "Vocabulary" in full - the sidebar spells every destination out ("Question
// Bank", "Past Papers", "Performance") and the phone's More sheet
// matches it - so the section abbreviating ITSELF to "Vocab" the moment a
// student walked into it made one place look like two. Repeating "Vocabulary"
// inside the vocabulary section would only be longer, and this strip is
// already the widest thing on a 375px screen; "Word bank" says the same thing
// without the abbreviation and without borrowing "Bank" from Question Bank.
// tests/truth.test.ts derives the rule from the navs rather than pinning
// these four strings.
const TABS = [
  { href: "/app/vocabulary/bank", label: "Word bank" },
  { href: "/app/vocabulary/flashcards", label: "Flashcards" },
  { href: "/app/vocabulary/activate", label: "Activate" },
  { href: "/app/vocabulary/my-words", label: "My library" },
] as const;

// The four tabs share one shell so the section a student is in is always
// visible - important on a 375px screen where there is no sidebar reminding
// them where they navigated from. The four labels do not all fit across
// 375px, so overflow-x-auto below lets the strip scroll sideways there, and
// flex-none plus whitespace-nowrap keep that a clean scroll rather than a
// wrap.
export default function VocabularyLayout({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();

  return (
    <div className="flex flex-1 flex-col">
      <nav aria-label={t("Vocabulary sections")} className="border-b border-divider">
        {/* px-3 and px-2, not the px-4/px-3 used elsewhere, because the longer
            labels no longer fit a 375px phone. Measured with Onest actually
            loaded: the old "Bank"/"My Words" pair totalled 365.9px and fit
            with ~9px spare; "Vocab bank"/"My library" totalled 410.2px and
            overflowed by 35px, clipping the last tab so it could only be
            reached by swiping. Trimming 8px per link and 8px from the strip
            brought it back to ~370px. "Word bank" is one character shorter
            than the "Vocab bank" those numbers were measured on, so the strip
            is no wider than when they were taken, and overflow-x-auto keeps
            it usable either way. min-h-11 is untouched - the 44px target is
            vertical. */}
        <ul className="mx-auto flex w-full max-w-2xl gap-1 overflow-x-auto px-3">
          {TABS.map((tab) => {
            const active = pathname === tab.href;
            return (
              <li key={tab.href} className="flex-none">
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  // prefetch, not the default `auto`. All four are dynamic
                  // routes behind auth, so `auto` stops at their loading.tsx
                  // and the student still pays for the read after the tap -
                  // listWords alone is two SERIAL queries, measured at 438
                  // and 969 ms on 2026-09-10. Four small payloads fetched
                  // once, against a strip a student moves across repeatedly.
                  prefetch
                  // relative, for the pending bar TabLabel draws below.
                  className={`relative flex min-h-11 items-center whitespace-nowrap border-b-2 px-2 text-sm font-medium ${
                    active
                      ? "border-blue text-text"
                      : "border-transparent text-text-2 hover:text-text"
                  }`}
                >
                  <TabLabel label={t(tab.label)} isActive={active} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {children}
    </div>
  );
}

// THE GAP BETWEEN TAPPING A TAB AND THE PAGE CHANGING.
//
// The owner: "The same goes for vocabulary section as well man, it is taking
// too fucking much to actually switch in between".
//
// These four ARE separate route segments, each with its own loading.tsx, so
// unlike the Past Papers subject tabs (see SubjectTabLabel.tsx, which solves
// the same complaint where loading.tsx cannot fire at all) a fallback does
// mount here. Until 2026-09-30 it did not SHOW for a third of a second:
// .animate-loader-appear was `opacity: 0` with a 300ms delay, so the old
// content went and nothing replaced it - the moment the owner described, and
// the moment a student taps again. That delay is gone now (a dynamic page was
// measured at 0.5-0.6s, so it hid the loader on nearly every tap), and the
// loader paints in the first frame. The tab's own pending mark below still
// earns its place: it shows WHICH tab was tapped, right under the finger.
//
// useLinkStatus paints inside it. The hook reads the pending state the Link
// hands its own children, which is why this is a child component rather than
// a rewrite of the tab: the anchor, the href and the aria-current stay where
// they were, so middle-click, open-in-new-tab and prefetch all still work and
// the tests pinning aria-current and the 44px target keep passing untouched.
//
// STATIC, NOT ANIMATED, for the reason SubjectTabLabel gives: globals.css
// nulls .animate-rise, .animate-pop and .animate-spin BY NAME under
// prefers-reduced-motion, so a pulsing bar here would be an infinite
// animation none of those rules cover.
//
// FULL-STRENGTH bg-blue, not blue/50: a half-opacity blue composited on this
// canvas lands near 2:1 against the surrounding surface, under the 3:1
// globals.css already cites. A cue the student cannot see is not a cue.
function TabLabel({ label, isActive }: { label: string; isActive: boolean }) {
  const { pending } = useLinkStatus();
  // The tab already showing is already underlined, so it has nothing to say
  // while it reloads itself. Only the one being travelled to responds.
  const responding = pending && !isActive;

  return (
    <>
      <span className={responding ? "text-text" : undefined}>{label}</span>
      {responding ? (
        // Sits exactly on the anchor's own 2px bottom border, so the tab
        // reads as filling in rather than growing. aria-hidden and not
        // interactive: it is a repaint of a control that already announced
        // itself, and the 44px target is the whole anchor around it.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-[-2px] h-[2px] bg-blue"
        />
      ) : null}
    </>
  );
}

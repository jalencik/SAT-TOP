"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// "Word bank", not "Vocab bank". Both navigations call this section
// "Vocabulary" in full - the sidebar spells every destination out ("Question
// Bank", "Past Papers", "Available Courses") and the phone's More sheet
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
  const pathname = usePathname();

  return (
    <div className="flex flex-1 flex-col">
      <nav aria-label="Vocabulary sections" className="border-b border-divider">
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
                  className={`flex min-h-11 items-center whitespace-nowrap border-b-2 px-2 text-sm font-medium ${
                    active
                      ? "border-blue text-text"
                      : "border-transparent text-text-2 hover:text-text"
                  }`}
                >
                  {tab.label}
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

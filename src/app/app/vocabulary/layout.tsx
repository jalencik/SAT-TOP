"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const TABS = [
  { href: "/app/vocabulary/bank", label: "Vocab bank" },
  { href: "/app/vocabulary/flashcards", label: "Flashcards" },
  { href: "/app/vocabulary/activate", label: "Activate" },
  { href: "/app/vocabulary/my-words", label: "My library" },
] as const;

// Vocab bank / Flashcards / Activate / My library share one shell so the
// section a student is in is always visible - important on a 375px screen
// where there is no sidebar reminding them where they navigated from. The
// four labels no longer all fit across 375px - the strip needs about 410px
// - so overflow-x-auto below lets it scroll sideways there, and flex-none
// plus whitespace-nowrap keep that a clean scroll rather than a wrap.
export default function VocabularyLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex flex-1 flex-col">
      <nav aria-label="Vocabulary sections" className="border-b border-divider">
        {/* px-3 and px-2, not the px-4/px-3 used elsewhere, because the longer
            labels no longer fit a 375px phone. Measured with Onest actually
            loaded: "Bank"/"My Words" totalled 365.9px and fit with ~9px spare;
            "Vocab bank"/"My library" total 410.2px and overflowed by 35px,
            clipping the last tab so it could only be reached by swiping.
            Trimming 8px per link and 8px from the strip brings it to ~370px,
            which fits, and keeps gap-1 so the tabs stay visually separate.
            min-h-11 is untouched - the 44px target is vertical. */}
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

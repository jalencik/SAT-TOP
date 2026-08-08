"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const TABS = [
  { href: "/app/vocabulary/bank", label: "Bank" },
  { href: "/app/vocabulary/flashcards", label: "Flashcards" },
  { href: "/app/vocabulary/activate", label: "Activate" },
  { href: "/app/vocabulary/my-words", label: "My Words" },
] as const;

// Bank / Flashcards / Activate / My Words share one shell so the section
// a student is in is always visible - important on a 375px screen where
// there's no sidebar reminding them where they navigated from.
export default function VocabularyLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex flex-1 flex-col">
      <nav aria-label="Vocabulary sections" className="border-b border-divider">
        <ul className="mx-auto flex w-full max-w-2xl gap-1 overflow-x-auto px-4">
          {TABS.map((tab) => {
            const active = pathname === tab.href;
            return (
              <li key={tab.href} className="flex-none">
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium ${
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

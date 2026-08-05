"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, BookIcon, TimerIcon, SavedIcon, ProfileIcon } from "@/components/app/icons";

// Five tabs at 375px is 75px each - comfortably past the 44px minimum
// (CLAUDE.md non-negotiable #6), and mocks are too central to bury in a menu
// most students on phones will never open.
const ITEMS = [
  { label: "Practice", href: "/app/question-bank", icon: BookIcon },
  { label: "Mocks", href: "/app/mocks", icon: TimerIcon },
  { label: "Home", href: "/app", icon: HomeIcon },
  { label: "Saved", href: "/app/saved", icon: SavedIcon },
  { label: "Profile", href: "/app/profile", icon: ProfileIcon },
];

export function MobileBottomBar() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-divider bg-surface md:hidden">
      {ITEMS.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;
        return (
          <Link
            key={item.label}
            href={item.href}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
              active ? "text-blue" : "text-text-3"
            }`}
          >
            <Icon />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

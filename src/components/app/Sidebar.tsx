"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  HomeIcon,
  BookIcon,
  TimerIcon,
  PastPapersIcon,
  CoursesIcon,
  VocabIcon,
  SavedIcon,
  MistakesIcon,
  BugIcon,
  MessageIcon,
  ShieldIcon,
  MountainIcon,
  SettingsIcon,
} from "@/components/app/icons";

type NavItem = {
  label: string;
  href?: string;
  icon: (props: { className?: string }) => ReactNode;
  comingSoon?: boolean;
  external?: boolean;
  onClick?: () => void;
};

type Group = { title: string; items: NavItem[] };

function buildGroups(opts: { onBugReport: () => void; onContactSupport: () => void }): Group[] {
  return [
    {
      title: "Practice",
      items: [
        { label: "Home", href: "/app", icon: HomeIcon },
        { label: "Question Bank", href: "/app/question-bank", icon: BookIcon },
        { label: "Mocks", href: "/app/mocks", icon: TimerIcon },
        { label: "Past Papers", href: "/app/past-papers", icon: PastPapersIcon },
        { label: "Available Courses", href: "/courses", icon: CoursesIcon },
        { label: "Vocab", href: "/vocabulary", icon: VocabIcon },
      ],
    },
    {
      title: "Progress",
      items: [
        { label: "Saved", href: "/app/saved", icon: SavedIcon },
        { label: "Mistakes", href: "/app/mistakes", icon: MistakesIcon },
      ],
    },
    {
      title: "Settings",
      items: [
        { label: "Messages", href: "/app/messages", icon: MessageIcon },
        { label: "Bug report", icon: BugIcon, onClick: opts.onBugReport },
        { label: "Contact support", icon: MessageIcon, onClick: opts.onContactSupport },
      ],
    },
  ];
}

const SOCIAL_LINKS = [
  { label: "Instagram", href: "https://www.instagram.com/ulugbek_nishonovv/" },
  { label: "Telegram", href: "https://t.me/SAT_Top" },
];

export function Sidebar({
  isAdmin,
  profileName,
  onBugReport,
  onContactSupport,
}: {
  isAdmin: boolean;
  profileName: string;
  onBugReport: () => void;
  onContactSupport: () => void;
}) {
  const pathname = usePathname();
  const groups = buildGroups({ onBugReport, onContactSupport });

  return (
    <nav className="hidden h-full w-64 shrink-0 flex-col border-r border-divider bg-surface md:flex">
      <Link href="/app" className="flex shrink-0 items-center gap-3 px-5 py-6">
        <MountainIcon className="h-8 w-8 text-yellow" />
        <span className="font-heading text-lg tracking-wide text-text">SAT TOP</span>
      </Link>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.title} className="mb-6">
            <p className="px-3 pb-2 text-xs font-medium tracking-wide text-text-3 uppercase">
              {group.title}
            </p>
            <ul className="flex flex-col gap-1">
              {group.items.map((item) => (
                <li key={item.label}>
                  <SidebarLink item={item} active={item.href ? pathname === item.href : false} />
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="mb-6">
          <p className="px-3 pb-2 text-xs font-medium tracking-wide text-text-3 uppercase">Social</p>
          <ul className="flex flex-col gap-1">
            {SOCIAL_LINKS.map((s) => (
              <li key={s.label}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center gap-3 rounded-[2px] px-3 text-sm text-text-2 hover:bg-canvas hover:text-text"
                >
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        {isAdmin && (
          <div className="mb-4">
            <ul>
              <li>
                <SidebarLink
                  item={{ label: "Admin", href: "/app/admin", icon: ShieldIcon }}
                  active={pathname.startsWith("/app/admin")}
                />
              </li>
            </ul>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 border-t border-divider px-3 py-2">
        <Link
          href="/app/profile"
          className={`flex min-h-12 flex-1 items-center gap-3 rounded-[2px] px-2 ${
            pathname === "/app/profile" ? "bg-canvas text-text" : "text-text-2 hover:bg-canvas hover:text-text"
          }`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-button text-sm font-medium text-on-accent">
            {profileName.charAt(0).toUpperCase() || "?"}
          </span>
          <span className="truncate text-sm">{profileName}</span>
        </Link>
        <Link
          href="/app/settings"
          aria-label="Settings"
          title="Settings"
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-[2px] ${
            pathname === "/app/settings" ? "bg-canvas text-text" : "text-text-3 hover:bg-canvas hover:text-text"
          }`}
        >
          <SettingsIcon />
        </Link>
      </div>
    </nav>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  const content = (
    <>
      <Icon className={active ? "text-blue" : "text-text-3"} />
      <span className="flex-1">{item.label}</span>
      {item.comingSoon && (
        <span className="rounded-[2px] border border-divider px-1.5 py-0.5 text-[10px] text-text-3">
          Soon
        </span>
      )}
    </>
  );
  const className = `flex min-h-11 items-center gap-3 rounded-[2px] px-3 text-sm ${
    active ? "bg-canvas text-text" : "text-text-2 hover:bg-canvas hover:text-text"
  }`;

  if (item.comingSoon) {
    return (
      <span className={`${className} cursor-default opacity-50`} aria-disabled="true">
        {content}
      </span>
    );
  }
  if (item.onClick) {
    return (
      <button type="button" onClick={item.onClick} className={`${className} w-full text-left`}>
        {content}
      </button>
    );
  }
  return (
    <Link href={item.href!} className={className}>
      {content}
    </Link>
  );
}

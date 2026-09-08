"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  HomeIcon,
  BookIcon,
  TimerIcon,
  PastPapersIcon,
  CoursesIcon,
  VocabIcon,
  SavedIcon,
  MistakesIcon,
  PerformanceIcon,
  BugIcon,
  MessageIcon,
  CommunityIcon,
  ShieldIcon,
  MountainIcon,
  SettingsIcon,
  ChevronsLeftIcon,
} from "@/components/app/icons";
import { SocialModal } from "@/components/app/SocialModal";

type NavItem = {
  label: string;
  href?: string;
  icon: (props: { className?: string }) => ReactNode;
  comingSoon?: boolean;
  onClick?: () => void;
  badge?: number;
  // What the badge's number COUNTS, for the sr-only text under it. Defaults to
  // "unread", which is right for Messages and wrong for the Admin item's
  // reported messages - a screen reader saying "3 unread" about a moderation
  // queue is telling a mentor something that is not true.
  badgeLabel?: string;
};

type Group = { title: string; items: NavItem[] };

function buildGroups(opts: {
  onBugReport: () => void;
  onContactSupport: () => void;
  unreadMessages: number;
}): Group[] {
  return [
    {
      title: "Practice",
      items: [
        { label: "Home", href: "/app", icon: HomeIcon },
        { label: "Question Bank", href: "/app/question-bank", icon: BookIcon },
        { label: "Mocks", href: "/app/mocks", icon: TimerIcon },
        { label: "Past Papers", href: "/app/past-papers", icon: PastPapersIcon },
        { label: "Available Courses", href: "/courses", icon: CoursesIcon },
        { label: "Vocabulary", href: "/app/vocabulary", icon: VocabIcon },
      ],
    },
    {
      title: "Progress",
      items: [
        { label: "Saved", href: "/app/saved", icon: SavedIcon },
        { label: "Mistakes", href: "/app/mistakes", icon: MistakesIcon },
        // EVERY question-bank session writes a checkpoint here when it
        // finishes - Quick, Standard, Deep and Endless alike, each sized to
        // however many questions that batch actually answered. This comment
        // used to say Endless was the only one, which was true of an earlier
        // version of QuestionScreen's handleAdvance and has not been since;
        // the Performance screen's own header comment explains the change.
        // See practice_checkpoints and src/app/app/performance/page.tsx.
        { label: "Performance", href: "/app/performance", icon: PerformanceIcon },
      ],
    },
    {
      title: "Settings",
      items: [
        { label: "Messages", href: "/app/messages", icon: MessageIcon, badge: opts.unreadMessages || undefined },
        // The one section every signed-in role - student or staff - shares
        // the same room in, unlike Messages' 1:1 threads.
        { label: "Community", href: "/app/community", icon: CommunityIcon },
        // A ROW, NOT A FOOTER ICON. Settings used to live only in the footer
        // beside the avatar, wrapped in `{!collapsed && ...}` - so collapsing
        // the rail removed the ONLY link to /app/settings anywhere at >=768px
        // (the mobile bottom bar's copy is md:hidden), and with it the only
        // door to the figure-theme control, which has no other home. The
        // preference persists in localStorage, so it stayed gone.
        //
        // It cannot go back in that footer: the rail is 80px, 56px of content,
        // and the collapse chevron alone holds a 44px floor - a third 44px
        // target pushes the chevron out of the rail. As a NavItem it gets its
        // own 44px row with an sr-only label when collapsed, which is what
        // every other destination here already does.
        { label: "Settings", href: "/app/settings", icon: SettingsIcon },
        { label: "Report a problem", icon: BugIcon, onClick: opts.onBugReport },
        { label: "Contact support", icon: MessageIcon, onClick: opts.onContactSupport },
      ],
    },
  ];
}

// Persisted client-side only - a student's collapse preference is a device
// preference, not account data, so it does not need a round trip to Supabase.
const COLLAPSE_KEY = "sat-top-sidebar-collapsed";

export function Sidebar({
  isStaff,
  profileName,
  roleLabel,
  unreadMessages = 0,
  openCommunityReports = 0,
  onBugReport,
  onContactSupport,
}: {
  isStaff: boolean;
  profileName: string;
  roleLabel: string;
  unreadMessages?: number;
  openCommunityReports?: number;
  onBugReport: () => void;
  onContactSupport: () => void;
}) {
  const pathname = usePathname();
  const groups = buildGroups({ onBugReport, onContactSupport, unreadMessages });
  const [collapsed, setCollapsed] = useState(false);
  const [socialOpen, setSocialOpen] = useState(false);

  // Read after mount, not in the initial useState, so the server-rendered
  // and first client render agree (no hydration warning) - the tradeoff is
  // one frame at the expanded width before a returning student's preference
  // applies. The lint rule below assumes effect-driven setState can always be
  // replaced by derived state; it can't be here; the value lives in
  // localStorage, which is unreadable during SSR and the initial client render.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      return next;
    });
  }

  return (
    // Named, because a page can hold more than one <nav> and an unnamed one
    // is announced as just "navigation" in a screen reader's landmark list -
    // useless for choosing between them. This is the app's primary
    // navigation; MobileBottomBar is the same navigation at phone width, and
    // the two never render together (md:flex here, md:hidden there).
    <nav
      aria-label="Main"
      className={`hidden h-full shrink-0 flex-col border-r border-divider bg-surface transition-[width] duration-200 md:flex ${
        collapsed ? "w-20" : "w-64"
      }`}
    >
      <Link
        href="/app"
        className="flex shrink-0 items-center gap-3 px-5 py-6"
        aria-label="SAT TOP home"
        title="SAT TOP"
      >
        <MountainIcon className="h-8 w-8 shrink-0 text-yellow" />
        {!collapsed && <span className="font-heading text-lg tracking-wide text-text">SAT TOP</span>}
      </Link>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.title} className="mb-6">
            {!collapsed && (
              <p className="px-3 pb-2 text-xs font-medium tracking-wide text-text-3 uppercase">{group.title}</p>
            )}
            <ul className="flex flex-col gap-1">
              {group.items.map((item) => (
                <li key={item.label}>
                  <SidebarLink
                    item={item}
                    active={item.href ? pathname === item.href : false}
                    collapsed={collapsed}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="mb-4">
          <ul>
            <li>
              <button
                type="button"
                onClick={() => setSocialOpen(true)}
                title="Follow us"
                className={`flex min-h-11 w-full items-center gap-3 rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:bg-canvas hover:text-text ${
                  collapsed ? "justify-center" : ""
                }`}
              >
                <MessageIconStand />
                {!collapsed && <span className="flex-1 text-left">Follow us</span>}
              </button>
            </li>
            {isStaff && (
              <li>
                <SidebarLink
                  // Reported Community messages ride the badge Messages
                  // already uses, rather than a second indicator of their
                  // own - staff have one place to look, and the room's
                  // moderation queue is two clicks under this link.
                  item={{
                    label: "Admin",
                    href: "/app/admin",
                    icon: ShieldIcon,
                    badge: openCommunityReports || undefined,
                    badgeLabel: "reported messages waiting",
                  }}
                  active={pathname.startsWith("/app/admin")}
                  collapsed={collapsed}
                />
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* THE FOOTER IS A COLUMN NOW, NOT ONE ROW, because a settings gear was
          asked for beside the collapse chevron and three controls do not fit
          on one line at either width. The arithmetic: expanded the rail is
          256px with 232px between its sides, and the avatar plus its padding
          takes 64px of that, so sharing a row left the name and role 120px. A
          44px gear and its gap would have cut them to 72px - about eight
          characters at this size, which truncates the owner's own name.
          Collapsed the rail is 80px with 56px of content, and a 44px gear
          beside a 44px chevron is 92px; it does not fit at all.

          So the profile takes a row of its own - the name now has 168px, MORE
          than before this change, and the avatar no longer overflows a link
          squeezed to 16px on a collapsed rail - and the two controls take the
          row beneath: side by side when expanded, stacked when collapsed,
          where the rail has vertical room but no horizontal room. The footer
          grows from 64px tall to 112px expanded and 160px collapsed; the nav
          list above it already scrolls, and that is what pays for it. */}
      <div className="flex shrink-0 flex-col gap-1 border-t border-divider px-3 py-2">
        <Link
          href="/app/profile"
          title={`${profileName} · ${roleLabel}`}
          aria-current={pathname === "/app/profile" ? "page" : undefined}
          className={`flex min-h-12 w-full min-w-0 items-center gap-3 rounded-[2px] px-2 transition-colors ${
            collapsed ? "justify-center" : ""
          } ${pathname === "/app/profile" ? "bg-canvas text-text" : "text-text-2 hover:bg-canvas hover:text-text"}`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-button text-sm font-medium text-on-accent">
            {profileName.charAt(0).toUpperCase() || "?"}
          </span>
          {!collapsed && (
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm">{profileName}</span>
              <span className="truncate text-xs text-text-3">{roleLabel}</span>
            </span>
          )}
        </Link>
        {/* Two whole class strings, chosen between - never one string built
            from a variable. Tailwind reads this file as text and only ships
            the classes it can literally see, so a name glued together at
            runtime produces a control with no styling at all. */}
        <div className={collapsed ? "flex flex-col items-center gap-1" : "flex items-center justify-end gap-1"}>
          {/* The gear the owner asked for. It is a SHORTCUT to Settings, not
              a replacement for the Settings row in the list above - read that
              row's comment for why that row has to stay. Two doors to one
              page is normal here; the SAT TOP logo at the top of this rail is
              already a second door to Home.

              It carries no aria-current on purpose. The row in the list is
              the one that says "you are here", and if this gear said it too a
              screen reader would be told the same page is current twice, from
              two places, with no way to tell them apart. The visible cost is
              that a collapsed rail shows two gear glyphs, the row's and this
              one - accepted, because the alternative was a gear that
              disappears the moment the rail is collapsed, which is the exact
              bug the row was created to end. */}
          <Link
            href="/app/settings"
            aria-label="Settings"
            title="Settings"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] text-text-3 transition-colors hover:bg-canvas hover:text-text"
          >
            <SettingsIcon />
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] text-text-3 transition-colors hover:bg-canvas hover:text-text"
          >
            <ChevronsLeftIcon className={collapsed ? "rotate-180" : ""} />
          </button>
        </div>
      </div>

      <SocialModal open={socialOpen} onClose={() => setSocialOpen(false)} />
    </nav>
  );
}

// A plain outline "share" glyph reused from MessageIcon's silhouette would be
// misleading (it already means Messages elsewhere in this sidebar) - this is
// its own small mark so "Follow us" doesn't borrow another item's icon.
function MessageIconStand() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="17" cy="6" r="2.5" />
      <circle cx="17" cy="18" r="2.5" />
      <path d="M8.2 10.8 14.8 7.2M8.2 13.2l6.6 3.6" />
    </svg>
  );
}

function SidebarLink({
  item,
  active,
  collapsed,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
}) {
  const Icon = item.icon;
  const content = (
    <>
      <span className="relative">
        <Icon className={active ? "text-blue" : "text-text-3"} />
        {collapsed && !!item.badge && (
          <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-red" aria-hidden="true" />
        )}
      </span>
      {/* Always in the DOM, only hidden VISUALLY when the rail is collapsed.
          Before, collapsing removed the label outright and left `title` as
          the link's only accessible name - and title is the last resort of
          the name computation, ignored by several screen readers, so a
          collapsed rail was nine unlabelled icons. */}
      <span className={collapsed ? "sr-only" : "flex-1"}>{item.label}</span>
      {!collapsed && item.comingSoon && (
        <span className="rounded-[2px] border border-divider px-1.5 py-0.5 text-[10px] text-text-3">Soon</span>
      )}
      {!!item.badge && (
        // Collapsing the sidebar used to DROP the unread count: expanded, the
        // chip reads "3" (or "9+" past nine); collapsed, all that was left
        // was a red dot marked aria-hidden, so a student on a collapsed rail
        // was never told there were unread messages at all.
        //
        // The number now lives in sr-only text that is present at BOTH
        // widths, and the visible chip is aria-hidden. That also fixes the
        // expanded case, which carried aria-label on a plain <span>: with no
        // role to attach to, that label is ignored by half the screen readers
        // that meet it, and the ones that read it read "9+" or "3" instead.
        <>
          {!collapsed && (
            <span
              aria-hidden="true"
              className="flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-1 text-[10px] font-medium text-canvas"
            >
              {item.badge > 9 ? "9+" : item.badge}
            </span>
          )}
          {/* Two branches rather than one interpolated string, and the
              "unread" one is written out in full on purpose:
              tests/a11y.test.ts (A11Y-07) pins that exact line, because the
              bug it caught was a collapsed rail dropping the unread count
              entirely. Widening it to `{item.badgeLabel ?? "unread"}` would
              have been shorter and would have deleted the assertion's
              anchor. */}
          {item.badgeLabel ? (
            <span className="sr-only">
              {item.badge} {item.badgeLabel}
            </span>
          ) : (
            <span className="sr-only">{item.badge} unread</span>
          )}
        </>
      )}
    </>
  );
  const className = `flex min-h-11 items-center gap-3 rounded-[2px] px-3 text-sm transition-colors ${collapsed ? "justify-center px-0" : ""} ${
    active ? "bg-canvas text-text" : "text-text-2 hover:bg-canvas hover:text-text"
  }`;

  if (item.comingSoon) {
    return (
      <span className={`${className} cursor-default opacity-50`} aria-disabled="true" title={item.label}>
        {content}
      </span>
    );
  }
  if (item.onClick) {
    return (
      <button type="button" onClick={item.onClick} title={item.label} className={`${className} w-full text-left`}>
        {content}
      </button>
    );
  }
  // aria-current is the machine-readable half of `active`. The bg-canvas /
  // text-text pairing above is the visual half, and it was the ONLY half: a
  // screen reader walking this list heard nine identical links with no way to
  // tell which page it was already on. Left undefined, not false, when
  // inactive - aria-current="false" is valid but reads as noise.
  return (
    <Link href={item.href!} title={item.label} className={className} aria-current={active ? "page" : undefined}>
      {content}
    </Link>
  );
}

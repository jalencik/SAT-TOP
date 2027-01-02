"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  HomeIcon,
  BookIcon,
  TimerIcon,
  PastPapersIcon,
  MaterialsIcon,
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
  GlobeIcon,
  ChevronsLeftIcon,
  FlagIcon,
  TargetIcon,
} from "@/components/app/icons";
import { SocialModal } from "@/components/app/SocialModal";
import { LANGUAGE_NAMES } from "@/components/app/LanguageSwitch";
import { useLocale, useSetLocale, useT } from "@/lib/i18n/client";

// Next's app-router Link takes unstable_dynamicOnHover, but `next/link`'s
// type file is the pages-router one, which does not list it. Spread as a
// plain object so the prop reaches the Link without a type error.
const START_ON_INTENT = { unstable_dynamicOnHover: true } as object;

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
  // A label that is already in the language it should be shown in.
  keepLabel?: boolean;
};

type Group = { title: string; items: NavItem[] };

function buildGroups(opts: {
  onBugReport: () => void;
  onContactSupport: () => void;
  unreadMessages: number;
  language?: { label: string; onClick: () => void };
}): Group[] {
  return [
    {
      title: "Practice",
      items: [
        { label: "Home", href: "/app", icon: HomeIcon },
        { label: "30-day climb", href: "/app/climb", icon: FlagIcon },
        { label: "My plan", href: "/app/plan", icon: TargetIcon },
        { label: "Question Bank", href: "/app/question-bank", icon: BookIcon },
        { label: "Mocks", href: "/app/mocks", icon: TimerIcon },
        { label: "Past Papers", href: "/app/past-papers", icon: PastPapersIcon },
        { label: "Materials", href: "/app/materials", icon: MaterialsIcon },
                // Straight at the word bank, not at /app/vocabulary. That page does
        // nothing but redirect() here, so every tap on this row used to be
        // two server round trips - the redirect, then the page - before
        // anything changed on screen. isCurrent() below keeps the row lit on
        // all four vocabulary tabs, not only on the bank.
        { label: "Vocabulary", href: "/app/vocabulary/bank", icon: VocabIcon },
        { label: "Courses", href: "/courses", icon: CoursesIcon },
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
      title: "Help and community",
      items: [
        // The one section every signed-in role - student or staff - shares
        // the same room in, unlike Messages' 1:1 threads.
        { label: "Community", href: "/app/community", icon: CommunityIcon },
        { label: "Messages", href: "/app/messages", icon: MessageIcon, badge: opts.unreadMessages || undefined },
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
        // The other language, named in itself ("O'zbekcha" / "English").
        ...(opts.language
          ? [{ label: opts.language.label, icon: GlobeIcon, onClick: opts.language.onClick, keepLabel: true }]
          : []),
      ],
    },
  ];
}

// Whether a nav row stands for the SECTION the student is in - the same rule
// as the phone bar's isTabCurrent (MobileBottomBar.tsx), so a laptop and a
// phone never disagree about where the student is. It used to be exact
// equality, so Question Bank went grey the moment a student picked Math, and
// a whole practice session or mock review showed a rail where they were
// nowhere, while the phone's tab stayed lit.
//
// Each row stays lit on every page beneath it, matched by whole path segments
// ("/app/mocks/..." but never a sibling like "/app/mocks-archive"), so
// /app/admin/mocks lights Admin and not Mocks. Home is the exception: every
// page in the app sits under /app, so Home lights on Home alone. Vocabulary's
// row links the word bank, one level below its section, so its section is
// /app/vocabulary: it stays lit on Flashcards, Activate and My library, and on
// the old /app/vocabulary bookmark that redirects to the bank.
//
// Kept free of type annotations in its body and of anything at module scope:
// tests/fu-ui-sidebar-section.test.ts lifts it out and runs it against every
// page route that exists, and against the phone bar's rule.
function isCurrent(href: string, pathname: string): boolean {
  if (href === "/app") return pathname === "/app";
  const section = href.startsWith("/app/vocabulary/") ? "/app/vocabulary" : href;
  return pathname === section || pathname.startsWith(section + "/");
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
  const t = useT();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const nextLocale = locale === "uz" ? "en" : "uz";
  const groups = buildGroups({
    onBugReport,
    onContactSupport,
    unreadMessages,
    language: { label: LANGUAGE_NAMES[nextLocale], onClick: () => setLocale(nextLocale) },
  }).map((group) => ({
    ...group,
    title: t(group.title),
  }));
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
      aria-label={t("Main")}
      // The deep blue of the menu, in the light theme as well (globals.css).
      data-bar="menu"
      className={`hidden h-full shrink-0 flex-col bg-bar transition-[width] duration-200 md:flex ${
        collapsed ? "w-20" : "w-72"
      }`}
    >
      <Link
        href="/app"
        className="flex shrink-0 items-center gap-3 px-5 py-6"
        aria-label={t("SAT TOP home")}
        title="SAT TOP"
      >
        <MountainIcon className="h-7 w-7 shrink-0 text-text" strokeWidth={2.25} />
        {!collapsed && <span className="font-heading text-base font-semibold text-text">SAT TOP</span>}
      </Link>

      {/* [contain:layout] IS WHAT STOPS THE PAGE SCROLLING INTO EMPTY BLACK.
          The owner: "it is being scrolled down too much, in a point where
          there is a whole blank below the website is visible... it should be
          adaptable and it should never let that blank space to happen".

          It took measuring on his own machine to see, because it does not
          happen on mine. His Windows display scaling makes the viewport a
          FRACTIONAL height - 757.333px, not 757 - and everything here is sized
          off that: the shell is h-dvh, this rail is h-full of the shell, and
          this list is flex-1 of the rail. Measured live on that page:

              window                    757px
              rail                      757px   (80 header + 564 list + 113 footer)
              this list                 564px visible, 924px of content
              document.scrollHeight     950px   <- 193px that is not there

          The rail does not overflow. This list does, by 360px, and it has
          overflow-y-auto so it scrolls itself - correctly. But Chrome still
          let 193px of that leak into the ROOT scroller, so the whole document
          became scrollable past the bottom of an app whose shell is pinned to
          exactly one viewport. Scrolling there moves the entire site up and
          leaves the canvas showing underneath, which is the blank he saw. It
          is on every signed-in screen, because the sidebar is.

          Verified by elimination on the live page: hiding this rail dropped
          the document from 950 back to 757. overflow:hidden on the nav, on
          body and on html each changed NOTHING - they stop the scroll without
          removing the phantom height. Layout containment removes it: this
          list's layout stops being the root scroller's business, and the
          document measures 757 again.

          Applied to the LIST and not to the <nav>, deliberately. Layout
          containment makes an element the containing block for fixed
          descendants, and SocialModal - `fixed inset-0 z-50` - renders inside
          that nav; contained there it would be trapped inside a 288px rail
          instead of covering the screen. Nothing inside this list is fixed or
          absolute, so containing it costs nothing. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 [contain:layout]">
        {groups.map((group) => (
          // A hairline between the groups instead of a heading over each: the
          // name is there for a screen reader, which cannot see the line.
          <div key={group.title} className="border-divider/60 [&:not(:first-child)]:mt-3 [&:not(:first-child)]:border-t [&:not(:first-child)]:pt-3">
            <ul aria-label={group.title} className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.label}>
                  <SidebarLink
                    item={item}
                    active={item.href ? isCurrent(item.href, pathname) : false}
                    here={pathname === item.href}
                    collapsed={collapsed}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div>
          <ul className="flex flex-col gap-0.5 pt-0.5">
            <li>
              <button
                type="button"
                onClick={() => setSocialOpen(true)}
                title={t("Follow us")}
                className={`flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-[0.9375rem] text-text-2 transition-colors hover:bg-canvas hover:text-text ${
                  collapsed ? "justify-center" : ""
                }`}
              >
                <MessageIconStand />
                {!collapsed && <span className="flex-1 text-left">{t("Follow us")}</span>}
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
                  active={isCurrent("/app/admin", pathname)}
                  here={pathname === "/app/admin"}
                  collapsed={collapsed}
                />
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* ONE ROW WHEN THERE IS ROOM FOR ONE, which took widening the rail.
          The owner asked for the gear and the chevron beside his name rather
          than stacked underneath it, and an earlier note here argued that
          three controls could not share a line. That note was right about the
          old width and wrong to stop there - the rail is what had to give.

          Measured, not estimated. "Jaloliddin Musaev" is 116px in Onest at
          14px and "Developer" is 58px at 12px (canvas measureText, the real
          font). A 44px gear and a 44px chevron with their gaps are 96px, and
          those 44s are CLAUDE.md non-negotiable 6, so they cannot shrink.

              rail 288px (w-72)
            -  24px  the footer's px-3
            -  96px  gear + chevron + two 4px gaps
            =-168px  left for the profile link
            -   8px  its own px-1
            -  32px  the avatar
            -   8px  the gap after it
            = 120px  for the name - against the 116px it needs

          At the old 256px that last number was 72px, which is why it was a
          column. Long names still truncate - "Abdurahmon Tursunov" is 148px -
          so the full name stays in the title attribute, which is what every
          rail with a name in it does.

          Collapsed is unchanged and still stacks: 80px of rail is 56px of
          content, and two 44px targets side by side is 92px, which has never
          fitted and does not now. */}
      <div className="shrink-0 border-t border-divider/60 px-3 py-2">
        <div className={collapsed ? "flex flex-col items-center gap-1" : "flex items-center gap-1"}>
        <Link
          href="/app/profile"
          title={`${profileName} · ${t(roleLabel)}`}
          aria-current={pathname === "/app/profile" ? "page" : undefined}
          className={`flex min-h-12 min-w-0 items-center gap-2 rounded-control px-1 transition-colors ${
            collapsed ? "w-full justify-center" : "flex-1"
          } ${pathname === "/app/profile" ? "bg-lift text-text" : "text-text-2 hover:bg-canvas hover:text-text"}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-button text-sm font-medium text-on-accent">
            {profileName.charAt(0).toUpperCase() || "?"}
          </span>
          {!collapsed && (
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm leading-tight">{profileName}</span>
              <span className="truncate text-xs leading-tight text-text-3">{t(roleLabel)}</span>
            </span>
          )}
        </Link>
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
            aria-label={t("Settings")}
            title={t("Settings")}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-3 transition-colors hover:bg-canvas hover:text-text"
          >
            <SettingsIcon />
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}
            title={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-3 transition-colors hover:bg-canvas hover:text-text"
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

// Two different questions, as on the phone bar. `active`: is the student
// somewhere in this row's section (the colour, and aria-current). `here`: is
// this row's own page the one on screen (the pending bar, below).
function SidebarLink({
  item,
  active,
  here,
  collapsed,
}: {
  item: NavItem;
  active: boolean;
  here: boolean;
  collapsed: boolean;
}) {
  const Icon = item.icon;
  const t = useT();
  // Labels are written in English in the lists above and shown in the
  // student's language here, so every row is translated in one place.
  item = {
    ...item,
    label: item.keepLabel ? item.label : t(item.label),
    badgeLabel: item.badgeLabel && t(item.badgeLabel),
  };
  const content = (
    <>
      <span className="relative">
        <Icon className={active ? "text-text" : "text-text-3"} />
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
        <span className="rounded-chip border border-divider px-1.5 py-0.5 text-note text-text-3">{t("Soon")}</span>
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
              className="flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red px-1 text-note font-medium text-canvas"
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
            <span className="sr-only">{item.badge} {t("unread")}</span>
          )}
        </>
      )}
    </>
  );
  // relative: PendingBar below is positioned against the row.
  const className = `relative flex min-h-11 items-center gap-3 rounded-control px-3 text-[0.9375rem] transition-colors ${collapsed ? "justify-center px-0" : ""} ${
    active ? "bg-lift font-semibold text-text" : "text-text-2 hover:bg-canvas hover:text-text"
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
  //
  // "page" on every lit row, inside its section as well as on its own page,
  // as this rail has always said for Vocabulary and Admin. The phone bar says
  // "true" inside a section instead; both are announced as current.
  // tests/a11y.test.ts (A11Y-04) pins this line.
  //
  // The pending bar is keyed on `here`, NOT `active`: PendingBar draws nothing
  // for the row it is given as current, and tapping Question Bank from a
  // filter page or a practice session is a real navigation - half a second or
  // more on mobile data - that must still show the tap landed.
  return (
    // unstable_dynamicOnHover (Jan 2 2027): the moment the pointer rests on a
    // row, Next starts rendering that page on the server, so by the time the
    // click lands most of the wait is already over. The owner: "do not make
    // me wait". The answer is kept for 30s only (staleTimes in
    // next.config.ts), so a row hovered long ago still loads fresh.
    <Link
      href={item.href!}
      title={item.label}
      className={className}
      aria-current={active ? "page" : undefined}
      {...START_ON_INTENT}
    >
      <PendingBar isActive={here} />
      {content}
    </Link>
  );
}

// THE ROW THAT WAS TAPPED SAYS SO WHILE ITS PAGE LOADS.
//
// The owner: "it's not smooth enough when you're tapping the buttons". A row
// in this rail used to look exactly the same between the click and the new
// page arriving - half a second or more on a dynamic route - so the click
// looked like it had missed. globals.css now dims any control for as long as
// it is held down; this covers the part after the button is released, which
// is most of the wait.
//
// useLinkStatus reads the pending state a <Link> provides to its OWN
// CHILDREN, which is why this is a component rendered inside the Link rather
// than a hook call in SidebarLink: called there, outside the Link, it would
// read the idle default and never be true. Same shape as the vocabulary tab
// strip's TabLabel (src/app/app/vocabulary/layout.tsx).
//
// A 2px bar in full-strength blue on the row's leading edge: absolutely
// positioned, so it takes no space and moves nothing - on the expanded rail or
// the collapsed one - and static rather than animated, so there is nothing
// for prefers-reduced-motion to switch off. The row already on screen has
// nothing to say while it reloads itself, so only the one being travelled to
// shows it. aria-hidden: the link already announced itself when it was
// pressed, and the new page's own title is what a screen reader needs next.
function PendingBar({ isActive }: { isActive: boolean }) {
  const { pending } = useLinkStatus();
  if (!pending || isActive) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-3 left-0 w-[3px] rounded-full bg-blue" />
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Climber } from "@/components/climb/ClimbScene";
import { ArrowRightIcon } from "@/components/app/icons";
import { BrandSquare } from "@/components/landing/MountainMark";
import { ThemeToggle } from "@/components/app/ThemeToggle";
import { looksSignedIn } from "@/lib/signed-in-hint";

// ROOT-RELATIVE, not bare fragments. "#features" resolves against whatever
// path the visitor is on, so on /sat-mavzulari, /sat-imtihon-sanalari, the 29
// topic pages and /courses it meant "the element with id=features on THIS
// page" - which does not exist, so all four links scrolled nowhere. On a phone
// those four ARE the menu, so the entire navigation was dead on 31 of the 32
// pages that render this bar. Footer.tsx has always used this form; measured
// broken on production 2026-09-06.
//
// next/link rather than a plain <a>, matching the footer: on the homepage the
// href differs from the current URL only by fragment, so the browser scrolls
// without a reload; anywhere else Next does a client navigation to "/" and
// then scrolls, instead of the full document load a bare <a> would cost a
// student on a slow mobile connection.
const ENGLISH = {
  links: [
    { href: "/#features", label: "Features" },
    { href: "/#practice-tests", label: "Practice tests" },
    { href: "/#climb", label: "30 days" },
    { href: "/#courses", label: "Pricing" },
  ],
  signIn: "Log in",
  start: "Start free",
  open: "Open SAT TOP",
  other: { href: "/uz", label: "O'zbekcha", lang: "uz" },
  // Not on the screen, only read aloud.
  skip: "Skip to content",
  home: "SAT TOP home",
  openMenu: "Open menu",
  closeMenu: "Close menu",
};

// The pages in Uzbek have the bar in Uzbek too. It leads to the sections of /uz,
// the page for parents, where the same things are told in their language.
const UZBEK: typeof ENGLISH = {
  links: [
    { href: "/uz#sat", label: "SAT nima" },
    { href: "/uz#natijalar", label: "Natijalar" },
    { href: "/uz#oqituvchilar", label: "O'qituvchilar" },
    { href: "/uz#narxlar", label: "Narxlar" },
  ],
  signIn: "Kirish",
  start: "Boshlash",
  open: "SAT TOP'ni ochish",
  other: { href: "/", label: "English", lang: "en" },
  skip: "Asosiy qismga o'tish",
  home: "SAT TOP bosh sahifasi",
  openMenu: "Menyuni ochish",
  closeMenu: "Menyuni yopish",
};

const UZBEK_PAGES = ["/uz", "/sat-mavzulari", "/sat-imtihon-sanalari"];

// `language` is only for a page that changes its language itself, with a button of
// its own (/book-a-lesson): the bar then speaks the language the page is in now,
// and leaves out its link to the other one, which would lead away from the page.
export function LandingNav({ language }: { language?: "en" | "uz" }) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // IS THERE A SKY BEHIND THIS BAR? Only on "/" and on its page for parents.
  // Everywhere else the bar stands on the plain page.
  //
  // This used to be assumed rather than asked, and the bar wore the hero's
  // colors on all 32 pages. On 31 of them a visitor with the other theme saw
  // the SAT TOP wordmark and every link disappear into the page.
  //
  // Derived from the route rather than taken as a prop on purpose. A prop puts
  // the answer at five call sites, and a public page added next month gets it
  // wrong by omission - which is exactly how this shipped. The component knows
  // its own route; that is one place to look when it breaks.
  const uzbek = language
    ? language === "uz"
    : UZBEK_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
  const onHero = pathname === "/" || pathname === "/uz";
  // The English page opens on the dusk mountain of the owner's January 2027
  // design, so the bar over it is white; the page for parents keeps its sky.
  const darkHero = pathname === "/";
  const words = uzbek ? UZBEK : ENGLISH;

  // SIGNED IN ALREADY? (Dec 26 audit, F-128: a signed-in student saw "Log in",
  // and the button went through the sign-in page to Home.) These pages are
  // the same for everyone, so the server cannot say; Clerk's own
  // __client_uat cookie can. It holds the time of the last sign-in, and 0
  // once signed out. Read after the first paint, so the server's HTML and the
  // first client render agree; then the two buttons become one "Open SAT TOP"
  // that goes straight to Home.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (looksSignedIn()) setSignedIn(true);
  }, []);

  // Over the hero the bar starts transparent and turns solid past the fold.
  // Off it there is nothing to float over and page content would otherwise
  // scroll visibly UNDER a transparent sticky bar, so it is opaque from the
  // first pixel - and the scroll listener below never has to run at all.
  // Where it does run it is passive and rAF-coalesced: this is a mid-range
  // Android phone.
  useEffect(() => {
    if (!onHero) return;
    let frame = 0;
    function onScroll() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setScrolled(window.scrollY > 24);
      });
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [onHero]);

  // A left-open menu over a scrolled page is disorienting on a phone; close it
  // as soon as the student picks a destination.
  //
  // Escape closes it too, which it did not before. Every other dismissible
  // surface in this product answers Escape (src/components/app/useDialog.ts
  // does it for the four app overlays, MoreMenu does it for the exam menu),
  // and this sheet - the ONLY navigation a phone gets on 31 public pages -
  // was the one that trapped a keyboard visitor into either tabbing through
  // all five rows or reaching for the mouse. Focus goes back to the button
  // that opened it, because the row focus was sitting on is about to become
  // display:none and focus would otherwise fall to <body>.
  useEffect(() => {
    if (!menuOpen) return;
    function onResize() {
      if (window.innerWidth >= 768) setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      menuButtonRef.current?.focus();
      setMenuOpen(false);
    }
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  // THE PUBLIC SIDE'S SKIP CONTROL.
  //
  // AppShellClient gives the signed-in app a "Skip to content" link and an
  // `id="main" tabIndex={-1}` <main> for it to land on. None of the 32 public
  // pages had either, so a keyboard or screen-reader visitor arriving from
  // Google tabbed through the wordmark, four nav destinations, the theme
  // toggle, Log in, Start free and the hamburger before reaching a word of
  // the page - on every one of them, every time.
  //
  // This bar is the one component all 32 share, so the control lives here.
  // The <main> it jumps to does not: it is written by five other files (the
  // homepage, the two topic indexes, the 29-page topic template, and
  // courses/layout.tsx), none of which carry an id and none of which this
  // component owns.
  //
  // So it is a BUTTON, not an <a href="#main">. An anchor would need an id on
  // a target this file cannot edit, and an id stamped on from JavaScript
  // makes the href a promise that is only true after hydration. A button that
  // finds the landmark and focuses it is the same jump with nothing dangling:
  // tabindex -1 is what makes the browser move FOCUS rather than only scroll,
  // which is the difference between a working skip control and the useless
  // kind, and setting it on the way in means the page keeps a clean landmark
  // for everyone who never presses this.
  function skipToContent() {
    const main = document.querySelector<HTMLElement>("main");
    if (!main) return;
    if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
    main.focus();
    main.scrollIntoView();
  }

  // "solid" is both things at once: a ground of its own, and the words in the
  // colors of the page. Over the sky there is no ground, and the words are the
  // sky's own navy in both themes, because the sky is the same in both.
  const solid = !onHero || scrolled || menuOpen;
  const quiet =
    darkHero && !solid ? "text-white/85 hover:text-white" : solid ? "text-text-2 hover:text-text" : "text-sky-ink-2 hover:text-sky-ink";

  return (
    <header
      lang={uzbek ? "uz" : undefined}
      className={`sticky top-0 z-50 border-b transition-[background-color,border-color,color] duration-300 ${
        darkHero && !solid ? "border-transparent text-white" : solid ? "border-divider bg-canvas text-text" : "border-transparent text-sky-ink"
      }`}
    >
      {/* How far down the page the visitor has climbed: a yellow line under
          the menu that grows with the scroll (globals.css, page-climb). */}
      <span aria-hidden="true" className="page-climb pointer-events-none absolute inset-x-0 -bottom-px h-[3px] bg-sun" />
      {/* And a small climber walking along it (globals.css, "THE PAGE IS THE
          CLIMB"); hidden where the side trail of ScrollClimb shows. */}
      <span aria-hidden="true" className="page-climber pointer-events-none absolute bottom-0.5 left-0 h-5 w-[30px]">
        <svg viewBox="-15 -46 30 48" className="h-full w-full overflow-visible">
          <Climber x={0} y={0} k={0.9} glow="#ffd9a0" ink="currentColor" alive />
        </svg>
      </span>
      {/* First focusable thing in the document, exactly as in the signed-in
          shell, and styled the same: invisible until focused, then a real
          44px-tall target in the top-left corner, which is where every
          browser's skip-link convention puts it. See skipToContent above for
          why this is a button rather than an anchor. */}
      <button
        type="button"
        onClick={skipToContent}
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:flex focus-visible:min-h-11 focus-visible:items-center focus-visible:rounded-control focus-visible:bg-blue-button focus-visible:px-4 focus-visible:text-sm focus-visible:font-medium focus-visible:text-on-accent"
      >
        {words.skip}
      </button>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-5 sm:gap-3 sm:px-8">
        {/* THE ONE SHRINKABLE THING IN THIS ROW, which is what stops the bar
            overflowing a 320px phone.
            Everything else here has a floor it cannot go below - 44px for
            each of the three controls on the right, 28px for the mark - so
            when the row ran out of room something had to give, and with
            shrink-0 on this link nothing could. The overflow went to the
            hamburger, which is the only navigation a phone gets: clipped by
            the viewport edge on every public page below 336px.
            min-w-0 lets this link shrink (a flex item's default min-width is
            auto, i.e. its content, which is the whole reason shrinking did
            nothing), the mark keeps shrink-0 so the brand never vanishes, and
            the wordmark truncates rather than pushing. */}
        <Link
          href="/"
          className="flex min-h-11 min-w-0 items-center gap-2 max-[374px]:-ml-2 max-[374px]:px-2"
          aria-label={words.home}
        >
          <BrandSquare className="h-8 w-8 shrink-0" />
          {/* 375px IS MEASURED, not picked. In a 375px row, less 20px on both
              sides, the group on the right takes 201px and cannot give (44 the
              theme, 105 "Start free", 44 the menu, 4 between them). With the
              28px mark and two 8px gaps that leaves 90px for a wordmark that
              needs 80. It once came up 4px short and the brand read "SAT T..."
              on the most important screen there is. Below 375px the mark stands
              alone. truncate is the last resort, if a font ever comes out wider. */}
          <span className="hidden truncate font-heading text-base font-semibold tracking-tight [word-spacing:0.18em] min-[375px]:block">
            SAT TOP
          </span>
        </Link>

        {/* Named, because it is a landmark. A screen reader lists this bar as
            "navigation" and the footer as "navigation" and the mobile sheet
            as "navigation"; without a name the student picks between three
            identical entries. Sidebar.tsx already labels the app's own. */}
        <nav aria-label="Main" className="ml-6 hidden flex-1 items-center gap-1 md:flex">
          {words.links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`flex min-h-11 items-center rounded-control px-3 transition-colors ${quiet}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* shrink-0 on the group, for the same reason the logo above gives it
            up: these are the controls with a 44px floor, so shrinking them is
            never the right answer - the brand text is. */}
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
          {!language && (
            <Link
              href={words.other.href}
              lang={words.other.lang}
              className={`hidden min-h-11 items-center rounded-control px-3 transition-colors lg:flex ${quiet}`}
            >
              {words.other.label}
            </Link>
          )}
          <ThemeToggle className={`min-w-11 justify-center px-2 ${quiet}`} />

          {!signedIn && (
            <Link
              href="/sign-in"
              className={`hidden min-h-11 items-center rounded-control px-3 transition-colors sm:flex ${quiet}`}
            >
              {words.signIn}
            </Link>
          )}

          {/* Not yellow: that is the big button in the hero and the flag on the
              summit, and a third would stand right above the one it repeats. */}
          <Link
            href={signedIn ? "/app" : "/sign-in"}
            className={`flex min-h-11 items-center gap-1.5 rounded-control px-3 text-sm font-semibold hover:brightness-110 sm:px-4 ${
              darkHero ? "bg-blue-button text-on-accent" : solid ? "bg-blue-button text-on-accent" : "bg-sky-ink text-white"
            }`}
          >
            {signedIn ? words.open : words.start}
            <ArrowRightIcon className="h-4 w-4" strokeWidth={2} />
          </Link>

          {/* shrink-0 is load-bearing, not decoration. h-11 w-11 asks for
              44x44, but this button is a flex child in a row that runs out of
              room at 375px, so flex was compressing it to 41px wide - under the
              44x44 minimum, on the only navigation control a phone gets. */}
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="landing-menu"
            aria-label={menuOpen ? words.closeMenu : words.openMenu}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-control md:hidden ${quiet}`}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            >
              {menuOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Rendered always, shown and hidden with the `hidden` attribute rather
          than added to and removed from the tree.
          aria-controls on the button above named "landing-menu" while this
          existed only for as long as it was open, so for the entire time the
          relationship mattered to a screen reader - the menu closed, the
          student asking what the button does - it pointed at nothing.
          `hidden` is display:none, so every row inside stays out of the tab
          order and out of the accessibility tree exactly as an unmounted one
          would; this is the same hidden-not-removed convention MoreMenu and
          the exam's calculator panel already use. */}
      <nav
        id="landing-menu"
        hidden={!menuOpen}
        aria-label="Main menu"
        className="border-t border-divider bg-canvas px-5 pb-3 md:hidden"
      >
        {words.links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => setMenuOpen(false)}
            className="flex min-h-12 items-center border-b border-divider text-base text-text-2 hover:text-text"
          >
            {link.label}
          </Link>
        ))}
        {!signedIn && (
          <Link
            href="/sign-in"
            onClick={() => setMenuOpen(false)}
            className="flex min-h-12 items-center border-b border-divider text-base text-text-2 hover:text-text sm:hidden"
          >
            {words.signIn}
          </Link>
        )}
        {!language && (
          <Link
            href={words.other.href}
            lang={words.other.lang}
            onClick={() => setMenuOpen(false)}
            className="flex min-h-12 items-center text-base text-text-2 hover:text-text"
          >
            {words.other.label}
          </Link>
        )}
      </nav>
    </header>
  );
}

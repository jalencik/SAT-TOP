"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/app/ThemeToggle";
import { MountainMark } from "@/components/landing/MountainMark";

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
const LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#results", label: "Results" },
  { href: "/#mocks", label: "Mocks" },
  { href: "/#courses", label: "Pricing" },
];

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // IS THERE A PHOTOGRAPH BEHIND THIS BAR? Only on "/" - the summit hero is
  // the homepage's alone. Everywhere else the bar sits on the plain canvas.
  //
  // This used to be assumed rather than asked, and the bar forced
  // data-theme="dark" on itself unconditionally. Over the hero that is right:
  // the photograph is dark whatever theme the student picked, so the wordmark
  // and links have to be light. On the other 31 pages it meant dark-theme text
  // on the light canvas, and a light-mode student saw the SAT TOP wordmark and
  // every link in the bar disappear into the background.
  //
  // Derived from the route rather than taken as a prop on purpose. A prop puts
  // the answer at five call sites, and a public page added next month gets it
  // wrong by omission - which is exactly how this shipped. The component knows
  // its own route; that is one place to look when it breaks.
  const onHero = pathname === "/";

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

  // "solid" means both things at once: an opaque bar, and no forced palette.
  // The two always travel together - the dark override exists only to survive
  // the photograph, and there is no photograph behind a solid bar.
  const solid = !onHero || scrolled || menuOpen;

  return (
    <header
      data-theme={solid ? undefined : "dark"}
      className={`sticky top-0 z-50 ${
        solid ? "border-b border-divider bg-canvas" : "border-b border-transparent bg-transparent"
      }`}
    >
      {/* First focusable thing in the document, exactly as in the signed-in
          shell, and styled the same: invisible until focused, then a real
          44px-tall target in the top-left corner, which is where every
          browser's skip-link convention puts it. See skipToContent above for
          why this is a button rather than an anchor. */}
      <button
        type="button"
        onClick={skipToContent}
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:flex focus-visible:min-h-11 focus-visible:items-center focus-visible:rounded-[2px] focus-visible:bg-blue-button focus-visible:px-4 focus-visible:text-sm focus-visible:font-medium focus-visible:text-on-accent"
      >
        Skip to content
      </button>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        {/* THE ONE SHRINKABLE THING IN THIS ROW, which is what stops the bar
            overflowing a 320px phone.
            Everything else here has a floor it cannot go below - 44px for
            each of the three controls on the right, 36px for the mark - so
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
          className="flex min-h-11 min-w-0 items-center gap-2"
          aria-label="SAT TOP home"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-divider bg-surface">
            <MountainMark className="h-5 w-5 text-text" />
          </span>
          {/* MEASURED, not estimated - the previous sum here was done for the
              wrong question. It budgeted what fits at 320px in order to pick
              where to HIDE the wordmark, and never checked that the wordmark
              FITS at the width where it is shown. It did not. On a 375px
              iPhone, live on 2026-09-06:

                span clientWidth 76.4px, scrollWidth 80px  ->  "SAT T..."

              The brand name rendered clipped, with an ellipsis, on the single
              most important screen in the product.

              The real arithmetic, all figures read off the live page:
                375.2  the row
                -32    px-4, both sides
                -200.8 the right-hand group, which is shrink-0 and cannot give:
                       44 ThemeToggle + 4 + 104.8 "Start free" + 4 + 44 burger
                -8     gap to that group (was 12; gap-2 below sm now)
                =126.4 left for the mark and the wordmark
                -36    the h-9 w-9 mark
                -8     gap to the wordmark (was 10)
                =80.0  for a wordmark that needs 80.0

              Measured after the change, not predicted: the wordmark sits at its
              natural 80px, unclipped, with 10.7px of the row still free. (My
              first attempt at this freed only the two gaps and left 2.7px,
              which is not headroom - it is luck. The CTA dropping to px-3
              below sm is what bought the rest; it stays 104.8x44, so the
              44px rule is untouched.) The reveal moves to min-[375px] to
              match: below that the mark stands alone, which is the fallback
              this component already had, and is strictly better than showing
              a brand name cut in half.
              strictly better than showing a brand name cut in half.

              truncate stays as the belt to those braces. It is not what
              failed here; it did exactly its job, which is to clip rather
              than shove the hamburger off the screen if a font ever swaps
              wider. The bug was that it was load-bearing at 375px instead of
              being the last resort it was written to be. */}
          <span className="hidden truncate font-heading text-base font-semibold tracking-tight text-text min-[375px]:block">
            SAT <span className="text-yellow">TOP</span>
          </span>
        </Link>

        {/* Named, because it is a landmark. A screen reader lists this bar as
            "navigation" and the footer as "navigation" and the mobile sheet
            as "navigation"; without a name the student picks between three
            identical entries. Sidebar.tsx already labels the app's own. */}
        <nav aria-label="Main" className="ml-6 hidden flex-1 items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="flex min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:text-text"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* shrink-0 on the group, for the same reason the logo above gives it
            up: these are the controls with a 44px floor, so shrinking them is
            never the right answer - the brand text is. */}
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
          <ThemeToggle className="min-w-11 justify-center px-2 text-text-2 hover:text-text" />

          <Link
            href="/sign-in"
            className="hidden min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:text-text sm:flex"
          >
            Log in
          </Link>

          {/* Blue, not the spec's yellow. Yellow is the summit on this page,
              and CLAUDE.md caps it at twice per screen - the hero spends both
              (the headline mark and the primary CTA). A yellow bar button
              would be a third, sitting directly above the one it duplicates. */}
          <Link
            href="/sign-in"
            className="flex min-h-11 items-center gap-1.5 rounded-[2px] bg-blue-button px-3 text-sm sm:px-4 font-semibold text-on-accent transition-[filter] hover:brightness-110"
          >
            Start free
            <span aria-hidden>&rarr;</span>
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
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] text-text-2 hover:text-text md:hidden"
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
        className="border-t border-divider bg-canvas px-4 pb-3 md:hidden"
      >
        {LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => setMenuOpen(false)}
            className="flex min-h-12 items-center border-b border-divider text-base text-text-2 last:border-b-0 hover:text-text"
          >
            {link.label}
          </Link>
        ))}
        <Link
          href="/sign-in"
          onClick={() => setMenuOpen(false)}
          className="flex min-h-12 items-center text-base text-text-2 hover:text-text sm:hidden"
        >
          Log in
        </Link>
      </nav>
    </header>
  );
}

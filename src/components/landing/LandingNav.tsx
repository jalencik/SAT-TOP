"use client";

import { useEffect, useState } from "react";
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
  useEffect(() => {
    if (!menuOpen) return;
    function onResize() {
      if (window.innerWidth >= 768) setMenuOpen(false);
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [menuOpen]);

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
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex min-h-11 shrink-0 items-center gap-2.5"
          aria-label="SAT TOP home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-divider bg-surface">
            <MountainMark className="h-5 w-5 text-text" />
          </span>
          <span className="font-heading text-base font-semibold tracking-tight text-text">
            SAT <span className="text-yellow">TOP</span>
          </span>
        </Link>

        <nav className="ml-6 hidden flex-1 items-center gap-1 md:flex">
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

        <div className="ml-auto flex items-center gap-1 md:ml-0">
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
            className="flex min-h-11 items-center gap-1.5 rounded-[2px] bg-blue-button px-4 text-sm font-semibold text-on-accent transition-[filter] hover:brightness-110"
          >
            Start free
            <span aria-hidden>&rarr;</span>
          </Link>

          {/* shrink-0 is load-bearing, not decoration. h-11 w-11 asks for
              44x44, but this button is a flex child in a row that runs out of
              room at 375px, so flex was compressing it to 41px wide - under the
              44x44 minimum, on the only navigation control a phone gets. */}
          <button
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

      {menuOpen && (
        <nav
          id="landing-menu"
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
      )}
    </header>
  );
}

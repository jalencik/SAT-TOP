"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/app/ThemeToggle";
import { MountainMark } from "@/components/landing/MountainMark";

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#results", label: "Results" },
  { href: "#mocks", label: "Mocks" },
  { href: "#courses", label: "Pricing" },
];

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // At the top of the page the bar floats over the summit photograph, so it
  // stays transparent and forces the dark palette on itself. Past the fold it
  // becomes a solid bar in whichever theme the student chose. Listener is
  // passive and rAF-coalesced - this runs on mid-range Android phones.
  useEffect(() => {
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
  }, []);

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

  const solid = scrolled || menuOpen;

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
            <a
              key={link.href}
              href={link.href}
              className="flex min-h-11 items-center rounded-[2px] px-3 text-sm text-text-2 transition-colors hover:text-text"
            >
              {link.label}
            </a>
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
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="flex min-h-12 items-center border-b border-divider text-base text-text-2 last:border-b-0 hover:text-text"
            >
              {link.label}
            </a>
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

"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { looksSignedIn } from "@/lib/signed-in-hint";
import { LinkArrow } from "@/components/landing/LinkArrow";


// THE ONE YELLOW BUTTON, at the foot of the mountain and on its summit.
// A student who is signed in already goes straight to Home, not through the
// sign-in page and back (Dec 26 audit, F-128).
export function StartLink({ href = "/sign-in", children }: { href?: string; children: ReactNode }) {
  const [to, setTo] = useState(href);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (href === "/sign-in" && looksSignedIn()) setTo("/app");
  }, [href]);
  return (
    <Link
      href={to}
      className="group flex min-h-14 items-center justify-between gap-6 rounded-card bg-sun px-5 py-3 text-lg leading-snug font-semibold text-on-sun shadow-[0_6px_20px_-8px_rgb(0_0_0/0.45)] transition-[filter,box-shadow] duration-200 hover:shadow-[0_10px_28px_-10px_rgb(0_0_0/0.55)] hover:brightness-105 sm:justify-center"
    >
      {children}
      <LinkArrow />
    </Link>
  );
}

import type { ReactNode } from "react";
import Link from "next/link";
import { LinkArrow } from "@/components/landing/LinkArrow";

// The second way on, beside the yellow button: a line of words, not another button.
export const BESIDE_START =
  "flex min-h-11 items-center justify-center px-2 font-medium underline underline-offset-4 hover:text-sky-ink-2";

// THE ONE YELLOW BUTTON, at the foot of the mountain and on its summit.
export function StartLink({ href = "/sign-in", children }: { href?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group flex min-h-14 items-center justify-between gap-6 rounded-card bg-sun px-5 py-3 text-lg leading-snug font-semibold text-on-sun shadow-[0_6px_20px_-8px_rgb(0_0_0/0.45)] transition-[filter,box-shadow] duration-200 hover:shadow-[0_10px_28px_-10px_rgb(0_0_0/0.55)] hover:brightness-105 sm:justify-center"
    >
      {children}
      <LinkArrow />
    </Link>
  );
}

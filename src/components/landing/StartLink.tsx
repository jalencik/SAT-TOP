import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/app/icons";

// The second way on, beside the yellow button: a line of words, not another button.
export const BESIDE_START =
  "flex min-h-11 items-center justify-center px-2 font-medium underline underline-offset-4 hover:text-sky-ink-2";

// THE ONE YELLOW BUTTON, at the foot of the mountain and on its summit.
export function StartLink({ href = "/sign-in", children }: { href?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-14 items-center justify-between gap-6 rounded-card bg-sun px-5 py-3 text-lg leading-snug font-semibold text-on-sun hover:brightness-105 sm:justify-center"
    >
      {children}
      <ArrowRightIcon className="h-[1.375rem] w-[1.375rem] shrink-0" strokeWidth={2} />
    </Link>
  );
}

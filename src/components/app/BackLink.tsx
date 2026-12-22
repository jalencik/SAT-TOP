import Link from "next/link";
import { ArrowLeftIcon } from "@/components/app/icons";

// One small "go back to where this screen was opened from" link, meant for
// the top of every drill-down page - an individual message thread, a course
// detail page, a past-paper section, an admin sub-page, and so on.
// Changes.pdf item 20, verbatim: "none of them here has Back buttons, you're
// going to create one, make it as professional as possible with an elegant
// design."
//
// Several pages (src/app/app/saved, src/app/app/mistakes, src/app/terms,
// src/app/privacy, src/app/dmca) had already independently invented the same
// "← Back" text link; several others (course detail, a message thread, the
// past-paper runner, the admin vocabulary placeholder) had a near-identical
// one that was missing the 44px tap target CLAUDE.md requires. This
// centralises the pattern all of them were reaching for instead of adding a
// sixth slightly-different version, and bakes the tap target in once.
//
// -mx-2/px-2: the padding exists only to grow the tap target, not to indent
// the label - the negative margin cancels its visual offset so "← Back"
// still lines up flush with the heading it sits above.
export function BackLink({
  href,
  label = "Back",
  className = "",
}: {
  href: string;
  label?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`-mx-2 inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm text-text-2 transition-colors hover:text-text ${className}`}
    >
      <ArrowLeftIcon className="h-4 w-4" />
      {label}
    </Link>
  );
}

"use client";

import Link, { useLinkStatus } from "next/link";

// RESUME ON THE MOCKS LIST: A PLAIN LINK THAT STILL ANSWERS THE TAP.
//
// Resume is a link straight to the attempt rather than the server action -
// see resumeHref in src/app/app/mocks/page.tsx for why. A link gives no
// feedback of its own, though. The attempt's loading screen paints at once
// only when its prefetch has already arrived, and on slow mobile data a tap
// can land before it has. Until the server answered, the button looked exactly
// as it did before the tap, and a student who sees nothing taps again. The
// server-action button it replaced said "Resuming…" the instant it was
// pressed; this says the same.
//
// The page passes every class, as it does for StartMockButton, so the card
// keeps one place where its button's look is decided.
export function ResumeLink({
  href,
  label,
  pendingLabel,
  ariaLabel,
  className,
}: {
  href: string;
  label: string;
  pendingLabel: string;
  ariaLabel: string;
  className: string;
}) {
  return (
    <Link href={href} aria-label={ariaLabel} className={className}>
      <ResumeLabel label={label} pendingLabel={pendingLabel} />
    </Link>
  );
}

// useLinkStatus reads the pending state a <Link> hands to its OWN children,
// so it has to be called in a component rendered inside the Link. Called in
// ResumeLink above, outside it, the hook would read the idle default and
// never turn true. Same pattern as the sidebar's and bottom bar's PendingBar.
function ResumeLabel({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useLinkStatus();
  return <>{pending ? pendingLabel : label}</>;
}

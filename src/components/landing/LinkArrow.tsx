"use client";

import { useLinkStatus } from "next/link";
import { ArrowRightIcon } from "@/components/app/icons";

// THE ARROW ON THE YELLOW BUTTON ANSWERS THE PRESS (Dec 26, the owner: "there
// is a wait when you tap on that start here button"). The sign-in page is
// drawn on the server for each visitor, so on mobile data there is a moment
// between the tap and the page. In that moment the arrow becomes a turning
// ring, so the button never looks as if it was not pressed. useLinkStatus
// only works inside the <Link>, which is why this is its own component.
export function LinkArrow() {
  const { pending } = useLinkStatus();
  if (pending) {
    return (
      <span aria-hidden="true" className="h-[1.375rem] w-[1.375rem] shrink-0 animate-spin rounded-full border-[2.5px] border-current border-r-transparent" />
    );
  }
  return <ArrowRightIcon className="h-[1.375rem] w-[1.375rem] shrink-0 transition-transform duration-200 group-hover:translate-x-1" strokeWidth={2} />;
}

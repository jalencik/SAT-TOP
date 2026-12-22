import type { Metadata } from "next";
import Link from "next/link";
import { OffPath, OTHER_WAY, WAY_ON } from "@/components/climb/OffPath";

// A PAGE MISSING INSIDE THE APP: a chapter that was taken down, a mock that
// belongs to somebody else, an old bookmark. The menu stays, because the student
// is still in the app. Without this file the public 404 page took over the whole
// screen and offered a signed-in student to sign in.
export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default function AppNotFound() {
  return (
    <OffPath
      title="This page is not here"
      actions={
        <>
          <Link href="/app" className={WAY_ON}>
            Go to Home
          </Link>
          <Link href="/app/question-bank" className={OTHER_WAY}>
            Question Bank
          </Link>
        </>
      }
    >
      <p>The link may be old, or what was here has been taken down. Your answers and results are safe.</p>
    </OffPath>
  );
}

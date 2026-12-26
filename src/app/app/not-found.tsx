import type { Metadata } from "next";
import Link from "next/link";
import { OffPath, OTHER_WAY, WAY_ON } from "@/components/climb/OffPath";
import { getT } from "@/lib/i18n/server";

// A PAGE MISSING INSIDE THE APP: a chapter that was taken down, a mock that
// belongs to somebody else, an old bookmark. The menu stays, because the student
// is still in the app. Without this file the public 404 page took over the whole
// screen and offered a signed-in student to sign in.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Page not found"),
    robots: { index: false, follow: false },
  };
}

export default async function AppNotFound() {
  const t = await getT();
  return (
    <OffPath
      title={t("This page is not here")}
      actions={
        <>
          <Link href="/app" className={WAY_ON}>
            {t("Go to Home")}
          </Link>
          <Link href="/app/question-bank" className={OTHER_WAY}>
            {t("Question Bank")}
          </Link>
        </>
      }
    >
      <p>{t("The link may be old, or what was here has been taken down. Your answers and results are safe.")}</p>
    </OffPath>
  );
}

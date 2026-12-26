"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon } from "@/components/app/icons";
import { getActiveSession, type ResumableRun } from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { useT } from "@/lib/i18n/client";

// THE OPEN SET, READ AGAIN EACH TIME THE SECTION PAGE IS SHOWN.
//
// The section tiles prefetch this page in full, and Next keeps a full prefetch
// for up to five minutes without asking the server again. So a student who
// started a set, answered three questions and pressed Exit came back to the
// copy from before the set: no "Resume", and Start then ended the set. After
// finishing, the same old copy offered to resume the finished one.
//
// The page still draws the card from its own read, so it is instant, and this
// asks the server once more when the page is shown and draws what it says. A
// failed read keeps what the page had.
export function ActiveRunCard({ section, initial }: { section: Section; initial: ResumableRun | null }) {
  const t = useT();
  const [run, setRun] = useState(initial);
  useEffect(() => {
    let cancelled = false;
    getActiveSession(section)
      .then((fresh) => {
        if (!cancelled) setRun(fresh);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [section]);

  if (!run) return null;
  return (
    <Link
      href={run.href}
      className="mt-4 flex min-h-[3.625rem] items-center justify-between gap-3 rounded-card bg-lift px-4 py-2.5 hover:brightness-110"
    >
      <span className="flex flex-col">
        <span className="font-medium text-text">
          {t("Resume question {position} of {total}", { position: run.position, total: run.total })}
        </span>
        <span className="text-sm text-text-2">{t("Starting below ends this set")}</span>
      </span>
      <ArrowRightIcon className="shrink-0 text-text-2" />
    </Link>
  );
}

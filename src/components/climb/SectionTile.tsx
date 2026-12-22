import type { ReactNode } from "react";
import Link from "next/link";
import { BookIcon } from "@/components/app/icons";

// THE TWO SECTIONS, as the two solid tiles that lead to them. Home and the
// Question Bank both open on them.

export const SECTION_LABEL = { math: "Math", rw: "Reading & Writing" } as const;

const TILE = { math: "bg-math", rw: "bg-rw" } as const;

function CurveIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 4v16h16M7 17c5 0 4-9 11-9" />
    </svg>
  );
}

export function SectionTile({
  section,
  note,
  prefetch,
}: {
  section: "math" | "rw";
  // The line under the name: how much is done, or how much there is.
  note: ReactNode;
  prefetch?: boolean;
}) {
  return (
    <Link
      href={`/app/question-bank/${section}`}
      prefetch={prefetch}
      className={`flex min-h-28 flex-col justify-between gap-2 rounded-card p-3.5 text-on-tile hover:brightness-105 @min-[46rem]:min-h-[8.625rem] @min-[46rem]:p-5 ${TILE[section]}`}
    >
      {section === "math" ? <CurveIcon /> : <BookIcon width={24} height={24} />}
      <div className="flex flex-col">
        <span className="leading-snug font-semibold @min-[46rem]:text-lg">{SECTION_LABEL[section]}</span>
        <span className="text-sm">{note}</span>
      </div>
    </Link>
  );
}

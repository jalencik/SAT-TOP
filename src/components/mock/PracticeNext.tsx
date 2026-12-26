"use client";

import Link from "next/link";
import { ChevronRightIcon } from "@/components/app/icons";
import type { SkillToPractice } from "@/lib/mock-review-grade";
import { useT } from "@/lib/i18n/client";

// WHAT TO DO ABOUT IT. Under the results of a mock and on its score details:
// the skills that cost the most questions, each one tap from ten questions on
// that skill alone.
//
// `null` is "still on its way" and draws the same three rows empty, so nothing
// moves when they arrive. An empty list draws nothing at all: no mistakes, or
// the list could not be read, and a results page is not the place to say so.
const QUESTIONS = 10;

function practiceHref({ section, skill }: SkillToPractice): string {
  return `/app/question-bank/${section}/practice?${new URLSearchParams({ skills: skill, len: String(QUESTIONS) })}`;
}

export function PracticeNext({ skills, className = "" }: { skills: SkillToPractice[] | null; className?: string }) {
  const t = useT();
  if (skills?.length === 0) return null;
  return (
    <section aria-labelledby="practice-next" aria-busy={skills === null} className={className}>
      <h2 id="practice-next" className="font-heading text-lg font-semibold text-text">
        {t("Practice these next")}
      </h2>
      <p className="mt-1 text-sm text-text-2">
        {t("They cost you the most questions. Each one opens a set of {n}.", { n: QUESTIONS })}
      </p>
      <ul className="mt-3 divide-y divide-divider overflow-hidden rounded-card bg-surface">
        {skills === null
          ? [0, 1, 2].map((i) => (
              <li key={i} className="flex min-h-[4.25rem] items-center px-4">
                <span className="h-4 w-2/3 rounded-chip bg-lift" />
              </li>
            ))
          : skills.map((s) => (
              <li key={`${s.section} ${s.skill}`}>
                <Link
                  href={practiceHref(s)}
                  className="flex min-h-[4.25rem] items-center justify-between gap-3 px-4 py-3 hover:bg-lift"
                >
                  <span className="min-w-0">
                    <span className="block text-base text-text">{s.skill}</span>
                    <span className="block text-sm text-text-2">
                      {t("{missed} of {total} missed", { missed: s.missed, total: s.total })}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-base font-medium text-blue">
                    {t("Practice")}
                    <ChevronRightIcon className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            ))}
      </ul>
    </section>
  );
}

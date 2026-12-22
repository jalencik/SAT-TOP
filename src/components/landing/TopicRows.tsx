import Link from "next/link";
import { ChevronRightIcon } from "@/components/app/icons";
import type { SatTopic } from "@/lib/sat-topics";

// SAT TOPICS, ONE UNDER ANOTHER, each a link to its own page. The Uzbek name is
// for reading; the English one under it is what stands on the score report and
// what a student types into Google. The number is counted in the bank.
//
// The rows bring no card of their own: put them in one.
export function TopicRows({ topics }: { topics: SatTopic[] }) {
  return (
    <ul>
      {topics.map((topic) => (
        <li key={topic.slug} className="border-t border-divider first:border-t-0">
          <Link
            href={`/sat-mavzulari/${topic.slug}`}
            className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-lift sm:px-5"
          >
            <span className="min-w-0 flex-1">
              <span className="block leading-snug text-text">{topic.title}</span>
              <span lang="en" className="mt-0.5 block text-sm leading-snug text-text-2">
                {topic.skill}
              </span>
            </span>
            <span className="shrink-0 text-text-2">{topic.total}</span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-text-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

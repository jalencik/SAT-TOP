import Link from "next/link";
import type { QuestionListItem } from "@/lib/practice-session";
import { QuestionChips } from "@/components/practice/QuestionChips";

export function QuestionListCard({
  item,
  href,
  showMissedCount = false,
}: {
  item: QuestionListItem;
  href: string;
  showMissedCount?: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-4 transition-colors hover:border-blue"
    >
      <QuestionChips
        section={item.section}
        domain={item.domain}
        skill={item.skill}
        difficulty={item.difficulty}
        missedCount={showMissedCount ? item.wrongCount : undefined}
      />
      {/* Words and formulas written by src/lib/question-card-text.ts from the
          question itself, the same trusted text the question screen draws. */}
      <p className="text-sm leading-relaxed text-text" dangerouslySetInnerHTML={{ __html: item.cardHtml }} />
    </Link>
  );
}

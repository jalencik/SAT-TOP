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
      className="flex flex-col gap-2.5 rounded-card bg-surface p-4 hover:bg-lift"
    >
      {/* No domain: the heading this card stands under is the domain. */}
      <QuestionChips
        section={item.section}
        skill={item.skill}
        difficulty={item.difficulty}
        missedCount={showMissedCount ? item.wrongCount : undefined}
      />
      {/* Words and formulas written by src/lib/question-card-text.ts from the
          question itself, the same trusted text the question screen draws. */}
      <p className="leading-relaxed text-text" dangerouslySetInnerHTML={{ __html: item.cardHtml }} />
    </Link>
  );
}

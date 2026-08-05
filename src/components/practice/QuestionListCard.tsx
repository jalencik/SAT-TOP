import Link from "next/link";
import type { QuestionListItem } from "@/lib/practice-session";

const SECTION_LABEL: Record<QuestionListItem["section"], string> = {
  math: "Math",
  rw: "Reading & Writing",
};

const DIFFICULTY_LABEL: Record<QuestionListItem["difficulty"], string> = {
  E: "Easy",
  M: "Medium",
  H: "Hard",
};

export function QuestionListCard({
  item,
  href,
}: {
  item: QuestionListItem;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-2 rounded-[2px] border border-divider bg-surface p-4 hover:border-blue"
    >
      <div className="flex items-center gap-2 text-xs text-text-3">
        <span className="rounded-[2px] border border-divider px-1.5 py-0.5">{SECTION_LABEL[item.section]}</span>
        <span>{item.domain}</span>
        <span>·</span>
        <span>{item.skill}</span>
        <span className="ml-auto">{DIFFICULTY_LABEL[item.difficulty]}</span>
      </div>
      <p className="text-sm text-text">{item.preview}</p>
    </Link>
  );
}

import { notFound } from "next/navigation";
import {
  formatSectionLabel,
  getSectionAttempts,
  getSectionQuestions,
  getSectionNeighbours,
  getSectionWithPaper,
} from "@/lib/past-papers";
import { PastPaperRunner } from "@/components/practice/PastPaperRunner";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";

export default async function PastPaperSectionPage({
  params,
}: {
  params: Promise<{ sectionId: string }>;
}) {
  const { sectionId } = await params;

  const section = await getSectionWithPaper(sectionId);
  if (!section) notFound();

  const questions = await getSectionQuestions(sectionId);
  if (questions.length === 0) notFound();

  const attemptsMap = await getSectionAttempts(questions.map((q) => q.id));
  const initialAttempts: Record<
    string,
    { selectedChoice: string | null; isCorrect: boolean | null; revealed: boolean }
  > = {};
  let firstUnanswered = -1;
  questions.forEach((q, i) => {
    const a = attemptsMap.get(q.id);
    initialAttempts[q.id] = {
      selectedChoice: a?.selectedChoice ?? null,
      isCorrect: a?.isCorrect ?? null,
      // Whether the student pressed Check. Without it, resume cannot tell a
      // pick from a Check and gives the answer away. See migration
      // 20260907120000.
      revealed: a?.revealed ?? false,
    };
    if (firstUnanswered === -1 && a?.selectedChoice == null) firstUnanswered = i;
  });
  const initialIndex = firstUnanswered === -1 ? 0 : firstUnanswered;
  const backHref = `/app/past-papers?subject=${section.section}`;
  // The other passages in this same booklet, so finishing one leads to the
  // next instead of back to a catalogue. See getSectionNeighbours.
  const neighbours = await getSectionNeighbours(section);

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto mt-4 w-full max-w-2xl px-4">
        <div className="rounded-[2px] border border-yellow/40 bg-yellow/10 p-3 text-sm text-text">
          Paper SAT, 2017–2020 format. Useful for content practice. The section
          timing and passage length differ from the digital exam you&apos;ll sit.
        </div>
        <h1 className="font-heading mt-3 text-xl text-text">{formatSectionLabel(section)}</h1>
      </div>

      <PastPaperRunner
        sectionKind={section.section}
        questions={questions}
        initialAttempts={initialAttempts}
        initialIndex={initialIndex}
        backHref={backHref}
        backLabel="Past Papers"
        previousSection={neighbours.previous}
        nextSection={neighbours.next}
        otherSubject={neighbours.otherSubject}
        sectionPosition={neighbours.position}
        sectionTotal={neighbours.total}
      />

      <div className="mx-auto w-full max-w-2xl px-4 pb-6">
        <TrademarkNotice />
      </div>
    </div>
  );
}

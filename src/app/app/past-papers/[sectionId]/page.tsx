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
  // BY SUBJECT, not by section. section is 'rw' for both Reading and Writing,
  // so a student leaving a Writing passage was sent back to the Reading tab -
  // the one place on the catalogue where their passage is not listed.
  const backHref = `/app/past-papers?subject=${section.subject}`;
  // The other passages in this same booklet, so finishing one leads to the
  // next instead of back to a catalogue. See getSectionNeighbours.
  const neighbours = await getSectionNeighbours(section);

  return (
    <div className="flex flex-1 flex-col">
      {/* The disclosure and the heading are rendered BY the runner, not here.
          The runner enters paper mode on mount - `fixed inset-0 z-50` - so
          anything drawn around it is covered before the student sees it, and
          SAT-TOP-BUILD-SPEC-v2.md section D requires the disclosure to be
          visible on every past-paper screen. */}
      <PastPaperRunner
        sectionKind={section.section}
        subject={section.subject}
        sectionLabel={formatSectionLabel(section)}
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

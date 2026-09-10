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

  // SEVEN SERIAL ROUND TRIPS BECAME THREE LAYERS.
  //
  // This screen used to wait for the section, THEN its questions, THEN the
  // student's attempts, THEN the neighbouring passages - and getSectionWithPaper
  // was itself three trips and getSectionNeighbours two, none of them waiting
  // on anything. That is the lag the owner reported next door on the catalogue
  // ("turning between math and reading ... taking sooo much fucking time"), on
  // the screen a student then sits on for 35-65 minutes.
  //
  // The dependency graph, established before parallelising anything - a read
  // fired with a stale or missing id would be far worse than a slow page:
  //
  //   sectionId                     from params, before any read
  //     |-- getSectionWithPaper     needs sectionId only  ->  layer 1
  //     |-- getSectionQuestions     needs sectionId only  ->  layer 1
  //   section        (layer 1's result)
  //     `-- getSectionNeighbours    needs section only    ->  layer 2
  //   questions      (layer 1's result)
  //     `-- getSectionAttempts      needs the ids only    ->  layer 2
  //
  // getSectionQuestions never needed the section row and getSectionNeighbours
  // never needed the questions; they were sequential only because they were
  // written in that order. All four are pure reads of four different tables -
  // the test src/lib/past-papers.ts applies to its own Promise.all above.
  const [section, questions] = await Promise.all([
    getSectionWithPaper(sectionId),
    getSectionQuestions(sectionId),
  ]);
  if (!section) notFound();
  if (questions.length === 0) notFound();

  // Layer 2, and note the ordering that is NOT an optimisation: the only
  // user-scoped read on this route (getSectionAttempts, filtered by the
  // signed-in id inside past-papers.ts) sits BEHIND the notFound() guards
  // above, never alongside them. Same rule ROLE-05 pins for the admin
  // overview - a guard must not race the reads it gates.
  const [attemptsMap, neighbours] = await Promise.all([
    getSectionAttempts(questions.map((q) => q.id)),
    // The other passages in this same booklet, so finishing one leads to the
    // next instead of back to a catalogue. See getSectionNeighbours.
    getSectionNeighbours(section),
  ]);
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

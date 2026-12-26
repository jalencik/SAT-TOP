import { notFound } from "next/navigation";
import {
  getSectionAttempts,
  getSectionQuestions,
  getSectionNeighbours,
  getSectionSatTopExplanations,
  getSectionWithPaper,
} from "@/lib/past-papers";
import { PastPaperRunner } from "@/components/practice/PastPaperRunner";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Past paper") };
}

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

  const questionIds = questions.map((q) => q.id);

  // LAYER 2 IS THREE READS WIDE, AND STILL ONE WAIT.
  //
  // past_paper_explanations is keyed on question_id, so SAT TOP's own
  // explanations need the ids and nothing else - precisely what this layer
  // already holds. Fired here, it is in flight beside the two reads below and
  // the page waits once for all three; fired after them it would be a fourth
  // serial round trip on a screen that was cut from seven to three this
  // morning.
  //
  // Kept out of the Promise.all below rather than added to it, for two
  // reasons that are both about not weakening something: that statement's
  // exact shape is what tests/student-route-reads.test.ts pins as the guard
  // against sliding back to seven round trips, and an additive explanation
  // layer is no reason to loosen that guard. And a rejection here could not
  // take the other two down with it even if getSectionSatTopExplanations
  // could reject, which it cannot - it returns an empty map on failure,
  // because a missing SAT TOP row is the ordinary case and must never cost a
  // student the screen they sit on for 35-65 minutes.
  const satTopRead = getSectionSatTopExplanations(questionIds);

  // And note the ordering that is NOT an optimisation: the only user-scoped
  // read on this route (getSectionAttempts, filtered by the signed-in id
  // inside past-papers.ts) sits BEHIND the notFound() guards above, never
  // alongside them. Same rule ROLE-05 pins for the admin overview - a guard
  // must not race the reads it gates.
  const [attemptsMap, neighbours] = await Promise.all([
    getSectionAttempts(questionIds),
    // The other passages in this same booklet, so finishing one leads to the
    // next instead of back to a catalogue. See getSectionNeighbours.
    getSectionNeighbours(section),
  ]);

  // A plain object rather than the Map the reader returns: this crosses the
  // server/client boundary into PastPaperRunner, and a Map is not part of what
  // React can serialise into the RSC payload.
  const satTopExplanations = Object.fromEntries(await satTopRead);
  const initialAttempts: Record<
    string,
    { selectedChoice: string | null; isCorrect: boolean | null; revealed: boolean; shown: boolean }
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
      shown: a?.shown ?? false,
    };
    if (firstUnanswered === -1 && a?.selectedChoice == null) firstUnanswered = i;
  });
  const initialIndex = firstUnanswered === -1 ? 0 : firstUnanswered;
  // BY SUBJECT, not by section. section is 'rw' for both Reading and Writing,
  // so a student leaving a Writing passage was sent back to the Reading tab -
  // the one place on the catalogue where their passage is not listed.
  const backHref = `/app/past-papers?subject=${section.subject}`;
  const t = await getT();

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
        paperTitle={section.paper.title}
        questions={questions}
        // SAT TOP's own explanations, keyed by question id. Empty for every
        // question that has none, which is all of them until the backfill has
        // run - and an absent one draws nothing at all.
        satTopExplanations={satTopExplanations}
        initialAttempts={initialAttempts}
        initialIndex={initialIndex}
        backHref={backHref}
        backLabel={t("Past Papers")}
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

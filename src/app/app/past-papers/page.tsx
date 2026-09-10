import { listPastPaperSections, type PastPaperSubject } from "@/lib/past-papers";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";
import { PastPapersList } from "@/components/practice/PastPapersList";

export const metadata = { title: "Past Papers" };

type Subject = PastPaperSubject;

// Old links said ?subject=rw, back when 'rw' meant Reading and nothing else.
// Those are in students' history and in any link they have shared, so they
// keep working and land where they always did.
const SUBJECT_FROM_URL: Record<string, Subject> = {
  math: "math",
  reading: "reading",
  writing: "writing",
  rw: "reading",
};

// THE WHOLE CATALOGUE, ONCE, AND THE SUBJECT CHOSEN IN THE BROWSER.
//
// This used to be `listPastPaperSections(activeSubject)`, and that argument was
// the reason tapping a subject tab took a visible moment: every tap was a real
// navigation into this file, and this file went to the database. The catalogue
// is 42 sections and 16 KB, so all of it is fetched once and PastPapersList
// filters it in the browser - see the note above listPastPaperSections().
//
// searchParams is still read, and still matters: it is what a shared link, a
// reload and the "back to the tab I came from" link on a section page all
// depend on. It seeds the tab that opens; after that the browser owns it.
export default async function PastPapersPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string }>;
}) {
  const { subject: rawSubject } = await searchParams;
  const initialSubject: Subject = SUBJECT_FROM_URL[rawSubject ?? ""] ?? "math";
  const sections = await listPastPaperSections();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Past Papers</h1>
      {/* This line used to read "Real paper SAT sittings, 2017-2020 format."
          and the yellow box eight pixels below it opens "Paper SAT, 2017-2020
          format." - the same four words twice, stacked, which made the top of
          the page read as one thing said twice rather than as a heading with
          something underneath it. The disclosure is required verbatim and
          cannot move, so the subtitle is what changed: it now says the thing
          the disclosure does not, which is what a student actually gets when
          they open one.

          "A written explanation", NOT "the official explanation", and the word
          that came out is the important one. Measured against the live database
          on 2026-09-09, the two halves of this bank do not have the same
          provenance:

              Math     174 questions   132 in College Board's own phrasing
                                       ("Choices A, B and C are incorrect
                                       because..."), average 690 characters,
                                       shortest 124, no cross-references.
              Reading  250 questions   1 in that phrasing. The rest are the
                                       source PDF's own third-party analysis,
                                       written by - its words - "an elite of Sat
                                       teachers from the whole world". Average
                                       395 characters, shortest 36, fourteen
                                       under 120, and two that are only a
                                       pointer to another question. One reads,
                                       in full: "Select C, detailed in the
                                       fourth question."

          So the line said something true of the Maths half and false of the
          larger half, on the screen whose whole job is to be believed. Every
          question does have a written explanation and none is empty - that part
          was always true, and it is what the line claims now.

          The question bank is a different matter and keeps its own wording:
          CLAUDE.md's data rules record official rationales for 100% of those
          3,287 questions, and verify-bank checks it.

          "One passage at a time", not "whole sittings": the cards below this
          line are individual PASSAGES within a sitting - "October 2017,
          Reading, 5 passages, 51 questions", then a card per passage - and a
          student opens one passage, not a whole paper. Promising a whole
          sitting and then listing passages is a claim the screen disproves
          two hundred pixels lower. */}
      <p className="mt-1 text-text-2">
        Real printed SAT papers, one passage at a time, every question with a
        written explanation.
      </p>

      {/* SAT-TOP-BUILD-SPEC-v2.md section D: this exact disclosure line has
          to be visible before a student starts, on every past-paper screen. */}
      <div className="mt-4 rounded-[2px] border border-yellow/40 bg-yellow/10 p-3 text-sm text-text">
        Paper SAT, 2017–2020 format. Useful for content practice. The section
        timing and passage length differ from the digital exam you&apos;ll sit.
      </div>

      {/* THE SUBJECT TABS USED TO BE HERE, AND THEY MOVED INTO THE LIST.
          Not a tidy-up: the tabs and the list are now one piece of state. A tab
          that changes what is on screen without going to the server has to live
          beside the thing it filters, and the anchor, the href and the
          aria-current all survived the move - see SubjectTabLabel.tsx. */}
      <PastPapersList sections={sections} initialSubject={initialSubject} />

      {/* THE EMPTY "DIGITAL SAT" PANEL THAT USED TO SIT HERE IS GONE.
          The owner: "remove that bullshit man, about digital SAT, we will add
          this feature later". It was a card explaining, at length, why there
          were no digital papers to show - four paragraphs of apology occupying
          the bottom of a screen whose job is to get a student into a paper.
          Nothing else depended on it; the MountainIcon import it existed to
          hang came out with it. When there are real digital papers to list,
          they get the same card list the papers above use, not a notice. */}

      <TrademarkNotice className="mt-6" />
    </div>
  );
}

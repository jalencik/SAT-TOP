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
    // max-w-6xl, not max-w-3xl. The catalogue is a grid of cards, and at 3xl a
    // desktop showed two narrow columns of them in the middle of a wide, empty
    // screen - the owner's "it's not covering up the whole thing". At 6xl the
    // grid runs to four columns (PastPapersList adds xl:grid-cols-4) and a
    // phone is unchanged, because a phone was never wider than 3xl anyway.
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
      <h1 className="font-heading text-2xl text-text">Past Papers</h1>
      {/* THE SUBTITLE IS GONE, AND WHAT IT LEARNED STAYS WRITTEN DOWN HERE.
          The owner, on this screen: "There's too many things." The subtitle
          was a sentence of description between the heading and the one line
          this page is REQUIRED to carry, and the cards below it already show
          what it described - a sitting, a passage at a time. If a subtitle is
          ever put back, the rest of this note is why it must not call these
          explanations official.

          This line used to read "Real paper SAT sittings, 2017-2020 format."
          and the yellow box eight pixels below it opens "Paper SAT, 2017-2020
          format." - the same four words twice, stacked, which made the top of
          the page read as one thing said twice rather than as a heading with
          something underneath it. The disclosure is required verbatim and
          cannot move, so the subtitle was what changed: it was rewritten to say
          the thing the disclosure does not, which is what a student actually
          gets when they open one.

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
          was always true, and it was all the line claimed at the end.

          The question bank is a different matter and keeps its own wording:
          CLAUDE.md's data rules record official rationales for 100% of those
          3,287 questions, and verify-bank checks it.

          "One passage at a time", not "whole sittings": the cards below this
          heading are individual PASSAGES within a sitting - "October 2017,
          Reading, 5 passages, 51 questions", then a card per passage - and a
          student opens one passage, not a whole paper. Promising a whole
          sitting and then listing passages is a claim the screen disproves
          two hundred pixels lower. */}
      {/* SAT-TOP-BUILD-SPEC-v2.md section D: this exact disclosure line has
          to be visible before a student starts, on every past-paper screen.
          The WORDS are fixed; the box around them was not. It was a filled
          yellow panel - the loudest object on the page, above the papers it
          describes. It is now the same single line the paper surface itself
          uses: a yellow rule down its left edge, small grey text, one of the
          two yellows a screen is allowed. Still read before the first card,
          and no longer shouted. */}
      <p className="mt-2 border-l-2 border-yellow/60 pl-2.5 text-xs leading-5 text-text-2">
        Paper SAT, 2017–2020 format. Useful for content practice. The section
        timing and passage length differ from the digital exam you&apos;ll sit.
      </p>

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

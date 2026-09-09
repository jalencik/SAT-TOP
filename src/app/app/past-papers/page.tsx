import Link from "next/link";
import { listPastPaperSections, type PastPaperSubject } from "@/lib/past-papers";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";
import { MountainIcon } from "@/components/app/icons";
import { PastPapersList } from "@/components/practice/PastPapersList";
import { SubjectTabLabel } from "@/components/practice/SubjectTabLabel";

export const metadata = { title: "Past Papers" };

type Subject = PastPaperSubject;

// THREE TESTS, THREE TABS, IN THE ORDER THE BOOKLET PRINTS THEM.
//
// The paper SAT is four tests in one booklet: Reading, then Writing and
// Language, then the two Math tests, which this app stores as one Math unit.
// Reading and Writing share the database's 'rw' section value, and for a long
// time that was harmless because only Reading had been transcribed. It is not
// harmless now, so the tab a student picks is the SUBJECT column added by
// migration 20260909120000, not the section value.
//
// WHICH IS WHY THE SHARED SectionChip IS STILL NOT USED ON THIS SCREEN.
// That chip (src/components/practice/QuestionChips.tsx) prints "English" for
// 'rw', and for the digital bank it is right to: there, one test really does
// cover reading and writing together, and the same chip labels the Mistakes
// and Saved lists. The paper SAT is not that exam. Its Reading test and its
// Writing and Language test were sat separately, timed separately and keyed
// separately, and collapsing them into one word here would tell a student
// they are one thing when the whole reason this page exists is to show them
// the real papers. One screen, one word for one thing.
const SUBJECTS: { subject: Subject; label: string }[] = [
  { subject: "math", label: "Math" },
  { subject: "reading", label: "Reading" },
  { subject: "writing", label: "Writing" },
];

// Old links said ?subject=rw, back when 'rw' meant Reading and nothing else.
// Those are in students' history and in any link they have shared, so they
// keep working and land where they always did.
const SUBJECT_FROM_URL: Record<string, Subject> = {
  math: "math",
  reading: "reading",
  writing: "writing",
  rw: "reading",
};

const EMPTY_MESSAGE: Record<Subject, string> = {
  math: "No Math past papers yet. Check back soon.",
  reading: "No Reading past papers yet. Check back soon.",
  writing:
    "No Writing and Language past papers yet. Check back soon.",
};

export default async function PastPapersPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string }>;
}) {
  const { subject: rawSubject } = await searchParams;
  const activeSubject: Subject = SUBJECT_FROM_URL[rawSubject ?? ""] ?? "math";
  const sections = await listPastPaperSections(activeSubject);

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

      {/* LINKS THAT NAVIGATE, NOT A TAB WIDGET.
          These declared role="tablist" and role="tab" with aria-selected, and
          controlled no tab panel - there is none on this page; choosing a
          subject loads a new URL. So a screen reader announced "tab, 1 of 2,
          selected", the student pressed Left and Right the way a tab strip has
          taught them to, and nothing happened. Worse, role="tab" overrode the
          anchor: they were never told the thing was a link that would take
          them somewhere. Exactly the promise the answer-choice toggles in
          ExplanationPanel were making before that was fixed the same way.

          nav + ul + li + aria-current="page" is what the Vocabulary sub-nav
          and the sidebar already use for a strip of links that says where you
          are, so this now behaves the way the rest of the app does. The look
          is unchanged - border-b on the strip, border-b-2 in blue under the
          open subject. */}
      <nav aria-label="Subject" className="mt-6 border-b border-divider">
        <ul className="flex gap-2">
          {SUBJECTS.map(({ subject, label }) => {
            const isActive = subject === activeSubject;
            return (
              <li key={subject}>
                <Link
                  href={`/app/past-papers?subject=${subject}`}
                  aria-current={isActive ? "page" : undefined}
                  prefetch
                  className={`relative flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
                    isActive
                      ? "border-blue text-text"
                      : "border-transparent text-text-2 hover:text-text"
                  }`}
                >
                  <SubjectTabLabel label={label} isActive={isActive} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <PastPapersList
        sections={sections}
        emptyMessage={EMPTY_MESSAGE[activeSubject]}
      />

      {/* DIGITAL SAT PAST PAPERS - PRESENT, EMPTY, AND HONEST ABOUT WHY.
          The owner asked for this section. It has no questions in it and it is
          not going to pretend otherwise.
          The reason it is empty is not that the work has not been done. Every
          paper above is a real sitting the College Board printed, sat by real
          students, and afterwards released. The digital SAT is not released
          that way: the tests live inside Bluebook, the College Board publishes
          practice forms rather than the papers students actually sat, and there
          is no equivalent archive to transcribe. So there is nothing legitimate
          to put here yet, and the two things this section will NOT do are
          invent questions and relabel the 2017-2020 papers above as digital -
          they are a different exam, which is exactly what the yellow disclosure
          at the top of this page exists to tell a student.
          It says so on the screen rather than being left out, because a student
          who has only ever sat the digital exam WILL wonder why every paper
          here is from before they were in secondary school. Answering that is
          worth more than a tidier page.
          When a legitimate source exists this block is replaced by the same
          card list the papers above use - the data shape, the runner, the
          scoring and the admin import are all already built and section-kind
          aware. Nothing here needs rewriting for that; it needs questions. */}
      <section aria-labelledby="digital-past-papers" className="mt-8">
        <div className="rounded-[2px] border border-divider bg-surface p-4">
          <div className="flex items-center gap-1.5 text-text-3">
            <MountainIcon className="h-4 w-4 shrink-0 text-yellow" aria-hidden="true" />
            <span className="text-xs font-medium tracking-wide uppercase">Digital SAT</span>
          </div>
          <h2 id="digital-past-papers" className="font-heading mt-2 text-base text-text">
            Digital past papers
          </h2>
          <p className="mt-2 text-sm text-text-2">
            None yet, and not because we have not looked. The papers above were
            printed, sat, and then released by the College Board. The digital
            SAT is not released that way — it is taken inside Bluebook, and what
            gets published is practice material rather than the forms students
            actually sat.
          </p>
          <p className="mt-2 text-sm text-text-2">
            We will not put the papers above in here and call them digital. They
            are a different exam, which is what the note at the top of this page
            is about. The moment there is a real digital paper to add, it will
            appear here.
          </p>
          <p className="mt-3 text-sm text-text-3">
            In the meantime the closest thing to a real digital sitting is a{" "}
            <Link href="/app/mocks" className="text-blue underline underline-offset-2 hover:text-text">
              full-length adaptive mock
            </Link>
            {" "}— same length, same two-module structure, same on-screen tools.
          </p>
        </div>
      </section>

      <TrademarkNotice className="mt-6" />
    </div>
  );
}

import { notFound, redirect } from "next/navigation";
import { QuestionScreen } from "@/components/practice/QuestionScreen";
import { enterBooks, getBook } from "@/lib/books";
import { getChapters, getSolutions, SITTING } from "@/lib/book-questions";
import { readWordChapters } from "@/lib/book-words";
import { mayOpenStop, stopStates } from "@/lib/climb-stops";
import { isStaffRole } from "@/lib/roles";
import { readOpeningQuestion } from "@/lib/opening-question";
import { syncCurrentProfile } from "@/lib/profile";
import { getT } from "@/lib/i18n/server";

// A SITTING OUT OF A BOOK: 25 questions from the printed number in the address
// on, in the book's order. The screen, the saving of answers, Saved and
// Mistakes are the question bank's own; a book adds its numbers and its Uzbek
// solutions.

export async function generateMetadata({ params }: { params: Promise<{ book: string }> }) {
  const [book, t] = await Promise.all([params.then(({ book: id }) => getBook(id)), getT()]);
  return { title: book ? t("Practice: {book}", { book: book.title }) : t("Practice") };
}

export default async function BookPracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ book: string; chapter: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const [{ book: bookId, chapter: slug }, { from }, profile] = await Promise.all([
    params,
    searchParams,
    syncCurrentProfile(),
  ]);
  const [book, open] = await Promise.all([
    getBook(bookId),
    enterBooks(profile.email, profile.role),
  ]);
  if (!book) notFound();
  if (!open) redirect(`/app/materials/${book.id}`);

  const [chapters, wordChapters] = await Promise.all([
    getChapters(book.id, profile.id),
    readWordChapters(book.id),
  ]);
  const chapter = chapters.find((c) => c.slug === slug);
  if (!chapter || chapter.questions.length === 0) notFound();
  // A book of words is climbed one stop at a time, and a finished test goes
  // back up the trail, where the climber walks on to the next stop.
  const climbed = wordChapters.has(chapter.id);
  if (climbed) {
    const states = stopStates(chapters.map((c) => ({ done: c.done, total: c.questions.length })));
    if (!mayOpenStop(states[chapter.position - 1], isStaffRole(profile.role))) redirect(`/app/materials/${book.id}`);
  }

  // A number the chapter does not have opens the chapter at its start.
  const asked = Number(Array.isArray(from) ? from[0] : from);
  const start = Math.max(0, chapter.questions.findIndex((q) => q.number === asked));
  const sitting = chapter.questions.slice(start, start + SITTING);
  const ids = sitting.map((q) => q.questionId);
  const [solutions, initialBundle] = await Promise.all([
    getSolutions(chapter.id, ids, profile.id),
    readOpeningQuestion(ids[0]),
  ]);

  const base = `/app/materials/${book.id}/${chapter.slug}`;
  const after = chapter.questions.slice(start + SITTING, start + 2 * SITTING);
  return (
    // The question bank's screen on the book's paper: data-paper turns every
    // colour under it (globals.css). contents, so this adds no box of its own
    // between the screen and the shell it fills.
    <div data-paper="book" className="contents">
      <QuestionScreen
        // Each sitting starts clean: Continue is this same page at another number.
        key={`${chapter.id}-${sitting[0].number}`}
        questionIds={ids}
        initialBundle={initialBundle}
        returnHref={base}
        book={{
          label: `${book.title} — ${chapter.title}`,
          numbers: sitting.map((q) => q.number),
          solutions,
          next: climbed
            ? { href: `/app/materials/${book.id}?reached=${chapter.slug}`, note: "Up the trail to the next stop" }
            : after.length > 0
              ? {
                  href: `${base}/practice?from=${after[0].number}`,
                  note: `Questions ${after[0].number} to ${after[after.length - 1].number}`,
                }
              : null,
        }}
      />
    </div>
  );
}

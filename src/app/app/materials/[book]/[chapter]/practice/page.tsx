import { notFound, redirect } from "next/navigation";
import { QuestionScreen } from "@/components/practice/QuestionScreen";
import { enterBooks, getBook } from "@/lib/books";
import { getChapters, getSolutions, SITTING } from "@/lib/book-questions";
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

  const chapter = (await getChapters(book.id, profile.id)).find((c) => c.slug === slug);
  if (!chapter || chapter.questions.length === 0) notFound();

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
          next:
            after.length > 0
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

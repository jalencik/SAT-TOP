import "server-only";
import { cache } from "react";
import { isBookOwnId } from "@/lib/book-own-questions";
import { bookSolution, type DrawnSolution } from "@/lib/book-text";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { liveMockIds, questionsOnMocks } from "@/lib/exam-containment";

// WHAT IS INSIDE A BOOK: its chapters, which question stands at which number,
// how far this student has got, and the Uzbek solutions. A number holds a bank
// question or one of the book's own (book-own-questions.ts).
//
// Only the signed-in pages under /app/materials/[book] may import this file, and each of
// them asks enterBooks (src/lib/books.ts) before it reads a solution. Nothing
// here is a server action, so nothing here can be called from a browser.

/** One sitting. The same 25 the question bank deals by default. */
export const SITTING = 25;

export type BookRule = { title: string; text: string };

// "right" and "wrong" are the answer standing now, the same thing the question
// bank's own filters mean by them.
export type ChapterQuestion = { number: number; questionId: string; mark: "right" | "wrong" | null };

export type Chapter = {
  id: string;
  slug: string;
  /** The small line printed above the chapter's number. */
  label: string;
  title: string;
  subtitle: string;
  rules: BookRule[];
  tip: string;
  /** 1 for the first chapter, as the book numbers them. */
  position: number;
  questions: ChapterQuestion[];
  done: number;
  right: number;
  /** The first question not answered yet; null when the chapter is finished. */
  next: number | null;
};

type ChapterRow = {
  id: string;
  slug: string;
  label: string;
  title: string;
  subtitle: string;
  rules: BookRule[];
  tip: string;
  book_questions: { number: number; question_id: string }[];
};

const readChapters = cache(async function readChapters(bookId: string): Promise<ChapterRow[]> {
  const { data, error } = await createServerSupabaseClient()
    .from("book_chapters")
    .select("id, slug, label, title, subtitle, rules, tip, book_questions(number, question_id, own_id)")
    .eq("book_id", bookId)
    .order("sort_order", { ascending: true })
    .order("number", { ascending: true, referencedTable: "book_questions" });
  if (error) throw error;
  type Stored = Omit<ChapterRow, "book_questions"> & {
    book_questions: { number: number; question_id: string | null; own_id: string | null }[];
  };
  return (data as unknown as Stored[]).map((chapter) => ({
    ...chapter,
    // One of the two is always there: the table has a rule for it.
    book_questions: chapter.book_questions.map((q) => ({ number: q.number, question_id: (q.question_id ?? q.own_id)! })),
  }));
});

/** The contents page for somebody the book is closed to: names and counts only. */
export async function getContents(
  bookId: string
): Promise<{ title: string; subtitle: string; questions: number }[]> {
  return (await readChapters(bookId)).map((c) => ({
    title: c.title,
    subtitle: c.subtitle,
    questions: c.book_questions.length,
  }));
}

/** Every chapter of a book with this student's own progress through it. */
export async function getChapters(bookId: string, userId: string): Promise<Chapter[]> {
  const supabase = createServerSupabaseClient();
  type Answer = { question_id: string; is_correct: boolean | null };
  const [rows, answers, ownAnswers, liveMocks] = await Promise.all([
    readChapters(bookId),
    // This student's answers to this book's questions, in one trip. Joined
    // through the question instead of asking for 538 ids, which is a longer
    // address than the database accepts. !inner is what makes the last filter
    // apply to the rows themselves.
    fetchAllRows<Answer>((from, to) =>
      supabase
        .from("question_attempts")
        .select(
          "question_id, is_correct, questions!inner(book_questions!inner(book_chapters!inner(book_id)))"
        )
        .eq("user_id", userId)
        .not("selected_choice", "is", null)
        .eq("questions.book_questions.book_chapters.book_id", bookId)
        .order("question_id")
        .range(from, to)
    ),
    // ...and the same for the questions only the book has.
    fetchAllRows<Answer>((from, to) =>
      supabase
        .from("book_attempts")
        .select(
          "question_id, is_correct, book_own_questions!inner(book_questions!inner(book_chapters!inner(book_id)))"
        )
        .eq("user_id", userId)
        .not("selected_choice", "is", null)
        .eq("book_own_questions.book_questions.book_chapters.book_id", bookId)
        .order("question_id")
        .range(from, to)
    ),
    liveMockIds(supabase, userId),
  ]);

  // A question on the mock this student is sitting says nothing here either.
  // "You got this one right" about a question in front of them IS the answer
  // (see exam-containment.ts). Nobody is sitting a mock, nearly always, and
  // then this asks the database nothing. A chapter at a time keeps the list of
  // ids inside what one request can carry. A book's own question is on no mock.
  const locked = new Set<string>();
  if (liveMocks.length > 0) {
    const found = await Promise.all(
      rows.map((c) =>
        questionsOnMocks(supabase, liveMocks, c.book_questions.map((q) => q.question_id).filter((id) => !isBookOwnId(id)))
      )
    );
    for (const ids of found) for (const id of ids) locked.add(id);
  }

  const correct = new Map([...answers, ...ownAnswers].map((a) => [a.question_id, a.is_correct === true]));
  return rows.map((row, index) => {
    const questions = row.book_questions.map((q): ChapterQuestion => {
      const answered = correct.has(q.question_id) && !locked.has(q.question_id);
      return {
        number: q.number,
        questionId: q.question_id,
        mark: answered ? (correct.get(q.question_id) ? "right" : "wrong") : null,
      };
    });
    return {
      id: row.id,
      slug: row.slug,
      label: row.label,
      title: row.title,
      subtitle: row.subtitle,
      rules: row.rules,
      tip: row.tip,
      position: index + 1,
      questions,
      done: questions.filter((q) => q.mark !== null).length,
      right: questions.filter((q) => q.mark === "right").length,
      next: questions.find((q) => q.mark === null)?.number ?? null,
    };
  });
}

/**
 * The book's Uzbek solutions to the bank questions of one sitting, by question
 * id. A book's own question brings its solution along (book-own-questions.ts).
 *
 * A question on the student's live mock is left out, for the reason above: the
 * solution names the answer.
 */
export async function getSolutions(
  chapterId: string,
  sitting: string[],
  userId: string
): Promise<Record<string, DrawnSolution>> {
  const questionIds = sitting.filter((id) => !isBookOwnId(id));
  if (questionIds.length === 0) return {};
  const supabase = createServerSupabaseClient();
  const [{ data, error }, liveMocks] = await Promise.all([
    supabase
      .from("book_questions")
      .select("question_id, number, steps, question:questions!inner(correct_answer)")
      .eq("chapter_id", chapterId)
      .in("question_id", questionIds),
    liveMockIds(supabase, userId),
  ]);
  if (error) throw error;
  const locked = await questionsOnMocks(supabase, liveMocks, questionIds);
  return Object.fromEntries(
    (data as unknown as { question_id: string; number: number; steps: string[]; question: { correct_answer: string } }[])
      .filter((row) => row.steps.length > 0 && !locked.has(row.question_id))
      .map((row) => [row.question_id, bookSolution(row.number, row.question.correct_answer, row.steps)])
  );
}

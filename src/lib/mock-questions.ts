import "server-only";
import { bookBlocks, bookPicture, bookSolution, type BookPicture, type DrawnSolution } from "@/lib/book-text";
import { isBookOwnId } from "@/lib/book-own-id";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { createServerSupabaseClient } from "@/lib/supabase/server";

// A MOCK'S QUESTIONS THAT STAND ONLY IN A BOOK.
//
// A mock made from the books (scripts/build-book-mocks.ts) holds bank questions
// and HardBook's and Math Book's own ones side by side. The bank's are read
// where they always were. These are read here, in the shape the bank's come
// in, so the exam, the score and the review never learn that there are two
// tables. A mock without any costs no extra trip to the database.
//
// NO DOOR IS CHECKED, unlike in book-own-questions.ts. A published mock is for
// every signed-in student, and each caller has already proved that the attempt
// is this student's and that the question is on it.

type Supa = ReturnType<typeof createServerSupabaseClient>;

const TABLE = "book_own_questions";
const ownIds = (ids: string[]) => ids.filter(isBookOwnId);

type Shown = {
  id: string;
  section: "math" | "rw";
  question_type: "mcq" | "spr";
  question: string;
  picture: BookPicture | null;
  choices: { label: string; text: string; picture: BookPicture | null }[] | null;
};

/** What the exam draws. There is no answer in it, and none is read. */
export type MockQuestionRow = {
  id: string;
  section: "math" | "rw";
  question_type: "mcq" | "spr";
  stimulus_html: string | null;
  stem_html: string;
  choices: { label: string; html: string }[] | null;
};

const withPicture = (html: string, picture: BookPicture | null) => html + (picture ? bookPicture(picture) : "");

const draw = ({ id, section, question_type, question, picture, choices }: Shown): MockQuestionRow => ({
  id,
  section,
  question_type,
  stimulus_html: null,
  stem_html: withPicture(bookBlocks(question), picture),
  choices:
    choices?.map((c) => ({
      label: c.label,
      html: withPicture(bookBlocks(c.text, { centred: false }), c.picture),
    })) ?? null,
});

export async function readOwnMockQuestions(supabase: Supa, questionIds: string[]): Promise<MockQuestionRow[]> {
  const ids = ownIds(questionIds);
  if (ids.length === 0) return [];
  const rows = await fetchAllRows<Shown>((from, to) =>
    supabase.from(TABLE).select("id, section, question_type, question, picture, choices").in("id", ids).order("id").range(from, to)
  );
  return rows.map(draw);
}

/** The answer key. Only for marking on the server, and for an attempt that is over. */
export type MockQuestionKey = {
  id: string;
  section: "math" | "rw";
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  question_type: "mcq" | "spr";
  correct_answer: string;
};

export async function readOwnMockKeys(supabase: Supa, questionIds: string[]): Promise<MockQuestionKey[]> {
  const ids = ownIds(questionIds);
  if (ids.length === 0) return [];
  return fetchAllRows<MockQuestionKey>((from, to) =>
    supabase
      .from(TABLE)
      .select("id, section, domain, skill, difficulty, question_type, correct_answer:answer")
      .in("id", ids)
      .order("id")
      .range(from, to)
  );
}

/** The kind of question and its choices: what one typed or tapped answer is checked against. */
export async function readOwnAnswerShape(
  supabase: Supa,
  questionId: string
): Promise<{ question_type: "mcq" | "spr"; choices: { label: string }[] | null } | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("question_type, choices")
    .eq("id", questionId)
    .maybeSingle();
  if (error) throw error;
  return data as { question_type: "mcq" | "spr"; choices: { label: string }[] | null } | null;
}

/** One question of a finished mock, with the book's Uzbek solution to it. */
export async function readOwnReviewQuestion(
  supabase: Supa,
  questionId: string,
  { withSolution }: { withSolution: boolean }
): Promise<{ question: MockQuestionRow; solution: DrawnSolution | null; book: string | null }> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("id, section, question_type, question, picture, choices")
    .eq("id", questionId)
    .single();
  if (error) throw error;
  const question = draw(data as unknown as Shown);
  // A withheld question's answer and solution are not even selected.
  if (!withSolution) return { question, solution: null, book: null };

  const { data: place, error: placeError } = await supabase
    .from("book_questions")
    .select("number, steps, own:book_own_questions!inner(answer), chapter:book_chapters!inner(book:books!inner(title))")
    .eq("own_id", questionId)
    .maybeSingle();
  if (placeError) throw placeError;
  if (!place) return { question, solution: null, book: null };
  const { number, steps, own, chapter } = place as unknown as {
    number: number;
    steps: string[];
    own: { answer: string };
    chapter: { book: { title: string } };
  };
  return { question, solution: bookSolution(number, own.answer, steps), book: chapter.book.title };
}

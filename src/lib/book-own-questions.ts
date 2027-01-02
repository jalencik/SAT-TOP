import "server-only";
import { answerIsList, howToType, isAnswerCorrect } from "@/lib/answer-check";
import { isBookOwnId } from "@/lib/book-own-id";
import { bookBlocks, bookPicture, bookSolution, type BookPicture } from "@/lib/book-text";
import { canOpenBooks } from "@/lib/books";
import { storyOfOwnQuestion } from "@/lib/book-words";
import { getCurrentUserId } from "@/lib/current-user";
import { assertNotInLiveExam } from "@/lib/exam-containment";
import type { AttemptState, QuestionData, QuestionListItem } from "@/lib/practice-session";
import { ATTEMPT_LIST, attemptAsShown, type AttemptListKind } from "@/lib/practice-filters";
import { syncCurrentProfile } from "@/lib/profile";
import { questionCardHtml } from "@/lib/question-card-text";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// THE QUESTIONS THAT STAND ONLY IN A BOOK.
//
// An English book is a list of bank questions. HardBook and Math Book Part 1
// have their own, in book_own_questions, and the answers students give to them
// are in book_attempts (supabase/migrations/20261222220000_the_math_books.sql
// says why). Their ids start with "book:", and practice-session.ts hands every
// such id to this file. So the question screen, Saved and Mistakes are the same
// for both kinds, and this is the one place that knows the difference.
//
// EVERY FUNCTION THAT GIVES SOMETHING BACK ASKS AT THE DOOR ITSELF. It is
// reached from server actions, and anybody who is signed in can call those with
// any id, so the check on the book's own page is not enough here.

export { isBookOwnId };

async function booksAreOpen(): Promise<boolean> {
  const profile = await syncCurrentProfile();
  return canOpenBooks(profile.email, profile.role);
}

type OwnQuestion = {
  section: "math" | "rw";
  domain: string;
  skill: string;
  difficulty: "E" | "M" | "H";
  question_type: "mcq" | "spr";
  question: string;
  picture: BookPicture | null;
  choices: { label: string; text: string; picture: BookPicture | null }[] | null;
  answer: string;
};

type Place = {
  number: number;
  steps: string[];
  own: OwnQuestion;
  chapter: { title: string; book: { title: string } };
};

// The question where it stands: a question is only read through its book, so
// one that was taken out, or whose book is still a draft, is not there.
async function readPlace(id: string): Promise<Place> {
  const [open, { data, error }] = await Promise.all([
    booksAreOpen(),
    createServerSupabaseClient()
      .from("book_questions")
      .select(
        "number, steps, own:book_own_questions!inner(section, domain, skill, difficulty, question_type, question, picture, choices, answer), chapter:book_chapters!inner(title, book:books!inner(title, status))"
      )
      .eq("own_id", id)
      .eq("chapter.book.status", "published")
      .maybeSingle(),
  ]);
  if (error) throw error;
  if (!open || !data) throw new Error("This question is in a book that is not open for this account.");
  return data as unknown as Place;
}

const withPicture = (html: string, picture: BookPicture | null) => html + (picture ? bookPicture(picture) : "");

export async function getOwnQuestion(id: string): Promise<{ question: QuestionData; attempt: AttemptState }> {
  const userId = await getCurrentUserId();
  const [{ number, steps, own, chapter }, , { data: attempt, error }, story] = await Promise.all([
    readPlace(id),
    // A mock can hold a book's question (mock-questions.ts), so its answer
    // waits for the end of the exam like the answer to any other.
    assertNotInLiveExam(createServerSupabaseClient(), userId, id),
    createServerSupabaseClient()
      .from("book_attempts")
      .select("selected_choice, is_correct, picked_choice, marked_for_review, saved")
      .eq("user_id", userId)
      .eq("question_id", id)
      .maybeSingle(),
    // A chapter of words (the Vocabook) asks its questions about its story,
    // which stands beside them as a Reading question's passage does.
    storyOfOwnQuestion(id),
  ]);
  if (error) throw error;

  return {
    question: {
      id,
      section: own.section,
      domain: own.domain,
      skill: own.skill,
      difficulty: own.difficulty,
      questionType: own.question_type,
      stimulusHtml: story ? bookBlocks(story.join("\n"), { centred: false }) : null,
      stemHtml: withPicture(bookBlocks(own.question), own.picture),
      choices:
        own.choices?.map((choice) => ({
          label: choice.label,
          html: withPicture(bookBlocks(choice.text, { centred: false }), choice.picture),
        })) ?? null,
      correctAnswer: own.answer,
      // Nobody official ever explained it. The book's own solution does.
      rationaleHtml: "",
      own: {
        place: `${chapter.book.title}, ${chapter.title}, question ${number}`,
        hint: own.question_type === "spr" ? howToType(own.answer) : null,
        // A list keeps its commas in the answer box (withDecimalPoint).
        takesList: own.question_type === "spr" && answerIsList(own.answer),
        solution: bookSolution(number, own.answer, steps),
      },
    },
    attempt: {
      ...attemptAsShown(attempt),
      markedForReview: attempt?.marked_for_review ?? false,
      saved: attempt?.saved ?? false,
    },
  };
}

/** Marked here, from the stored answer, and written down before it is returned. */
export async function answerOwnQuestion(id: string, choice: string, count = true): Promise<{ isCorrect: boolean }> {
  const userId = await getCurrentUserId();
  const [{ own }] = await Promise.all([
    readPlace(id),
    assertNotInLiveExam(createServerSupabaseClient(), userId, id),
  ]);
  const isCorrect = isAnswerCorrect(own.question_type, choice, own.answer);
  const { error } = await createServerSupabaseClient().rpc("record_book_verdict", {
    p_user_id: userId,
    p_question_id: id,
    p_choice: choice,
    p_is_correct: isCorrect,
    p_count: count,
  });
  if (error) throw error;
  return { isCorrect };
}

/** A tap before Check: saved at once, judged by nobody (see savePick). */
export async function pickOwnQuestion(id: string, choice: string): Promise<void> {
  const userId = await getCurrentUserId();
  await assertNotInLiveExam(createServerSupabaseClient(), userId, id);
  const { error } = await createServerSupabaseClient().rpc("record_book_pick", {
    p_user_id: userId,
    p_question_id: id,
    p_choice: choice,
  });
  if (error) throw error;
}

/** Marked for review, or saved. It gives nothing back, so it does not ask at the door. */
export async function flagOwnQuestion(
  id: string,
  flag: { marked_for_review: boolean } | { saved: boolean }
): Promise<void> {
  const userId = await getCurrentUserId();
  const { error } = await createServerSupabaseClient()
    .from("book_attempts")
    .upsert(
      { user_id: userId, question_id: id, ...flag, updated_at: new Date().toISOString() },
      { onConflict: "user_id,question_id" }
    );
  if (error) throw error;
}

/** Which of these the student marked for review. One sitting's ids, never a whole book's. */
export async function getMarkedOwnIds(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const userId = await getCurrentUserId();
  const { data, error } = await createServerSupabaseClient()
    .from("book_attempts")
    .select("question_id")
    .eq("user_id", userId)
    .eq("marked_for_review", true)
    .in("question_id", ids);
  if (error) throw error;
  return (data ?? []).map((row) => row.question_id as string);
}

export type OwnAttempt = {
  question_id: string;
  updated_at: string;
  wrong_count: number;
  own: Pick<OwnQuestion, "section" | "domain" | "skill" | "difficulty" | "question">;
};

/**
 * This student's rows for Saved or Mistakes, newest first. Empty for a student
 * who is no longer on the course: a card that cannot be opened is not a card.
 */
export async function getOwnAttempts(kind: AttemptListKind): Promise<OwnAttempt[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const [open, rows] = await Promise.all([
    booksAreOpen(),
    fetchAllRows<OwnAttempt>((from, to) => {
      const mine = supabase
        .from("book_attempts")
        .select(
          "question_id, updated_at, wrong_count, own:book_own_questions!inner(section, domain, skill, difficulty, question, place:book_questions!inner(chapter:book_chapters!inner(book:books!inner(status))))"
        )
        .eq("user_id", userId)
        .eq("own.place.chapter.book.status", "published");
      return mine
        .or(ATTEMPT_LIST[kind])
        .order("updated_at", { ascending: false })
        .order("question_id")
        .range(from, to) as unknown as PromiseLike<{ data: OwnAttempt[] | null; error: { message: string } | null }>;
    }),
  ]);
  return open ? rows : [];
}

export function ownCard({ question_id, wrong_count, own }: OwnAttempt): QuestionListItem {
  return {
    id: question_id,
    section: own.section,
    domain: own.domain,
    skill: own.skill,
    difficulty: own.difficulty,
    cardHtml: questionCardHtml(bookBlocks(own.question)),
    wrongCount: wrong_count,
  };
}

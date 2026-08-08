"use server";

import { auth } from "@clerk/nextjs/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// Student-facing reads and grading for course_quizzes/course_quiz_questions
// (see the migration that created them). Deliberately separate from
// courses-admin.ts: that file is admin-only and its own reads freely expose
// correct_choice_index to the editor screen. Nothing exported here ever
// sends a correct answer to the browser before a student submits -
// getQuizQuestions leaves correct_choice_index out of its select entirely,
// and gradeQuizAttempt only reveals it in the graded result it returns
// after grading, the same "server holds the answer key" shape as
// submitPastPaperAnswer in past-papers-answer.ts.
//
// MVP scope (see AGENT_BRIEF): no attempt history is persisted - grading is
// a stateless request/response, not a database write, so there is nothing
// here that needs a user_id-scoped read (CLAUDE.md non-negotiable #3 does
// not apply - there is no stored user data to scope).

export type CourseQuizSummary = {
  id: string;
  courseId: string;
  title: string;
};

export type CourseQuizQuestionPublic = {
  id: string;
  prompt: string;
  choices: string[];
  sortOrder: number;
};

export type QuizQuestionResult = {
  questionId: string;
  selectedChoiceIndex: number | null;
  correctChoiceIndex: number;
  isCorrect: boolean;
};

export type QuizGradeResult = {
  score: number;
  total: number;
  results: QuizQuestionResult[];
};

type QuizRow = { id: string; course_id: string; title: string };
type PublicQuestionRow = { id: string; prompt: string; choices: string[]; sort_order: number };
type AnswerKeyRow = { id: string; correct_choice_index: number; sort_order: number };

export async function getQuizForCourse(courseId: string): Promise<CourseQuizSummary | null> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("course_quizzes")
    .select("id, course_id, title")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as QuizRow;
  return { id: row.id, courseId: row.course_id, title: row.title };
}

export async function getQuizQuestions(quizId: string): Promise<CourseQuizQuestionPublic[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("course_quiz_questions")
    .select("id, prompt, choices, sort_order")
    .eq("quiz_id", quizId)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as PublicQuestionRow[]).map((row) => ({
    id: row.id,
    prompt: row.prompt,
    choices: row.choices,
    sortOrder: row.sort_order,
  }));
}

// answers: question id -> the index of the choice the student picked.
// Grading happens entirely server-side against the DB's
// correct_choice_index, never against anything the caller supplies as an
// answer key - the same reasoning as submitPastPaperAnswer in
// past-papers-answer.ts: this is a public endpoint, and a client-supplied
// key would let a student hand themselves a perfect score.
export async function gradeQuizAttempt(
  quizId: string,
  answers: Record<string, number>
): Promise<QuizGradeResult> {
  const { userId } = await auth();
  if (!userId) throw new Error("Sign in to submit this quiz.");

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("course_quiz_questions")
    .select("id, correct_choice_index, sort_order")
    .eq("quiz_id", quizId)
    .order("sort_order", { ascending: true });
  if (error) throw error;

  const rows = data as AnswerKeyRow[];
  const results: QuizQuestionResult[] = rows.map((row) => {
    const selected = answers[row.id] ?? null;
    return {
      questionId: row.id,
      selectedChoiceIndex: selected,
      correctChoiceIndex: row.correct_choice_index,
      isCorrect: selected !== null && selected === row.correct_choice_index,
    };
  });

  return {
    score: results.filter((r) => r.isCorrect).length,
    total: results.length,
    results,
  };
}

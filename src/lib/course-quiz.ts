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
//
// WHY THESE READS ARE NOT BEHIND A SIGN-IN. A security audit flagged
// getQuizForCourse and getQuizQuestions as having no identity check, which is
// true. Requiring one would be the wrong fix: the owner's standing decision is
// that courses stay open to everybody, so /courses and its lesson pages are
// deliberately public and the quiz belongs to that page.
//
// The real exposure was different and is what is fixed here: neither read
// checked whether the course was PUBLISHED, so a draft course's quiz was
// readable by anyone who could guess or enumerate an id - unreleased teaching
// material leaking before the owner had published it. Both reads now join
// through to courses and require status = 'published'.
//
// Note what was NOT exposed, because it is the part that would have mattered
// most: correct_choice_index is left out of getQuizQuestions' select entirely,
// so no answer key was ever reachable. gradeQuizAttempt does require a signed-in
// user, because it is the endpoint that hands the answer key back.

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
  // !inner turns the embed into a join, so a quiz whose course is a draft is
  // not returned at all rather than returned with an empty relation.
  const { data, error } = await supabase
    .from("course_quizzes")
    .select("id, course_id, title, courses!inner(status)")
    .eq("course_id", courseId)
    .eq("courses.status", "published")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as QuizRow;
  return { id: row.id, courseId: row.course_id, title: row.title };
}

export async function getQuizQuestions(quizId: string): Promise<CourseQuizQuestionPublic[]> {
  const supabase = createServerSupabaseClient();
  // Two levels of !inner: question -> quiz -> course. correct_choice_index is
  // still deliberately absent from this select.
  const { data, error } = await supabase
    .from("course_quiz_questions")
    .select("id, prompt, choices, sort_order, course_quizzes!inner(courses!inner(status))")
    .eq("quiz_id", quizId)
    .eq("course_quizzes.courses.status", "published")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as unknown as PublicQuestionRow[]).map((row) => ({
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
  // Same published constraint as the reads above. Without it, a signed-in
  // student could submit against a draft course's quiz and get its answer key
  // back in the graded result.
  const { data, error } = await supabase
    .from("course_quiz_questions")
    .select("id, correct_choice_index, sort_order, course_quizzes!inner(courses!inner(status))")
    .eq("quiz_id", quizId)
    .eq("course_quizzes.courses.status", "published")
    .order("sort_order", { ascending: true });
  if (error) throw error;

  const rows = data as unknown as AnswerKeyRow[];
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

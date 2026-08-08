"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { isAnswerCorrect } from "@/lib/answer-check";

// Mirrors src/lib/practice-session.ts's submitAnswer for the digital bank,
// against past_paper_attempts instead of question_attempts (CLAUDE.md "Data
// rules": no second incompatible model, but past papers keep separate
// progress per SAT-TOP-BUILD-SPEC-v2.md section D, so they get their own
// table rather than a shared one whose question_id FK already points at
// public.questions).
//
// The correct answer is read from the database here, never accepted from
// the caller, for the same reason as submitAnswer: this is a public
// endpoint, and a client-supplied answer key would let a student record a
// perfect score for themselves.
export async function submitPastPaperAnswer(
  questionId: string,
  choice: string
): Promise<{ isCorrect: boolean }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: key, error: keyError } = await supabase
    .from("past_paper_questions")
    .select("choices, correct_answer")
    .eq("id", questionId)
    .single();
  if (keyError) throw keyError;

  // past_paper_questions has no question_type column - null choices means
  // grid-in, same convention the migration comment documents.
  const questionType = key.choices ? "mcq" : "spr";
  const isCorrect = isAnswerCorrect(questionType, choice, key.correct_answer);

  const { error } = await supabase.from("past_paper_attempts").upsert(
    {
      user_id: userId,
      question_id: questionId,
      selected_choice: choice,
      is_correct: isCorrect,
      answered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;

  return { isCorrect };
}

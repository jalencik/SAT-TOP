"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { isAnswerCorrect } from "@/lib/answer-check";
import { SHOWN_AFTER_MS } from "@/lib/past-paper-save";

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
// A PICK IS NOT A CHECK.
//
// Tapping an option saves the answer immediately (CLAUDE.md non-negotiable
// #5), which writes is_correct. Pressing Check is a separate, deliberate act -
// it is the student asking to be told - and it is the only thing that may
// disclose the correct option and the official rationale.
//
// Without this flag the two writes were identical, so resuming a section read
// is_correct = true and restored the question as "solved, revealed, locked".
// A student who worked a passage the way the printed paper intends - mark
// every question, check them at the end - came back to find the answers
// already given away for everything they happened to get right.
//
// `revealed` is false on the pick path and on the grid-in blur flush (which
// records an answer without opening the explanation), and true only from
// Check. A pick leaves the time of the last Check alone, and that time then
// belongs to the answer before it: a missed Check does not show the answer, so
// the new pick is one nobody has judged yet (wasChecked in past-paper-save.ts).
export async function submitPastPaperAnswer(
  questionId: string,
  choice: string,
  revealed = false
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

  // One moment for all of them: wasChecked compares the two times.
  const now = new Date().toISOString();
  const { error } = await supabase.from("past_paper_attempts").upsert(
    {
      user_id: userId,
      question_id: questionId,
      selected_choice: choice,
      is_correct: isCorrect,
      answered_at: now,
      updated_at: now,
      // Only ever set, never cleared: the streak counts this day too.
      ...(revealed ? { checked_at: now } : {}),
    },
    { onConflict: "user_id,question_id" }
  );
  if (error) throw error;

  return { isCorrect };
}

// "Show the answer". Nothing is answered here, so only the time of the asking
// is written (wasShown in past-paper-save.ts). False means there is no saved
// answer to write it on: the miss before it never arrived.
export async function markPastPaperAnswerShown(questionId: string): Promise<{ saved: boolean }> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("past_paper_attempts")
    .update({
      checked_at: new Date(Date.now() + SHOWN_AFTER_MS).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .select("question_id");
  if (error) throw error;
  return { saved: (data ?? []).length > 0 };
}

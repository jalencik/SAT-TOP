"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";

// Phase 10: highlights and their notes, for practice mode.
//
// The mock exam does not import this file and must not start to - see the
// note in QuestionBody.tsx. Highlighting inside a timed exam is a real
// Bluebook feature but a separate, higher-stakes scope.
//
// Every function here re-establishes identity with getCurrentUserId() and
// filters on it. That is not belt-and-braces: a server action reachable from
// a client component is a public endpoint, so "delete annotation <uuid>"
// arriving from a student who does not own that uuid has to fail on the
// user_id filter, not on the caller having been polite.

export type AnnotationTarget = "stimulus" | "stem";

export type Annotation = {
  id: string;
  target: AnnotationTarget;
  startOffset: number;
  endOffset: number;
  quotedText: string;
  note: string | null;
};

// A note is a margin scribble, not an essay. Enforced on the server because
// the textarea's maxLength is only a suggestion to a friendly browser.
const MAX_NOTE_CHARS = 500;
// Longer than any sane selection; a guard against a runaway Range rather than
// a limit anyone will meet.
const MAX_QUOTE_CHARS = 5000;

type AnnotationRow = {
  id: string;
  target: string;
  start_offset: number;
  end_offset: number;
  quoted_text: string;
  note: string | null;
};

function toAnnotation(row: AnnotationRow): Annotation {
  return {
    id: row.id,
    target: row.target as AnnotationTarget,
    startOffset: row.start_offset,
    endOffset: row.end_offset,
    quotedText: row.quoted_text,
    note: row.note,
  };
}

export async function getAnnotations(questionId: string): Promise<Annotation[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  // No pagination guard needed here the way fetch-all.ts is needed elsewhere:
  // this is one student's highlights on ONE question, which is single digits.
  // Supabase's ~1000-row silent truncation is not reachable.
  const { data, error } = await supabase
    .from("question_annotations")
    .select("id, target, start_offset, end_offset, quoted_text, note")
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .order("start_offset", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => toAnnotation(row as AnnotationRow));
}

export async function addHighlight({
  questionId,
  target,
  startOffset,
  endOffset,
  quotedText,
}: {
  questionId: string;
  target: AnnotationTarget;
  startOffset: number;
  endOffset: number;
  quotedText: string;
}): Promise<Annotation | null> {
  const userId = await getCurrentUserId();

  // The client computed these offsets, so the client could send anything.
  // A reversed or negative range would pass the type checker and then sit in
  // the database failing the table's CHECK constraint on every future write.
  if (
    !Number.isInteger(startOffset) ||
    !Number.isInteger(endOffset) ||
    startOffset < 0 ||
    endOffset <= startOffset ||
    !quotedText.trim() ||
    quotedText.length > MAX_QUOTE_CHARS ||
    (target !== "stimulus" && target !== "stem")
  ) {
    console.warn("[annotations] refused a malformed highlight", { startOffset, endOffset, target });
    return null;
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("question_annotations")
    .insert({
      user_id: userId,
      question_id: questionId,
      target,
      start_offset: startOffset,
      end_offset: endOffset,
      quoted_text: quotedText,
    })
    .select("id, target, start_offset, end_offset, quoted_text, note")
    .single();
  if (error) throw error;
  return toAnnotation(data as AnnotationRow);
}

export async function setAnnotationNote(annotationId: string, note: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const trimmed = note.trim().slice(0, MAX_NOTE_CHARS);
  const { error } = await supabase
    .from("question_annotations")
    .update({ note: trimmed || null, updated_at: new Date().toISOString() })
    .eq("id", annotationId)
    // Without this the uuid alone would be the authorisation.
    .eq("user_id", userId);
  if (error) throw error;
}

export async function removeAnnotation(annotationId: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("question_annotations")
    .delete()
    .eq("id", annotationId)
    .eq("user_id", userId);
  if (error) throw error;
}

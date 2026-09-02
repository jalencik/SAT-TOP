"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import type {
  AnnotationTarget,
  AnnotationColour,
  AnnotationUnderline,
  Annotation,
} from "@/lib/annotations";

// Re-exported so PastPaperRunner.tsx can type against this module alone and
// never needs an import line naming lib/annotations.ts itself - the type shape
// is shared, the runtime and the storage are not. Same arrangement
// lib/mock-annotations.ts uses for the exam.
export type { AnnotationTarget, AnnotationColour, AnnotationUnderline, Annotation };

// Highlights, underlines and notes on a PAST PAPER question.
//
// ---------------------------------------------------------------------------
// Why this file exists at all, rather than Past Papers importing annotations.ts
// ---------------------------------------------------------------------------
// question_annotations.question_id is a foreign key to public.questions, and a
// past-paper question is a row in past_paper_questions instead. Pointing the
// existing toolbar at that table would have produced a highlighter whose every
// save failed a foreign-key check: visibly working, silently losing the
// student's notes. That is why Past Papers had cross-out, focus mode and bug
// reporting but no highlighting.
//
// past_paper_annotations (migration 20260903090000) is the same shape with the
// foreign key pointing at the right table. Types only are shared with
// lib/annotations.ts - `import type` is erased at compile time, so no runtime
// code from that file reaches this one and the two tables can never be crossed.
//
// Every function here re-establishes identity with getCurrentUserId() and
// filters on it (CLAUDE.md non-negotiable #3). That is not belt-and-braces: a
// server action reachable from a client component is a public endpoint, so
// "delete annotation <uuid>" arriving from a student who does not own that
// uuid has to fail on the user_id filter, not on the caller having been polite.
//
// The quoted_text half of the round trip is enforced in two places, and both
// halves matter. HERE, at save time, offsets and quoted_text are checked
// against each other so a row can never describe its own span two different
// ways. IN THE RENDERER (AnnotatableHtml.paintAnnotation), the stored
// quoted_text is compared against the text those offsets currently cover and a
// mismatch drops the highlight instead of painting it. Offsets are character
// counts into the plain text of a block, so if a past paper's HTML is ever
// corrected under them, a highlight sitting on the WRONG words is worse than
// one that quietly disappears.

// A note is a margin scribble, not an essay. Enforced on the server because
// the textarea's maxLength is only a suggestion to a friendly browser.
const MAX_NOTE_CHARS = 500;
// Longer than any sane selection; a guard against a runaway Range rather than
// a limit anyone will meet. Past paper passages are the long 2017-2020 prose,
// so this is the one constant here that could plausibly be approached - 5000
// characters is still roughly a whole passage, well past any real drag.
const MAX_QUOTE_CHARS = 5000;
// A merge swallows the highlights the new one overlaps. On a single question a
// student has single-digit highlights, so anything past this is a client bug
// or an attack, not a student.
const MAX_REPLACED = 50;

const COLUMNS = "id, target, start_offset, end_offset, quoted_text, note, colour, underline_style";

type AnnotationRow = {
  id: string;
  target: string;
  start_offset: number;
  end_offset: number;
  quoted_text: string;
  note: string | null;
  colour: string;
  underline_style: string;
};

function toAnnotation(row: AnnotationRow): Annotation {
  return {
    id: row.id,
    target: row.target as AnnotationTarget,
    startOffset: row.start_offset,
    endOffset: row.end_offset,
    quotedText: row.quoted_text,
    note: row.note,
    colour: row.colour as AnnotationColour,
    underline: row.underline_style as AnnotationUnderline,
  };
}

function isColour(value: string): value is AnnotationColour {
  return value === "yellow" || value === "blue" || value === "pink";
}

function isUnderline(value: string): value is AnnotationUnderline {
  return value === "none" || value === "solid" || value === "dashed" || value === "dotted";
}

export async function getPastPaperAnnotations(questionId: string): Promise<Annotation[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  // Both filters, always. user_id is the authorisation; question_id is what
  // stops one question's highlights being drawn over another's passage, which
  // on a screen that holds the whole section in memory at once is the easier
  // mistake to make. No pagination guard needed the way fetch-all.ts is needed
  // elsewhere: this is one student's highlights on ONE question, single digits,
  // nowhere near Supabase's ~1000-row silent truncation.
  const { data, error } = await supabase
    .from("past_paper_annotations")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .order("start_offset", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => toAnnotation(row as AnnotationRow));
}

// Writes one highlight, and optionally deletes the highlights it merged with.
//
// Merging is decided on the client, because only the client has the rendered
// passage in front of it and merging needs the exact text the merged span
// covers - the same text the renderer will check against before it dares draw
// anything. The server's job is to refuse a payload that could not have come
// from a real selection.
export async function savePastPaperHighlight({
  questionId,
  target,
  startOffset,
  endOffset,
  quotedText,
  colour,
  underline,
  note,
  replaceIds,
}: {
  questionId: string;
  target: AnnotationTarget;
  startOffset: number;
  endOffset: number;
  quotedText: string;
  colour: AnnotationColour;
  underline: AnnotationUnderline;
  // Carried over from the highlights this one swallowed, so merging never
  // costs a student something they wrote.
  note?: string | null;
  // Highlights this one absorbed. Empty for a plain new highlight.
  replaceIds?: string[];
}): Promise<Annotation | null> {
  const userId = await getCurrentUserId();
  const doomed = (replaceIds ?? []).filter((id) => typeof id === "string" && id.length > 0);

  // Same client-cannot-be-trusted validation as saveHighlight in
  // annotations.ts - see that function's comment for why each check exists.
  // The length check is the load-bearing one: offsets and quoted_text are two
  // descriptions of the SAME span and the renderer trusts them to agree, so a
  // payload where they disagree is one that could only ever redraw on the
  // wrong words. Rejected here rather than stored and dropped later.
  if (
    !Number.isInteger(startOffset) ||
    !Number.isInteger(endOffset) ||
    startOffset < 0 ||
    endOffset <= startOffset ||
    !quotedText.trim() ||
    quotedText.length > MAX_QUOTE_CHARS ||
    endOffset - startOffset !== quotedText.length ||
    (target !== "stimulus" && target !== "stem") ||
    !isColour(colour) ||
    !isUnderline(underline) ||
    doomed.length > MAX_REPLACED
  ) {
    console.warn("[past-paper-annotations] refused a malformed highlight", {
      startOffset,
      endOffset,
      target,
      colour,
      underline,
      quotedLength: quotedText.length,
    });
    return null;
  }

  const supabase = createServerSupabaseClient();
  const trimmedNote = (note ?? "").trim().slice(0, MAX_NOTE_CHARS);
  const { data, error } = await supabase
    .from("past_paper_annotations")
    .insert({
      user_id: userId,
      question_id: questionId,
      target,
      start_offset: startOffset,
      end_offset: endOffset,
      quoted_text: quotedText,
      colour,
      underline_style: underline,
      note: trimmedNote || null,
    })
    .select(COLUMNS)
    .single();
  if (error) throw error;

  // Deliberately AFTER the insert, and deliberately not a transaction
  // (supabase-js has none). If this half fails, the student is left with the
  // merged highlight sitting on top of the ones it absorbed - visible, ugly
  // for one reload, and fixed by highlighting over it again. Deleting first
  // would mean a failed insert silently ate work the student could see a
  // second ago.
  if (doomed.length > 0) {
    const { error: deleteError } = await supabase
      .from("past_paper_annotations")
      .delete()
      .in("id", doomed)
      // Without this the uuids alone would be the authorisation.
      .eq("user_id", userId)
      // planHighlight only ever offers up ids from the SAME question's
      // annotations, but this action is reachable directly from the client, so
      // a crafted replaceIds could otherwise name a row the student owns on a
      // different question of the same paper and delete it by accident.
      .eq("question_id", questionId);
    if (deleteError) throw deleteError;
  }

  return toAnnotation(data as AnnotationRow);
}

// Recolouring or underlining an existing highlight. Separate from
// savePastPaperHighlight because nothing about the span changes - re-inserting
// the row would hand it a new id and break any popover or note card pointing
// at it.
export async function setPastPaperAnnotationStyle(
  annotationId: string,
  colour: AnnotationColour,
  underline: AnnotationUnderline
): Promise<void> {
  const userId = await getCurrentUserId();
  if (!isColour(colour) || !isUnderline(underline)) {
    console.warn("[past-paper-annotations] refused an unknown colour or underline", {
      colour,
      underline,
    });
    return;
  }
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("past_paper_annotations")
    .update({ colour, underline_style: underline, updated_at: new Date().toISOString() })
    .eq("id", annotationId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function setPastPaperAnnotationNote(
  annotationId: string,
  note: string
): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const trimmed = note.trim().slice(0, MAX_NOTE_CHARS);
  const { error } = await supabase
    .from("past_paper_annotations")
    .update({ note: trimmed || null, updated_at: new Date().toISOString() })
    .eq("id", annotationId)
    // Without this the uuid alone would be the authorisation.
    .eq("user_id", userId);
  if (error) throw error;
}

export async function removePastPaperAnnotation(annotationId: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("past_paper_annotations")
    .delete()
    .eq("id", annotationId)
    .eq("user_id", userId);
  if (error) throw error;
}

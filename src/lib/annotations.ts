"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { idsToDelete } from "@/lib/annotation-replace";

// Phase 10 / Wave 1: highlights, their colour, their underline and their
// notes, for practice mode.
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

// The three swatches on the selection toolbar, and nothing else. Kept as a
// union rather than a string so a typo in a component is a build error rather
// than a row the database rejects at runtime.
export type AnnotationColour = "yellow" | "blue" | "pink";

// Three underline styles plus the "None" button that clears them.
export type AnnotationUnderline = "none" | "solid" | "dashed" | "dotted";

export type Annotation = {
  id: string;
  target: AnnotationTarget;
  startOffset: number;
  endOffset: number;
  quotedText: string;
  note: string | null;
  colour: AnnotationColour;
  underline: AnnotationUnderline;
};

// A note is a margin scribble, not an essay. Enforced on the server because
// the textarea's maxLength is only a suggestion to a friendly browser.
const MAX_NOTE_CHARS = 500;
// Longer than any sane selection; a guard against a runaway Range rather than
// a limit anyone will meet.
const MAX_QUOTE_CHARS = 5000;
// A merge swallows the highlights the new one overlaps. On a single question
// a student has single-digit highlights, so anything past this is a client
// bug or an attack, not a student.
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

export async function getAnnotations(questionId: string): Promise<Annotation[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  // No pagination guard needed here the way fetch-all.ts is needed elsewhere:
  // this is one student's highlights on ONE question, which is single digits.
  // Supabase's ~1000-row silent truncation is not reachable.
  const { data, error } = await supabase
    .from("question_annotations")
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
// covers - the same text the loader will check against before it dares draw
// anything. The server's job is to refuse a payload that could not have come
// from a real selection.
export async function saveHighlight({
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

  // The client computed these offsets, so the client could send anything.
  // A reversed or negative range would pass the type checker and then sit in
  // the database failing the table's CHECK constraint on every future write.
  //
  // The length check is the important one and is new: offsets and quoted_text
  // are two descriptions of the SAME span, and the loader trusts them to
  // agree. A payload where they disagree is one that can only ever redraw on
  // the wrong words, which the table's own comment says must not happen. It
  // is rejected here rather than stored and dropped later.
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
    console.warn("[annotations] refused a malformed highlight", {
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
    .from("question_annotations")
    // UPSERT, not insert. The overlap merge runs in the browser against the
    // last loaded list, so it cannot see a write still in flight - two quick
    // taps on one selection both passed it and wrote two rows, which redraw
    // as nested <mark>s whose colour depends on Postgres return order.
    // The unique index added by 20260906220000 makes the second one a
    // recolour instead of a duplicate, and instead of an error thrown at a
    // student who only tapped twice.
    .upsert({
      user_id: userId,
      question_id: questionId,
      target,
      start_offset: startOffset,
      end_offset: endOffset,
      quoted_text: quotedText,
      colour,
      underline_style: underline,
      note: trimmedNote || null,
    },
    // Without this, "upsert" is a lie: supabase-js arbitrates on the PRIMARY
    // KEY unless told otherwise, the payload carries no id, so Postgres mints
    // a fresh one, sees no primary-key collision and attempts a plain INSERT -
    // which the unique index from 20260906220000 refuses with 23505, thrown at
    // a student who only tapped twice. See past-paper-annotations.ts.
    { onConflict: "user_id,question_id,target,start_offset,end_offset" }
  )
    .select(COLUMNS)
    .single();
  if (error) throw error;

  // Deliberately AFTER the insert, and deliberately not a transaction
  // (supabase-js has none). If this half fails, the student is left with the
  // merged highlight sitting on top of the ones it absorbed - visible, ugly
  // for one reload, and fixed by highlighting over it again. Deleting first
  // would mean a failed insert silently ate work the student could see a
  // second ago.
  // The upsert above conflicts on the span, so when the merged mark has the
  // SAME span as a row it absorbed, Postgres updated that row and returned
  // its id - an id still sitting in doomed. Deleting it would throw away the
  // write that just succeeded. See annotation-replace.ts.
  const condemned = idsToDelete(doomed, (data as { id: string }).id);
  if (condemned.length > 0) {
    const { error: deleteError } = await supabase
      .from("question_annotations")
      .delete()
      .in("id", condemned)
      // Without this the uuids alone would be the authorisation.
      .eq("user_id", userId)
      // planHighlight only ever offers up ids from the SAME question's
      // annotations, but this action is reachable directly from the client,
      // so a crafted replaceIds could otherwise name a row the student owns
      // on a different question and delete it by accident.
      .eq("question_id", questionId);
    if (deleteError) throw deleteError;
  }

  return toAnnotation(data as AnnotationRow);
}

// Recolouring or underlining an existing highlight. Separate from
// saveHighlight because nothing about the span changes - re-inserting the row
// would hand it a new id and break any popover or note card pointing at it.
export async function setAnnotationStyle(
  annotationId: string,
  colour: AnnotationColour,
  underline: AnnotationUnderline
): Promise<void> {
  const userId = await getCurrentUserId();
  if (!isColour(colour) || !isUnderline(underline)) {
    console.warn("[annotations] refused an unknown colour or underline", { colour, underline });
    return;
  }
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("question_annotations")
    .update({ colour, underline_style: underline, updated_at: new Date().toISOString() })
    .eq("id", annotationId)
    .eq("user_id", userId);
  if (error) throw error;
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

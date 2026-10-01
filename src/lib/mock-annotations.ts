"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { idsToDelete } from "@/lib/annotation-replace";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isUuidShaped } from "@/lib/mock-errors";
import type { AnnotationTarget, AnnotationColour, AnnotationUnderline, Annotation } from "@/lib/annotations";

// Re-exported so ExamScreen.tsx can type against this module alone and never
// needs an import line naming lib/annotations.ts itself - the type shape is
// shared, the runtime and the storage are not.
export type { AnnotationTarget, AnnotationColour, AnnotationUnderline, Annotation };

// Wave 2 Agent 1: highlights, underlines and notes inside the timed mock
// exam. Types only are shared with lib/annotations.ts (erased at compile
// time - no runtime code from that file reaches this one). Storage is not:
// see the migration comment on mock_annotations for why practice's table
// must never be reused here.
//
// Every function re-establishes identity with getCurrentUserId() and filters
// on it, same as practice's annotations.ts - a server action reachable from
// a client component is a public endpoint.

const MAX_NOTE_CHARS = 500;
const MAX_QUOTE_CHARS = 5000;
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

type Supa = ReturnType<typeof createServerSupabaseClient>;

// MAY THIS STUDENT WRITE A HIGHLIGHT ON THIS QUESTION OF THIS SESSION, NOW?
//
// saveMockHighlight used to take the session id and the question id on trust.
// The row was stamped with the caller's own user_id, so nobody could touch
// another student's highlights - but anyone could write rows AGAINST another
// student's session id, against a question that was never on their exam, or
// into a module that closed an hour ago. None of that is visible today. The
// review screen is about to read annotations back per session and question,
// and it should only ever find ones made during the sitting it is showing.
//
// So, before the write, three facts, each read with the signed-in user's id
// in the filter (CLAUDE.md non-negotiable #3):
//   - the session is theirs, and still in_progress;
//   - its module clock is running and has not run out;
//   - the question is in the module that is running right now.
//
// THIS IS THE SAME RULE writeToOpenModule in mock-session.ts applies to an
// answer, re-stated here rather than imported: that file is "use server", and
// every function it exports is a public endpoint - reaching into it for a
// helper would mean exporting the helper, and a non-async export silently
// discards the whole module.
//
// It deliberately does NOT run reconcile(). A module whose clock has passed is
// simply refused here; closing it is the exam's job, and it happens on the
// next thing the exam itself reads or writes.
//
// The two reads go together: neither needs the other's answer. The question
// read is scoped by question id, not by user - mock_questions is exam content,
// not student data - and it is only ever compared with the module id that the
// user-filtered session read returned, so it can never widen what a student
// is allowed to reach. A bank question may sit in several mocks' modules, so
// it returns every module holding it and the check is set membership.
async function highlightTargetIsLive(
  supabase: Supa,
  userId: string,
  sessionId: string,
  questionId: string
): Promise<boolean> {
  if (!isUuidShaped(sessionId) || typeof questionId !== "string" || questionId.length === 0) return false;

  const [{ data: session, error: sessionError }, homes] = await Promise.all([
    supabase
      .from("mock_sessions")
      .select("status, expires_at, current_module_id")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .maybeSingle(),
    fetchAllRows<{ mock_module_id: string }>((from, to) =>
      supabase
        .from("mock_questions")
        .select("mock_module_id")
        .eq("question_id", questionId)
        .range(from, to)
    ),
  ]);
  if (sessionError) throw sessionError;

  const row = session as { status: string; expires_at: string | null; current_module_id: string | null } | null;
  if (!row) return false;
  if (row.status !== "in_progress" || !row.current_module_id || !row.expires_at) return false;
  if (Date.now() > Date.parse(row.expires_at)) return false;
  return homes.some((h) => h.mock_module_id === row.current_module_id);
}

// EVERY HIGHLIGHT THIS STUDENT MADE IN THIS SITTING, IN ONE READ.
//
// This replaced getMockAnnotations(sessionId, questionId), which the exam
// screen called on EVERY question change - at least 98 server actions a mock
// (27 + 27 + 22 + 22), almost all of them for a student who never highlights
// anything. Next runs server actions one at a time through a single queue, so
// each of those reads sat in front of the answer saves and the clock poll, and
// its usual answer - an empty list - made the screen rebuild the passage a
// beat after the question appeared. ExamScreen now calls this once when a
// module goes live and keeps the rows by question; see its
// annotationsByQuestion.
//
// Still the student's own rows and nothing else: identity comes from
// getCurrentUserId() here, never from the caller, and user_id is the first
// filter (CLAUDE.md non-negotiable #3). The session id narrows it to this
// sitting; on its own it authorises nothing.
//
// Grouped by question_id, which rides along ONLY in this read, so one
// question's marks can never be painted onto another question's passage.
// Paged with fetchAllRows because PostgREST cuts an unbounded select at 1,000
// rows without an error, and ordered with id as the last tie-breaker so paging
// can never skip or repeat a row. The (user_id, session_id, question_id) index
// from the table's own migration serves the two filters as its prefix.
export async function getMockSessionAnnotations(sessionId: string): Promise<Record<string, Annotation[]>> {
  const userId = await getCurrentUserId();
  if (!isUuidShaped(sessionId)) return {};
  const supabase = createServerSupabaseClient();
  const rows = await fetchAllRows<AnnotationRow & { question_id: string }>((from, to) =>
    supabase
      .from("mock_annotations")
      .select(`${COLUMNS}, question_id`)
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .order("start_offset", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );
  const byQuestion: Record<string, Annotation[]> = {};
  for (const row of rows) {
    const list = byQuestion[row.question_id] ?? [];
    list.push(toAnnotation(row));
    byQuestion[row.question_id] = list;
  }
  return byQuestion;
}

export async function saveMockHighlight({
  sessionId,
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
  sessionId: string;
  questionId: string;
  target: AnnotationTarget;
  startOffset: number;
  endOffset: number;
  quotedText: string;
  colour: AnnotationColour;
  underline: AnnotationUnderline;
  note?: string | null;
  replaceIds?: string[];
}): Promise<Annotation | null> {
  const userId = await getCurrentUserId();
  const doomed = (replaceIds ?? []).filter((id) => typeof id === "string" && id.length > 0);

  // Same client-cannot-be-trusted validation as saveHighlight in
  // annotations.ts - see that function's comment for why each check exists.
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
    console.warn("[mock-annotations] refused a malformed highlight", {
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

  // Null is a refusal, never a thrown error at a student mid-exam. The exam
  // screen now paints a highlight the instant it is made, under an id of its
  // own, and a null takes that mark back off and says in one line that it did
  // not save - so a highlight tapped in the last second of a module that has
  // just closed comes and goes with a notice rather than silently. See
  // highlightTargetIsLive, and handleSaveHighlight in ExamScreen.tsx.
  //
  // setMockAnnotationStyle, setMockAnnotationNote and removeMockAnnotation are
  // left as they are: they take no session or question id at all, only the id
  // of a row this gate already admitted, and they filter on user_id.
  if (!(await highlightTargetIsLive(supabase, userId, sessionId, questionId))) return null;

  const trimmedNote = (note ?? "").trim().slice(0, MAX_NOTE_CHARS);
  const { data, error } = await supabase
    .from("mock_annotations")
    // UPSERT, not insert. The overlap merge runs in the browser against the
    // last loaded list, so it cannot see a write still in flight - two quick
    // taps on one selection both passed it and wrote two rows, which redraw
    // as nested <mark>s whose colour depends on Postgres return order.
    // The unique index added by 20260906220000 makes the second one a
    // recolour instead of a duplicate, and instead of an error thrown at a
    // student who only tapped twice.
    .upsert({
      user_id: userId,
      session_id: sessionId,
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
    // a student who only tapped twice, mid-exam. See past-paper-annotations.ts.
    { onConflict: "user_id,session_id,question_id,target,start_offset,end_offset" }
  )
    .select(COLUMNS)
    .single();
  if (error) throw error;

  // The upsert conflicts on the span, so a merged mark with the SAME span as
  // a row it absorbed updated that row and returned its id - still in doomed.
  // Deleting it would throw away the write that just succeeded. In an exam
  // this is the worst place of the three to lose a highlight silently.
  const condemned = idsToDelete(doomed, (data as { id: string }).id);
  if (condemned.length > 0) {
    const { error: deleteError } = await supabase
      .from("mock_annotations")
      .delete()
      .in("id", condemned)
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .eq("question_id", questionId);
    if (deleteError) throw deleteError;
  }

  return toAnnotation(data as AnnotationRow);
}

export async function setMockAnnotationStyle(
  annotationId: string,
  colour: AnnotationColour,
  underline: AnnotationUnderline
): Promise<void> {
  const userId = await getCurrentUserId();
  if (!isColour(colour) || !isUnderline(underline)) {
    console.warn("[mock-annotations] refused an unknown colour or underline", { colour, underline });
    return;
  }
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("mock_annotations")
    .update({ colour, underline_style: underline, updated_at: new Date().toISOString() })
    .eq("id", annotationId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function setMockAnnotationNote(annotationId: string, note: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const trimmed = note.trim().slice(0, MAX_NOTE_CHARS);
  const { error } = await supabase
    .from("mock_annotations")
    .update({ note: trimmed || null, updated_at: new Date().toISOString() })
    .eq("id", annotationId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function removeMockAnnotation(annotationId: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("mock_annotations").delete().eq("id", annotationId).eq("user_id", userId);
  if (error) throw error;
}

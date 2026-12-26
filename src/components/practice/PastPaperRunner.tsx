"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { RidgeLine } from "@/components/climb/RidgeLine";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "@/components/app/icons";
import { CalculatorIcon, ChevronUpIcon, CloseIcon, ReferenceIcon } from "@/components/practice/exam-icons";
import {
  BACK_BUTTON,
  BarButton,
  BottomBar,
  MAIN_BUTTON,
  QuestionBar,
} from "@/components/practice/QuestionBar";
import {
  CALCULATOR_ROOM,
  DesmosCalculator,
  prefetchDesmosNow,
} from "@/components/practice/DesmosCalculator";
import { ReferenceSheet } from "@/components/practice/ReferenceSheet";
import { QuestionNavigator } from "@/components/practice/QuestionNavigator";
import { PaperSectionView } from "@/components/practice/PaperSectionView";
import { PAST_PAPER_SUBJECT_LABEL } from "@/lib/past-paper-subject";
import { useLocale, useT } from "@/lib/i18n/client";
import { keepMarksDrawnMeanwhile } from "@/lib/annotation-replace";
import { failedPaperSave } from "@/lib/past-paper-save";
import { markPastPaperAnswerShown, submitPastPaperAnswer } from "@/lib/past-papers-answer";
import type {
  PaperNeighbour,
  PastPaperQuestion,
  PastPaperSectionKind,
  PastPaperSubject,
} from "@/lib/past-papers";
// From the pure module, never from past-papers.ts: this is a "use client" file
// and src/lib/past-papers.ts holds the service-role Supabase client behind
// `server-only`, so only its TYPES may ever be named here.
import type { SatTopExplanation } from "@/lib/paper-explanations";
import { useFocusMode } from "@/components/practice/useFocusMode";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BugReportModal } from "@/components/app/BugReportModal";
import { AnnotatableHtml, type HighlightRequest } from "@/components/practice/AnnotatableHtml";
import { NotesPanel } from "@/components/practice/NotesPanel";
import {
  getPastPaperAnnotationsForQuestions,
  savePastPaperHighlight,
  setPastPaperAnnotationStyle,
  setPastPaperAnnotationNote,
  removePastPaperAnnotation,
  type Annotation,
  type AnnotationTarget,
  type AnnotationColour,
  type AnnotationUnderline,
} from "@/lib/past-paper-annotations";

// The Past Papers question runner - a deliberately smaller sibling of
// QuestionScreen. No timer, no mark-for-review, no scored exam chrome: this is
// untimed content practice in a labelled legacy format
// (SAT-TOP-BUILD-SPEC-v2.md section D), not a mock. It reuses QuestionBody
// (CLAUDE.md non-negotiable #8: fix the renderer, never build a second one)
// for the exact same MathML/HTML rendering the digital bank gets.
//
// "Smaller sibling" used to be doing a lot of quiet work in that sentence.
// Four things a student gets in the question bank were not missing by design,
// they were simply never wired up here: cross-out was passed a hardcoded
// `new Set()` so the circles could never do anything, the ABC show/hide toggle
// was pinned to `false`, there was no focus mode, and there was no way to
// report a bad question at all. All four are the components QuestionScreen
// already uses, wired the same way, so a student who learns the controls on
// one screen has learned them on both. What is still genuinely absent, and
// why, is written where each one would have gone.
//
// A fifth is now wired too: HIGHLIGHTING AND NOTES. This one was absent for a
// harder reason than the other four - question_annotations.question_id is a
// foreign key to public.questions, so pointing practice's toolbar at a
// past-paper question would have failed a foreign-key check on every save: a
// highlighter that looks like it works and silently loses the student's notes.
// past_paper_annotations exists now, so the SAME AnnotatableHtml toolbar and
// the SAME NotesPanel run here, against lib/past-paper-annotations.ts instead
// of lib/annotations.ts. Nothing in the renderer is forked.

// A module-level constant, not an inline `[]`. A fresh array literal would be
// a new identity on every render, and AnnotatableHtml repaints its DOM
// whenever `annotations` changes - which would wipe the student's in-progress
// text selection on any unrelated state change, a Next press or a re-pick
// included. Same reasoning as QuestionScreen's own NO_ANNOTATIONS.
const NO_ANNOTATIONS: Annotation[] = [];

// ONE BLOCK'S MARKS - AND THE SAME ARRAY AS LAST TIME WHENEVER THEY DID NOT
// CHANGE.
//
// AnnotatableHtml repaints its block whenever the array it is handed is a new
// one, and a repaint is an innerHTML rewrite that re-lays-out every equation
// in the block. A plain .filter() is a new array on every call, so one
// highlight, restyle, note or delete on ONE stem used to rebuild all 58 stems
// of a Math paper and the passage with them - and the arrival of the group's
// highlights did it once more, just as the paper appeared. Now:
//
//   no marks for this block     the one shared NO_ANNOTATIONS, every time
//   every mark is this block's  the question's own list, as it is
//   a mix                       a filtered copy. Only the anchor owns both
//                               kinds (it holds the passage's marks), plus
//                               the odd row saved before passages were grouped
//
// Module scope with its types in the signature and none in the body, so
// tests/papers-annot-smoothness.test.ts can lift it out and run it.
function rowsForTarget(rows: Annotation[] | undefined, target: AnnotationTarget): Annotation[] {
  if (!rows || rows.length === 0) return NO_ANNOTATIONS;
  const kept = rows.filter((a) => a.target === target);
  if (kept.length === 0) return NO_ANNOTATIONS;
  return kept.length === rows.length ? rows : kept;
}

// THE SAME RULE FOR THE THREE EDIT-IN-PLACE HANDLERS. Restyle, note and delete
// do not know which question owns the row, so they map across every
// question's list (see mapLoadedRows) - and a .map() hands back a new array
// even for the lists it did not touch. Each list is kept exactly as it was
// unless something in it actually changed; when nothing changed anywhere, the
// same object comes back and the screen does not re-render at all.
function keepUnchangedRows(
  byQuestion: Record<string, Annotation[]>,
  fn: (rows: Annotation[]) => Annotation[]
): Record<string, Annotation[]> {
  const next = { ...byQuestion };
  let changed = false;
  for (const [id, rows] of Object.entries(byQuestion)) {
    const mapped = fn(rows);
    if (mapped.length === rows.length && mapped.every((row, i) => row === rows[i])) continue;
    next[id] = mapped;
    changed = true;
  }
  return changed ? next : byQuestion;
}

// A mark that has been DRAWN but whose row the server has not minted yet. The
// prefix is how every id is checked before it is posted, so an invented one
// never goes out as though it were real: the three edit handlers resolve the
// id they are handed and keep a still-pending one on the client, and a new
// highlight's replaceIds go through splitReplaceIds.
const PENDING_PREFIX = "pending-";
function isPendingAnnotationId(id: string): boolean {
  return id.startsWith(PENDING_PREFIX);
}

// WHAT A NEW HIGHLIGHT CAN TELL THE SERVER TO DELETE.
//
// A highlight drawn over others names them (replaceIds), and the server
// deletes them once the new row is upserted. One of them can be a mark drawn
// a moment ago whose own save is still in flight, named by its pending id -
// and Postgres refuses "pending-1" in a uuid column. That refusal comes AFTER
// the upsert, so a highlight that HAD saved was taken back off the screen and
// reported as failed. So each id goes out as the row it is now (`sendable`),
// and one with no row yet is held back (`waiting`): when its own save answers
// it waits for the covering save, then deletes its row only if that save
// stored a different row - if the covering save failed, the mark is shown
// again instead. See swallowedPendingRef.
//
// Module scope with its types in the signature and none in the body, so
// tests/lm-papers-note-rename.test.ts can lift it out and run it.
type ReplaceIdSplit = { sendable: string[]; waiting: string[] };
function splitReplaceIds(
  replaceIds: readonly string[],
  resolved: ReadonlyMap<string, string>
): ReplaceIdSplit {
  const current = replaceIds.map((id) => resolved.get(id) ?? id);
  return {
    sendable: current.filter((id) => !isPendingAnnotationId(id)),
    waiting: current.filter((id) => isPendingAnnotationId(id)),
  };
}

// WHAT A SWALLOWED MARK'S SAVE LEAVES ON THE SERVER, once the later highlight
// that swallowed it has stored a row over the same words: its own row, or -
// when its own save did not store - the rows it had swallowed in turn, which
// that failed write never deleted. Never the covering row itself. The save is
// an upsert on the span, so a later highlight over exactly these words is
// handed THIS mark's row back, and deleting it would delete that highlight.
//
// Module scope for the same reason as splitReplaceIds.
function leftoverRowIds(createdId: string | null, sent: string[], coveringId: string): string[] {
  return (createdId !== null ? [createdId] : sent).filter((id) => id !== coveringId);
}

// What the student changed on a mark while its save was still in flight - see
// pendingEditsRef. Only the latest of each kind matters: it is what the mark
// is wearing, and what its row must end up holding.
type PendingEdits = {
  note?: string;
  style?: { colour: AnnotationColour; underline: AnnotationUnderline };
};

// THE SELECTION THAT WOULD NOT GO AWAY.
//
// The owner, with a screenshot of Paper Mode painted end to end in selection
// blue - the passage, the headings, every answer choice, the buttons:
//
//   "when this kind of thing happens when everything is parsed or covered or
//    whatever, it should go away wherever I click man, that kind of thing
//    should not happen this is so frustrating especially if the student cannot
//    make it go away"
//
// WHAT IT ACTUALLY IS, measured in Chrome rather than reasoned about. It is an
// ordinary browser text selection - nothing in the app paints it, and the
// highlight layer is not involved. Chrome collapses a selection on mousedown
// ONLY when the press lands on SELECTABLE content. With a whole-container
// selection in place:
//
//   press a <button>                     selection SURVIVES  (376 -> 376 chars)
//   press a user-select:none element     selection SURVIVES  (376 -> 376)
//   press plain selectable text          selection cleared   (376 -> 0)
//   press an empty selectable <div>      selection cleared   (376 -> 0)
//
// Paper Mode is almost entirely the first two. Every answer choice is a
// <button>; so are Check, Show the answer, the cross-out circles, the
// Directions toggle, the passage tabs and every control in the header bar. The
// passage's own question markers and line numbers are user-select:none in
// globals.css. So a student who drags across the screen by accident and then
// taps an answer to get on with it has picked the one gesture that CANNOT
// clear it, and nothing on screen tells them to press the prose instead.
//
// WHAT THIS IS NOT ALLOWED TO BE. Turning selection off would end the
// complaint and end highlighting with it - selecting passage text is how a
// student makes a highlight on this screen, and there is a three-pen toolbar,
// a notes panel and a whole annotations table behind that. So this does not
// forbid selecting; it makes a plain press do what a press on prose already
// does.
//
// Three presses are deliberately left alone:
//   * anything but the primary button - a right-click on a selection is how a
//     student copies it, and clearing it first would delete the thing they
//     were about to copy;
//   * a shift-press, which EXTENDS a selection rather than ending one;
//   * the highlight toolbar, which is on screen because of the selection it
//     is about to act on. (That last one is a courtesy, not a correctness
//     requirement: AnnotatableHtml's buttons work off the span they captured
//     when the toolbar opened, not off the live selection.)
//
// Module scope, so it is one function for the life of the page: the effect
// that adds it removes that same function, however often this screen
// re-renders - and it does on every answer and every highlight. (A grid-in
// keystroke used to re-render it too; it no longer does - see sprDraftsRef.)
function clearStuckSelection(event: PointerEvent): void {
  if (event.button !== 0) return;
  if (event.shiftKey) return;
  const target = event.target as Element | null;
  if (target?.closest?.('[data-highlight-strip]')) return;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
  selection.removeAllRanges();
}

// THE PRINTED SHAPE OF A 2017-2020 PAPER SAT, which the app otherwise has no
// way to know.
//
// getSectionNeighbours computes `total` from the rows that were IMPORTED, never
// from what the booklet holds - so 2017-06-usa, whose Reading test stops after
// three of its five passages, reports "3 of 3" and this runner printed STOP at
// the end of it: "Do not turn to any other section", after 32 of the test's 52
// questions. The same screen is scrupulous one level down, naming every single
// question the transcription could not supply, which is what made the silence
// here read as the app not knowing rather than the app not saying.
//
// Reading is five passages, Writing and Language four, Math one unit of 58 -
// the same shape SECTION_CLOCK encodes as 52 / 44 / 58 questions.
const PRINTED_UNITS: Record<PastPaperSubject, number> = { reading: 5, writing: 4, math: 1 };

// The printed Math test is two tests, and the first 20 of its 58 questions are
// the one without a calculator. This screen has a calculator, so it says so.
const NO_CALCULATOR_QUESTIONS = 20;

// A HEADING THAT CONTRADICTS THE NUMBER ON ITS OWN CARD.
//
// A math section here is the 20-question no-calculator test and the
// 38-question calculator test as one 58-question unit, so positions run 1-58.
// Ten calculator-test stems still carry the printed booklet's own numbering
// inside them - 2017-10-usa-math-057 opens "Questions 37 and 38 refer to the
// following information." while the blue chip above that very sentence says
// 57. The offset is exactly +20 every time, because the calculator test is
// numbered from 1 on paper. 2017-01 was transcribed the other way and is
// already continuous, so it must come out of here untouched.
//
// FIXED IN THE RENDERER, NOT THE DATA (CLAUDE.md #8). The ten stems are
// FAITHFUL to the booklet; it is this app that renumbered the unit, and it
// renumbered the chip without renumbering the sentence. Nothing is invented:
// the sentence keeps every word and only the two numerals move onto the
// numbering already on screen.
//
// THE OFFSET IS DERIVED, NOT THE CONSTANT 20. For each printed span, the
// offset is (position of the FIRST question carrying that heading) minus its
// printed start. That reads +20 for the calculator test and 0 for 2017-01, and
// it survives the awkward case: 2018-10-usa-math-033 carries "Questions 13 and
// 14" while -034 does not (its stem says "see the graph accompanying the
// previous question"), so a rule that counted how many questions repeat the
// heading would have left that one wrong.
//
// Two guards against inventing numbers: nothing moves when the offset is zero,
// and nothing moves unless BOTH renumbered values exist as positions in this
// section.
//
// One cost, stated rather than hidden: an annotation's offsets are character
// counts into the plain text of a block, so a stem where "5 and 6" becomes
// "25 and 26" shifts every offset after it by two. That affects highlights
// saved on nine math STEMS before this change, and AnnotatableHtml drops a
// highlight whose quoted text no longer matches rather than painting it on the
// wrong words.
//
// Module scope with its types in the signature and none in its body, so
// tests/paper-mode-phone.test.ts can lift it out and run it against the real
// 2017-01 paper - a "use client" file cannot be imported by the suite.
type SharedHeadingItem = { id: string; position: number; stemHtml: string };
function renumberSharedHeadings(items: SharedHeadingItem[]): Map<string, string> {
  // Declared inside, so the lifted copy is self-contained and so the /g
  // regex's lastIndex can never be inherited from another call.
  const heading =
    /(Questions(?:\s|&nbsp;)+)(\d+)((?:\s|&nbsp;)*(?:and|-|–|—|to)(?:\s|&nbsp;)*)(\d+)((?:\s|&nbsp;)+refer(?:\s|&nbsp;)+to(?:\s|&nbsp;)+the(?:\s|&nbsp;)+following)/gi;
  const positions = new Set(items.map((q) => q.position));
  const firstAt = new Map();
  for (const q of items) {
    heading.lastIndex = 0;
    let match = heading.exec(q.stemHtml);
    while (match) {
      const key = match[2] + "-" + match[4];
      if (!firstAt.has(key)) firstAt.set(key, q.position);
      match = heading.exec(q.stemHtml);
    }
  }
  const out = new Map();
  for (const q of items) {
    heading.lastIndex = 0;
    const rewritten = q.stemHtml.replace(heading, (whole, lead, a, join, b, tail) => {
      const from = Number(a);
      const to = Number(b);
      if (to <= from) return whole;
      const first = firstAt.get(from + "-" + to);
      if (first === undefined) return whole;
      const offset = first - from;
      if (offset === 0) return whole;
      if (!positions.has(from + offset) || !positions.has(to + offset)) return whole;
      // Rebuilt from the captured parts rather than patched with a string
      // replace, which on "Questions 5 and 6" would have to guess which "5" it
      // meant.
      return lead + String(from + offset) + join + String(to + offset) + tail;
    });
    if (rewritten !== q.stemHtml) out.set(q.id, rewritten);
  }
  return out;
}

type PerQuestionState = {
  selectedChoice: string | null;
  // "Checked, judged, and now revealed". The `solved` flag is derived from it,
  // so writing it discloses the answer - which is why handlePick must not.
  isCorrect: boolean | null;
  // WHAT THE SERVER SAID, which is a different question from what the screen
  // is allowed to show. The submit on every pick returns a verdict and this is
  // where it is kept. Nothing in the reveal path reads it; only the
  // end-of-section score and its tiles do, and by then the section is over.
  //
  // Without it the summary counted isCorrect while its own "finished?" test
  // counted picks, so a student who answered all eleven correctly and never
  // pressed Check saw 0 / 11 with every tile red - and 11 / 11 after a reload,
  // once the server's verdicts came back through initialAttempts.
  serverCorrect: boolean | null;
  checked: boolean;
  // Per question, not per screen: an entire group is on display at once here,
  // so a failure has to point at the question it belongs to.
  saveFailed: boolean;
  // What did not arrive after Check (the choice) or "Show the answer" (null,
  // there is no new answer), kept so that one tap can send it again. See
  // sendCheck and sendShown.
  unsent: { choice: string | null; sending: boolean } | null;
  // Check has been pressed on a grid-in and the server has not answered yet.
  // Nothing else on this screen waits on the network to respond to a tap -
  // multiple choice is judged locally - so this is the only control that had
  // no way to acknowledge being pressed.
  checking: boolean;
  // EVERY option this student has tried and got wrong on this question, not
  // just the latest. Crossing wrong answers off IS the work of a
  // multiple-choice question, and erasing the last one the moment they picked
  // again threw that work away.
  wrongChoices: string[];
  // They asked to be shown. Distinct from getting it right, and the only other
  // thing that discloses the answer.
  gaveUp: boolean;
};

// Tried in any way: picked, checked, missed, or asked to be shown.
function hasAnswer(st: PerQuestionState | undefined): boolean {
  return Boolean(st?.checked || st?.selectedChoice || (st?.wrongChoices?.length ?? 0) > 0);
}

export function PastPaperRunner({
  // sectionKind is still part of the props the page passes, but the layout no
  // longer branches on rw vs math - whether the group HAS a passage is what
  // decides one column or two, which is the real distinction.
  //
  // subject IS read, and has to be: 'rw' covers two tests whose printed
  // directions differ, and the directions are the part of the furniture that
  // tells a student what they are being asked to do.
  subject,
  questions,
  satTopExplanations = {},
  initialAttempts,
  initialIndex,
  backHref,
  backLabel,
  previousSection = null,
  nextSection = null,
  otherSubject = null,
  paperTitle,
  sectionPosition = 1,
  sectionTotal = 1,
}: {
  sectionKind: PastPaperSectionKind;
  subject: PastPaperSubject;
  questions: PastPaperQuestion[];
  // SAT TOP'S OWN EXPLANATIONS, KEYED BY QUESTION ID - AND USUALLY EMPTY.
  //
  // Read for the whole section in one query on the server
  // (getSectionSatTopExplanations). Most questions have no row and never will
  // until the backfill has run for them, which is why the default is {} and
  // why the slot below resolves a miss to null: an absent explanation must
  // draw nothing whatsoever, not an empty box and not a placeholder.
  //
  // A plain object rather than a Map because this crosses the server/client
  // boundary and has to survive React's serialisation.
  satTopExplanations?: Record<string, SatTopExplanation>;
  initialAttempts: Record<
    string,
    { selectedChoice: string | null; isCorrect: boolean | null; revealed: boolean; shown: boolean }
  >;
  initialIndex: number;
  backHref: string;
  backLabel: string;
  // The neighbouring passages of the same printed booklet. Null at either end.
  previousSection?: PaperNeighbour | null;
  nextSection?: PaperNeighbour | null;
  // The same paper's other subject, when it has one.
  otherSubject?: PaperNeighbour | null;
  // The paper being sat, e.g. "May 2017 USA". Rendered INSIDE this component on
  // purpose: paper mode covers everything the page draws around it, so a
  // heading left on the page is a heading the student never sees.
  paperTitle: string;
  sectionPosition?: number;
  sectionTotal?: number;
}) {
  const t = useT();
  const locale = useLocale();
  // THE PASSAGE GROUP, not the question, is what this screen now navigates.
  //
  // The printed paper says "Questions 1-10 are based on the following
  // passage", and the owner asked twice for that atmosphere: passage on the
  // left, its questions stacked and scrolled on the right. Paginating one
  // question at a time was the wrong model - question 4 of a Reading set is
  // routinely "which choice provides the best evidence for the answer to the
  // previous question", which is close to unanswerable when the previous
  // question is hidden behind a button.
  //
  // Grouping is by CONSECUTIVE identical stimulus rather than by section.
  // Measured against the live bank first: every Reading section carries one
  // distinct stimulus across its 10-11 questions except
  // 2017-05-usa-reading-p2, which has 20 questions and two - a paired-passage
  // sitting. Assuming one passage per section would have printed the first
  // passage above the second passage's questions. Math sections carry no
  // stimulus at all (measured: max length 0 across all three), so they fall
  // out of this as a single group with a null passage, which
  // PaperSectionView renders as the one scrolling column the printed math
  // section actually is.
  const groups = useMemo(() => {
    const out: { passage: string | null; questions: PastPaperQuestion[] }[] = [];
    for (const q of questions) {
      const passage = q.stimulusHtml ?? null;
      const last = out[out.length - 1];
      if (last && last.passage === passage) last.questions.push(q);
      else out.push({ passage, questions: [q] });
    }
    return out;
  }, [questions]);

  const [groupIndex, setGroupIndex] = useState(() => {
    // initialIndex is a QUESTION index (the resume point). Land on whichever
    // group contains it rather than dropping the student at the top.
    const target = questions[initialIndex]?.id;
    if (!target) return 0;
    const found = groups.findIndex((g) => g.questions.some((q) => q.id === target));
    return found === -1 ? 0 : found;
  });
  // AND SCROLL TO THE QUESTION, not just to the group that contains it.
  //
  // Picking the group above is most of resume, and for a Reading passage it is
  // all of it - those groups are 10-11 questions and the whole set is on one
  // screen. It is not enough for Math, which is ONE group of up to 58
  // questions: a student who stopped at question 30 came back to question 1
  // and had to scroll past everything they had already done to find their
  // place, every single time.
  //
  // Once, on mount, and only when there is somewhere to go - re-running it on
  // a group change would yank the page while the student is reading. "start"
  // rather than "center" so the question sits where the eye expects the next
  // thing to be, and the passage above it stays reachable by scrolling up.
  const resumePosition = questions[initialIndex]?.position;
  useEffect(() => {
    if (!resumePosition || initialIndex === 0) return;
    document
      .getElementById(`paper-question-${resumePosition}`)
      ?.scrollIntoView({ block: "start" });
    // Deliberately mount-only: the resume point does not change while the
    // student works, and depending on it would re-scroll on every re-render
    // that touched it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One draft per question, not one for the screen: every question in the
  // group is on screen at once now, so a single shared string would have made
  // typing into question 3's grid-in also fill questions 4 and 5.
  //
  // A REF, NOT STATE. This was useState, so every character typed into a
  // grid-in re-rendered this whole runner and, through it, every card of a
  // 58-question Math paper - typing 3/4 on the cheap phones this is built for
  // felt sticky. The box now keeps its own draft (PaperGridIn, in
  // PaperSectionView) and reports each keystroke here. Nothing reads this map
  // while the student types: a box reads it once, when it mounts
  // (sprValueFor), and the two saves read it after the keystrokes they need
  // to see - flushDraft on blur, which saves a changed draft, and handleCheck
  // on Check, which saves and reveals.
  const sprDraftsRef = useRef<Record<string, string>>({});
  const [states, setStates] = useState<Record<string, PerQuestionState>>(() => {
    const map: Record<string, PerQuestionState> = {};
    for (const q of questions) {
      const a = initialAttempts[q.id];
      // RESUMING MUST NOT GIVE THE ANSWER AWAY.
      //
      // This used to be `checked: a != null && a.selectedChoice != null` -
      // any saved attempt counted as checked. That was harmless when checked
      // meant only "locked", and became a real bug the moment checked also
      // drove the explanation: a student returning to a section saw the
      // answer and the full rationale on every question they had ever tried,
      // including ones they got WRONG and had not asked to see. The owner hit
      // exactly that - "explanation has been inherent attached and I cannot
      // check the first question".
      //
      // So resume restores what actually happened:
      //   got it right  -> solved, revealed, locked. Nothing to re-do.
      //   got it wrong  -> that option comes back STRUCK and the question is
      //                    still open. Their earlier miss is remembered, the
      //                    answer is not disclosed, and Check still works.
      //
      // AND "got it right" HAS TO MEAN "was told so", not "the server happens
      // to have recorded a correct answer". A pick writes is_correct too
      // (CLAUDE.md non-negotiable #5 - the answer saves the instant it is
      // given), so resuming on is_correct alone handed the correct option and
      // the full rationale to a student who had marked a whole passage
      // without checking any of it, which is exactly how the printed paper is
      // meant to be worked. checked_at is what separates the two; see
      // migration 20260907120000.
      // AND THE SAME GUARD ON BOTH BRANCHES, or the rule only half exists.
      // "Got it wrong" also has to mean "was told so". This line was the one
      // that did not check `revealed`, so a student who marked a whole Reading
      // passage the printed way - all ten, then check them at the end - and
      // closed the tab came back to find every question they had missed
      // already judged for them: "Not quite - try another" in red, their
      // option struck through, and the "Show the answer" door open, on
      // questions they had never checked. The half that was guarded stayed
      // silent, so the screen was effectively pointing at the answers to go
      // back and change. An unchecked miss now falls through to pendingPick
      // and resumes exactly as an unchecked correct pick does.
      //
      // AND A STUDENT WHO ASKED TO SEE THE ANSWER HAS SEEN IT. That question
      // comes back shown, never solved, even if the pick they left standing
      // was the right one.
      const shownBefore = a?.shown === true;
      const solvedBefore = a?.isCorrect === true && a.revealed === true && !shownBefore;
      const missedBefore =
        a?.selectedChoice != null && a.isCorrect === false && a.revealed === true;
      // Answered but never checked: bring the answer back so they do not lose
      // their work, and leave the explanation shut.
      const pendingPick =
        !solvedBefore && !missedBefore && a?.selectedChoice != null ? a.selectedChoice : null;
      map[q.id] = {
        selectedChoice: solvedBefore ? a!.selectedChoice : pendingPick,
        // FROM THE REVEAL DECISION, NOT FROM THE COLUMN. isCorrect is the
        // reveal flag - `solved` derives from it (below), and `solved` drives
        // both `locked` and `revealAnswer` in PaperSectionView. Writing the
        // server's verdict straight into it re-opened the exact disclosure
        // `checked` had just been gated to prevent: a student who marked a
        // whole passage without checking it came back to find every question
        // they happened to get right already revealed AND locked, unable to
        // press Check. serverCorrect below keeps the real verdict, which is
        // what the score counts, so nothing is lost by leaving this null.
        isCorrect: solvedBefore ? true : missedBefore ? false : null,
        serverCorrect: a?.isCorrect ?? null,
        checked: solvedBefore || shownBefore,
        saveFailed: false,
        unsent: null,
        checking: false,
        wrongChoices: missedBefore ? [a!.selectedChoice as string] : [],
        gaveUp: shownBefore,
      };
    }
    return map;
  });
  // Cross-outs for the WHOLE section, keyed by question id - not just the
  // question on screen. Same shape and same reasoning as QuestionScreen's
  // eliminatedMap: paging back to a question the student already marked up
  // has to show the same marks rather than a blank slate, and keying by id is
  // also what stops one question's crossings from bleeding onto the next.
  //
  // Client-only, unlike practice: past_paper_attempts has no eliminated
  // column and there is no past-papers session row to hang one off (see
  // supabase/migrations/20260808110000_create_past_paper_attempts_table.sql),
  // so these live for the visit and no further. That is a data-model gap, not
  // a deliberate difference - do not "fix" it by writing crossings into the
  // answer column.
  const [eliminatedMap, setEliminatedMap] = useState<Record<string, string[]>>({});
  // The ABC switch on the strip. Off until it is asked for, as on every other
  // question screen, and deliberately NOT reset per question - a student who
  // turned the cross-out circles on wants them on for the whole sitting.
  const [eliminateVisible, setEliminateVisible] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  // The Math tools, the same two practice and the mock exam have.
  const mathTools = subject === "math";
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [calculatorEverOpened, setCalculatorEverOpened] = useState(false);
  const [calculatorDocked, setCalculatorDocked] = useState(true);
  const [referenceOpen, setReferenceOpen] = useState(false);
  // The list of questions: null while it is closed, else the index of the
  // question it marks as the one in view (-1 for none).
  const [navigatorAt, setNavigatorAt] = useState<number | null>(null);
  // Highlights are stored WITH the question they were loaded for, rather than
  // in a bare array cleared by an effect on every question change. Two reasons,
  // both copied from QuestionScreen: clearing synchronously inside an effect is
  // the cascading render react-hooks/set-state-in-effect rejects, and tagging
  // the rows makes it structurally impossible to paint one question's
  // highlights onto another's passage in the moment between pressing Next and
  // the new read arriving. That matters more here than in practice, because
  // this runner holds the WHOLE section in memory and pages between questions
  // with no fetch in between - without the tag there is no natural gap in which
  // the old rows would have been dropped.
  const [loadedAnnotations, setLoadedAnnotations] = useState<{
    key: string;
    byQuestion: Record<string, Annotation[]>;
  }>({ key: "", byQuestion: {} });
  // Which note card the caret should jump to. Carries a counter as well as an
  // id, so pressing the note button twice on the SAME highlight focuses it
  // twice - with the id alone the second press would not change the prop and
  // the panel would have nothing to react to.
  const [noteFocus, setNoteFocus] = useState<{ id: string; nonce: number } | null>(null);
  // WHEN A MARK OR A NOTE DOES NOT REACH THE SERVER, SAY SO.
  //
  // Every annotation write on this screen was fired as `void handler(...)` and
  // every handler awaited a server action that throws on any Supabase error.
  // There is no unhandledrejection listener anywhere in src/, so a failure on
  // Uzbek mobile data went nowhere at all: nothing appeared, nothing was said,
  // and the student tapped again. A failed ANSWER already tells them ("That
  // answer did not save"); their own notes were the one thing that could
  // vanish in silence.
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  // The counter behind a pending mark's client-side id. A ref, not state:
  // bumping it must not re-render, and react-hooks/purity rejects Date.now()
  // reachable from render for the same reason noteFocusNonceRef exists.
  const pendingIdRef = useRef(0);
  // Pending marks the student took away again before the server answered. The
  // reconcile below reads it so a highlight they deleted does not come back,
  // and so the row that was nevertheless created gets deleted rather than
  // reappearing on the next visit.
  const removedPendingRef = useRef<Set<string>>(new Set());
  // WHICH PENDING MARK BECAME WHICH STORED ROW (pending id -> stored id).
  //
  // A mark's own popover offers the note button from the moment it is drawn,
  // so a note card can be open - and typed into - when the save answers and
  // the stored row takes the pending one's place. Two readers need the pairs,
  // at two different times, which is why they are kept twice:
  //
  //   resolvedIdsRef  the edit handlers, at the moment they run. NotesPanel's
  //                   save is debounced and a popover stays open, so either
  //                   can arrive after the swap still naming the pending id.
  //                   Resolved here, it reaches the stored row instead of
  //                   being dropped as a mark with no row yet. A ref because
  //                   those calls come from closures made renders ago, which
  //                   would see state from before the swap.
  //   renamedIds      NotesPanel, while rendering. It keys each card by the
  //                   first id its mark had, so the card's draft, its pending
  //                   save and its textarea - caret included - outlive the
  //                   swap. Keyed by the new id instead, the card came back
  //                   empty, or vanished, at the moment the save landed.
  //
  // Both are written in one place, handleSaveHighlight's success branch. One
  // entry per highlight saved on this visit.
  const resolvedIdsRef = useRef<Map<string, string>>(new Map());
  const [renamedIds, setRenamedIds] = useState<ReadonlyMap<string, string>>(() => new Map());
  // A note or a colour given to a mark while its save was in flight. There is
  // no row to write it to yet, so it waits here, keyed by the pending id, and
  // handleSaveHighlight sends it the moment the row exists. It cannot live on
  // the pending row alone: the swap replaces that row with the server's, which
  // has never heard of it, so a note kept only there was wiped off the screen
  // at the swap and never written anywhere. Dropped with the mark when the
  // save fails or the mark is deleted first.
  const pendingEditsRef = useRef<Map<string, PendingEdits>>(new Map());
  // PENDING MARKS A LATER HIGHLIGHT SWALLOWED BEFORE THEIR OWN SAVE ANSWERED,
  // each with a promise of what became of the save that swallowed it: the id
  // of the stored row that now covers the mark's words, or null when that save
  // did not store and put the mark back on the screen.
  //
  // The later save could not name the mark's row - there was none yet (see
  // splitReplaceIds) - so the mark's own save reads this when it answers, and
  // waits for that verdict before it does anything: covered, its row is
  // deleted rather than shown (leftoverRowIds); put back, it carries on as an
  // ordinary save. It cannot decide sooner. Deleting at once would delete the
  // later highlight too when the upsert hands that highlight this row back,
  // and would leave a mark the failed save put back on screen with no row.
  const swallowedPendingRef = useRef<Map<string, Promise<string | null>>>(new Map());
  // A plain incrementing counter rather than Date.now(): react-hooks/purity
  // flags Date.now() as an impure call reachable from render.
  const noteFocusNonceRef = useRef(0);

  const group = groups[groupIndex];
  // The anchor is the first question of the group, and it is where the
  // PASSAGE's highlights live. The passage is one piece of text shown once,
  // but past_paper_annotations rows are keyed by question_id, so something has
  // to own them. Anchoring to the first question also repairs a real oddity
  // pagination was hiding: a highlight drawn on the passage while question 3
  // was on screen was stored against question 3 and then vanished on question
  // 4 - the same passage, the same words, no mark. Now there is one passage on
  // screen and one owner for its marks.
  const anchorId = group.questions[0].id;
  const isLastGroup = groupIndex === groups.length - 1;
  const isFirstGroup = groupIndex === 0;
  // Mirrors eliminatedMap so a rapid second click sees the first one's result.
  // toggleEliminate writes it synchronously; this effect re-syncs it whenever
  // the map changes for any other reason, so the ref can never drift from the
  // state it shadows. Without it, two crosses in quick succession both compute
  // from the same stale render value and the second silently undoes the first -
  // the exact bug QuestionScreen.toggleEliminate documents.
  const eliminatedMapRef = useRef(eliminatedMap);
  useEffect(() => {
    eliminatedMapRef.current = eliminatedMap;
  }, [eliminatedMap]);

  // THE SCOPING RULE, unchanged in substance: rows are only ever handed to the
  // renderer when they were loaded for the GROUP now on screen. Offsets are
  // character counts into a specific block, so a row from another question
  // would land on whatever words happen to sit at the same positions here.
  // The unit is the group rather than the question only because the group is
  // what is now on screen.
  const groupRows = useMemo(
    () => (loadedAnnotations.key === anchorId ? loadedAnnotations.byQuestion : null),
    [loadedAnnotations, anchorId]
  );
  // The passage's marks, owned by the anchor. Split once here rather than in
  // the render callback: a fresh .filter() every render is a new array
  // identity every render, and AnnotatableHtml repaints its DOM whenever that
  // prop changes - wiping the student's in-progress selection on any unrelated
  // state change.
  //
  // AND KEYED ON THE ANCHOR'S OWN ROWS, not on groupRows. groupRows is a new
  // object whenever ANY question's marks change, so depending on it rebuilt
  // this array - and repainted the whole passage - for a highlight on
  // question 9's stem. See rowsForTarget for why the result keeps its
  // identity.
  const anchorRows = groupRows?.[anchorId];
  const stimulusAnnotations = useMemo(() => rowsForTarget(anchorRows, "stimulus"), [anchorRows]);
  const anchorStemAnnotations = useMemo(() => rowsForTarget(anchorRows, "stem"), [anchorRows]);
  // Every stem's marks, pre-split per question for the same identity reason.
  // The map itself is rebuilt whenever any question's marks change, but each
  // stem's ARRAY is the one it had before unless its own marks changed - and
  // the array is what AnnotatableHtml compares, so only that stem repaints.
  const stemAnnotationsByQuestion = useMemo(() => {
    const map: Record<string, Annotation[]> = {};
    for (const q of group.questions) {
      map[q.id] =
        q.id === anchorId ? anchorStemAnnotations : rowsForTarget(groupRows?.[q.id], "stem");
    }
    return map;
  }, [groupRows, group, anchorId, anchorStemAnnotations]);
  // Flattened for the notes panel, which shows what the student wrote across
  // this whole passage rather than per question.
  const annotations = useMemo(
    () => (groupRows ? Object.values(groupRows).flat() : NO_ANNOTATIONS),
    [groupRows]
  );

  // Loaded per GROUP, on demand, rather than for the whole section up front.
  // A 58-question math section would otherwise mean 58 reads before anything
  // appeared, to draw marks on 57 questions nobody is looking at. A group is
  // 10-11 reads in one Promise.all, which is the round trip moving between
  // passages costs. The runner already has every question's TEXT in memory.
  useEffect(() => {
    let cancelled = false;
    const ids = group.questions.map((q) => q.id);
    // ONE call for the whole group. This was one server action per question,
    // which for a math section - 58 questions, no stimulus, so they collapse
    // into a single group - meant 58 parallel POSTs before the paper could be
    // used, each with its own Clerk lookup.
    getPastPaperAnnotationsForQuestions(ids)
      .then((byQuestion) => {
        // The race guard. Cleanup flips this the instant the group changes, so
        // a reply for a passage the student has already left cannot paint over
        // the one they are on now.
        if (cancelled) return;
        // Joined with what the student has marked while it was on its way.
        const storedHere = new Set(resolvedIdsRef.current.values());
        const drawnHere = (id: string) => isPendingAnnotationId(id) || storedHere.has(id);
        setLoadedAnnotations((prev) => ({
          key: anchorId,
          byQuestion:
            prev.key === anchorId
              ? keepMarksDrawnMeanwhile(byQuestion, prev.byQuestion, drawnHere)
              : byQuestion,
        }));
      })
      .catch(() => {
        // Highlights are an aid, not the question. Failing to load them leaves
        // the passage perfectly readable and answerable.
      });
    return () => {
      cancelled = true;
    };
  }, [group, anchorId]);

  function focusNote(id: string) {
    noteFocusNonceRef.current += 1;
    // Resolved like every other press: a mark's popover stays open across the
    // swap, so its note button can still name the pending id - and NotesPanel
    // finds the card by its CURRENT id (`note-<id>`), which no longer is.
    setNoteFocus({ id: currentAnnotationId(id), nonce: noteFocusNonceRef.current });
  }

  async function handleSaveHighlight(
    ownerQuestionId: string,
    target: AnnotationTarget,
    request: HighlightRequest,
    openNote: boolean
  ) {
    // Captured before the await: the student can move to another passage while
    // the insert is in flight, and the row must be filed under the question it
    // was actually drawn on. For a passage mark that is the group's anchor;
    // for a stem mark it is that stem's own question.
    const savedFor = ownerQuestionId;
    const groupKey = anchorId;
    // PAINT FIRST. THE SERVER STILL DECIDES; IT JUST DOES NOT DECIDE ALONE.
    //
    // This used to await the insert before touching state, and the comment
    // that stood here defended it: "the server returns the row it actually
    // stored... an optimistic insert would have to invent an id and could show
    // a highlight that never saved." The first half is still true and is why
    // the pending row is REPLACED below rather than merged. The second half
    // was the whole defect. applyColour calls onSave and then dismiss(), and
    // dismiss() does removeAllRanges() - so between the tap and the server's
    // reply the student's selection is gone, the toolbar is gone, and nothing
    // has been drawn. On a queued server action over slow mobile data that is
    // one to several seconds of a pen that did nothing, and if the request
    // dropped, for ever. It is also the one annotation path that behaved this
    // way: restyle, note and delete have always painted locally first.
    //
    // So the mark is drawn immediately under a client-side id, the write goes
    // out in the same breath (CLAUDE.md rule 5 - nothing here is deferred or
    // debounced), and one of two things then happens: the stored row replaces
    // the pending one, or the pending one is taken back off the screen and the
    // student is told. What can no longer happen is nothing. (A mark a later
    // highlight swallows before this answers has already left the screen; the
    // later save decides what becomes of its row - see swallowedPendingRef.)
    pendingIdRef.current += 1;
    const pendingId = `${PENDING_PREFIX}${pendingIdRef.current}`;
    // The marks this one is about to swallow, kept so a failed save can put
    // them back. Painting optimistically means the merge happens on screen
    // before the server has agreed to it, and dropping only the pending mark
    // on failure would leave the student's earlier highlights gone from the
    // screen while they are still on the server.
    const swallowed = (groupRows?.[savedFor] ?? []).filter((a) =>
      request.replaceIds.includes(a.id)
    );
    // Only ids the server can act on go out with this save - see
    // splitReplaceIds. A mark held back is handed `covering`, which this save
    // settles through `announce` on every way out below. Its own save then
    // deletes its row only if this save stored a different one, and shows the
    // mark again if this save failed (see swallowedPendingRef).
    const { sendable, waiting } = splitReplaceIds(request.replaceIds, resolvedIdsRef.current);
    let announce: (coveringId: string | null) => void = () => {};
    const covering = new Promise<string | null>((resolve) => {
      announce = resolve;
    });
    for (const id of waiting) swallowedPendingRef.current.set(id, covering);
    const optimistic: Annotation = {
      id: pendingId,
      target,
      startOffset: request.startOffset,
      endOffset: request.endOffset,
      quotedText: request.quotedText,
      note: request.note,
      colour: request.colour,
      underline: request.underline,
    };
    // While this passage's own marks are still on their way, what is held here
    // can be the last passage's. The new mark starts this passage's list, and
    // the reply joins it (keepMarksDrawnMeanwhile).
    setLoadedAnnotations((prev) => {
      const onScreen = prev.key === groupKey ? prev.byQuestion : {};
      const kept = (onScreen[savedFor] ?? []).filter((a) => !request.replaceIds.includes(a.id));
      return {
        key: groupKey,
        byQuestion: { ...onScreen, [savedFor]: [...kept, optimistic] },
      };
    });

    let created: Annotation | null = null;
    try {
      created = await savePastPaperHighlight({
        questionId: savedFor,
        target,
        startOffset: request.startOffset,
        endOffset: request.endOffset,
        quotedText: request.quotedText,
        colour: request.colour,
        underline: request.underline,
        note: request.note,
        replaceIds: sendable,
      });
    } catch {
      // savePastPaperHighlight throws on any Supabase error, and a dropped
      // server-action POST rejects too. Both end below as a save that did not
      // store.
      created = null;
    }
    // SWALLOWED WHILE IT WAS IN FLIGHT. A later highlight took this mark off
    // the screen before this answered and could not name its row, so nothing
    // here is decided until that later save has been - see
    // swallowedPendingRef.
    const swallower = swallowedPendingRef.current.get(pendingId);
    swallowedPendingRef.current.delete(pendingId);
    const coveringId = swallower ? await swallower : null;
    if (coveringId !== null) {
      // The later highlight stored a row over these words. What this save
      // leaves under it goes, and the marks this one held back are covered by
      // that same row. Nothing reaches the screen: the mark already left it.
      pendingEditsRef.current.delete(pendingId);
      for (const id of leftoverRowIds(created?.id ?? null, sendable, coveringId)) {
        void removePastPaperAnnotation(id).catch(() => {});
      }
      announce(coveringId);
      return;
    }
    if (!created) {
      dropPendingHighlight(pendingId, savedFor, swallowed);
      // Told only once the marks it held back are on screen again, so each
      // one's own save carries on as an ordinary save and finds its mark there.
      announce(null);
      setSaveNotice("That highlight did not save - check your connection and try again.");
      return;
    }
    const stored = created;
    // The marks this one held back lie under this row's words, so they go
    // where it goes - deleted with it, too, when the exit below deletes it:
    // the student took the whole merged mark away.
    announce(stored.id);
    // Deleted while it was still in flight. The row exists on the server and
    // would come back on the next visit, so it goes now.
    if (removedPendingRef.current.has(pendingId)) {
      removedPendingRef.current.delete(pendingId);
      pendingEditsRef.current.delete(pendingId);
      void removePastPaperAnnotation(stored.id).catch(() => {});
      return;
    }
    // Read before anything below reaches the screen. React has not re-rendered
    // yet, so a note card the student is in still carries the pending id in
    // its DOM id - NotesPanel's `note-<id>`, the id its own focus effect looks
    // up.
    const noteCardFocused = document.activeElement?.id === `note-${pendingId}`;
    // From here on, anything that still names the pending id means this row.
    // See resolvedIdsRef and renamedIds for who reads which.
    resolvedIdsRef.current.set(pendingId, stored.id);
    setRenamedIds((prev) => new Map(prev).set(pendingId, stored.id));
    // The first clause is the slow-connection guard: if a DIFFERENT question's
    // rows have already loaded by the time this resolves, applying the write
    // would stamp loadedAnnotations back to the question that just saved and
    // bury the current question's visible highlights under it. Dropping the
    // stale write is correct - the row is safely on the server and loads
    // normally next time this question is opened.
    setLoadedAnnotations((prev) => {
      if (prev.key !== groupKey && prev.key !== "") return prev;
      const rows = prev.byQuestion[savedFor] ?? [];
      // Swapped in place, so the mark does not blink and its position in the
      // list does not change. If the pending row has gone the student removed
      // it, and it must not be resurrected. The filter is for words that were
      // marked on an earlier visit too: the save hands that same row back, and
      // it may have arrived with the passage's saved marks meanwhile.
      if (!rows.some((a) => a.id === pendingId)) return prev;
      return {
        key: groupKey,
        byQuestion: {
          ...prev.byQuestion,
          [savedFor]: rows
            .filter((a) => a.id !== stored.id)
            .map((a) => (a.id === pendingId ? stored : a)),
        },
      };
    });
    // What the student gave the mark while it waited, sent now that there is a
    // row to send it to. Through the ordinary handlers, so the row on screen
    // gets it back - the swap above has just put the server's row there, which
    // does not have it - and a failure says so the way any other note or
    // colour does. Both queue behind the swap, so they patch the stored row.
    const edits = pendingEditsRef.current.get(pendingId);
    pendingEditsRef.current.delete(pendingId);
    if (edits?.style) {
      void handleRestyleAnnotation(stored.id, edits.style.colour, edits.style.underline);
    }
    if (edits?.note !== undefined) void handleSaveNote(stored.id, edits.note);
    if (openNote) {
      focusNote(stored.id);
    } else if (noteCardFocused) {
      // A card opened from the mark's popover while it was pending moves to
      // the stored id with it. NotesPanel shows an empty card only while
      // focusId names its mark, so left on the pending id it vanished from
      // under the caret before a word was typed. Only while the student is
      // still in it: a new focusId makes NotesPanel focus that card, which
      // would pull a student who has since moved on - into another note, onto
      // the passage - back into this one.
      setNoteFocus((prev) => (prev?.id === pendingId ? { ...prev, id: stored.id } : prev));
    }
  }

  // Takes a mark that was drawn optimistically back off the screen, and puts
  // back the marks it had swallowed on the way in. Called when the save came
  // back with no row. A row can exist anyway - the reply can be lost after the
  // write committed - but this screen never learns its id, so it has nothing
  // to address; the same words highlighted again land on that row, because the
  // save is an upsert on the span. The stored marks put back are still on the
  // server unless that is what happened: the delete that would have removed
  // them is part of the write that did not answer. A pending one put back is
  // settled by its own save, which the caller releases straight after this
  // (announce(null) in handleSaveHighlight).
  function dropPendingHighlight(pendingId: string, questionId: string, swallowedRows: Annotation[]) {
    // A note or colour given to the mark while it waited goes with it: this
    // screen will never learn a row id to send it to.
    pendingEditsRef.current.delete(pendingId);
    // Each under the id it is stored as NOW. A mark that was itself pending
    // when this one swallowed it may have been given its row since, and every
    // handler resolves a pending id before it matches a row - so one put back
    // under its pending id could no longer be removed or recoloured on screen.
    // Read here rather than in the updater, which React may run later.
    const restore = swallowedRows.map((a) => ({ ...a, id: currentAnnotationId(a.id) }));
    setLoadedAnnotations((prev) => {
      const rows = prev.byQuestion[questionId];
      if (!rows) return prev;
      const without = rows.filter((a) => a.id !== pendingId);
      const back = restore.filter((a) => !without.some((kept) => kept.id === a.id));
      return {
        ...prev,
        byQuestion: { ...prev.byQuestion, [questionId]: [...without, ...back] },
      };
    });
  }

  // The three edit-in-place handlers below do not know, and do not need to
  // know, which question owns the row - they map across every question's list
  // and the id matches in exactly one of them. keepUnchangedRows hands every
  // OTHER list back untouched, so a restyle on one stem repaints that stem
  // alone instead of all of them.
  //
  // Each starts by resolving the id it was handed (currentAnnotationId), and
  // from then on uses only that: a press or a note save can name a mark by
  // the pending id it was drawn under after the stored row has taken its
  // place.
  function mapLoadedRows(fn: (rows: Annotation[]) => Annotation[]) {
    setLoadedAnnotations((prev) => {
      const byQuestion = keepUnchangedRows(prev.byQuestion, fn);
      // Nothing matched - the row was already gone - so nothing re-renders.
      if (byQuestion === prev.byQuestion) return prev;
      return { ...prev, byQuestion };
    });
  }

  // The id a mark has NOW: a pending id whose save has answered comes back as
  // the stored row's id, and any other id comes back as it is - including a
  // pending id still waiting, which the handlers then treat as pending.
  function currentAnnotationId(id: string): string {
    return resolvedIdsRef.current.get(id) ?? id;
  }

  async function handleRestyleAnnotation(
    annotationId: string,
    colour: AnnotationColour,
    underline: AnnotationUnderline
  ) {
    const id = currentAnnotationId(annotationId);
    // Recolouring is the one annotation change with no server round trip worth
    // waiting for - the mark repaints from local state immediately and the
    // write catches up.
    mapLoadedRows((rows) => rows.map((a) => (a.id === id ? { ...a, colour, underline } : a)));
    if (isPendingAnnotationId(id)) {
      // No row yet, and the request in flight carries the colour the mark was
      // DRAWN in, not this one. Kept for handleSaveHighlight to send when the
      // row exists - see pendingEditsRef.
      const edits = pendingEditsRef.current;
      edits.set(id, { ...edits.get(id), style: { colour, underline } });
      return;
    }
    try {
      await setPastPaperAnnotationStyle(id, colour, underline);
    } catch {
      setSaveNotice("That change to your highlight did not save - check your connection.");
    }
  }

  async function handleSaveNote(annotationId: string, note: string) {
    const id = currentAnnotationId(annotationId);
    const trimmed = note.trim();
    mapLoadedRows((rows) => rows.map((a) => (a.id === id ? { ...a, note: trimmed || null } : a)));
    if (isPendingAnnotationId(id)) {
      // No row to write it to yet. Kept for handleSaveHighlight to send the
      // moment there is one - see pendingEditsRef.
      const edits = pendingEditsRef.current;
      edits.set(id, { ...edits.get(id), note: trimmed });
      return;
    }
    try {
      await setPastPaperAnnotationNote(id, trimmed);
    } catch {
      setSaveNotice("That note did not save - check your connection and write it again.");
    }
  }

  async function handleRemoveAnnotation(annotationId: string) {
    const id = currentAnnotationId(annotationId);
    mapLoadedRows((rows) => rows.filter((a) => a.id !== id));
    if (isPendingAnnotationId(id)) {
      // Its insert is still in flight. handleSaveHighlight reads this and
      // deletes the row the server is about to hand back.
      removedPendingRef.current.add(id);
      return;
    }
    try {
      await removePastPaperAnnotation(id);
    } catch {
      setSaveNotice("That highlight was not removed - check your connection and try again.");
    }
  }

  // Fullscreen is requested on the runner itself, not on <html>: both hide the
  // browser's chrome, but only this takes the sidebar, the mobile nav and the
  // "Paper SAT, 2017-2020 format" banner off the screen too, which is the part
  // of focus mode that matters. It is also why BugReportModal is rendered
  // inside this container below - an element outside the fullscreen element is
  // not painted at all.
  const containerRef = useRef<HTMLDivElement>(null);
  // Between the two strips. It holds still...
  const pageRef = useRef<HTMLDivElement>(null);
  // ...and on a phone this, inside it, is what scrolls.
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Untimed practice, so nothing to be fair about: no departure counting and
  // no banner. See useFocusMode's own note on why this flag exists.
  //
  // A past paper opens IN paper mode. The owner's ask: "when starting past
  // paper or any past exams, it should actually turn into full screen focus
  // mode... student should feel like they are solving past paper SATs".
  // Sitting a paper is not the same act as browsing the app, and the sidebar,
  // the mobile nav and the page banner are all app furniture that a student
  // with a printed test in front of them does not have.
  //
  // FROM THE FIRST FRAME, NOT ONE FRAME LATE. This used to start inactive and
  // be switched on by the mount effect below, so the first paint - the server
  // HTML, and every frame until hydration finished on a slow phone - drew the
  // paper inside the app shell: the sidebar, the 57px mobile bar and a narrow
  // centred column, which then jumped to full screen. initialActive makes
  // paper mode the state this component is BORN in, the way ExamScreen renders
  // `fixed inset-0` from its first render; the hook takes the chrome lock in
  // its very first effect. The ordinary layout appears only after the student
  // chooses "Exit paper mode" from the menu.
  const focus = useFocusMode(containerRef, { trackInterruptions: false, initialActive: true });

  // WHAT THE MOUNT EFFECT STILL DOES: ask for real fullscreen, once.
  //
  // `fixed inset-0` is what removes the app shell, and that no longer waits on
  // anything. This is only the browser's own chrome - the address bar and the
  // tab strip - and it will usually be REFUSED, because Chrome only grants
  // requestFullscreen inside a transient user activation (~5 seconds from a
  // real click) and the click that opened this section was consumed by the
  // navigation before this component mounted. That rejection is caught inside
  // enter() and changes nothing on screen. The browser's chrome stays until the
  // student leaves paper mode and chooses it again from the menu, which IS a
  // fresh gesture and does get true fullscreen.
  //
  // Runs once, on mount, and deliberately does not depend on `focus` - it
  // must not re-fire when the student exits, or leaving paper mode would be
  // impossible.
  const paperModeArmedRef = useRef(false);
  useEffect(() => {
    if (paperModeArmedRef.current) return;
    paperModeArmedRef.current = true;
    focus.enter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "It should go away wherever I click man." On the document rather than on
  // this screen's container, so it holds for the sidebar and the mobile bar
  // too on the widths where paper mode has not covered them - the promise is
  // "wherever", and a container listener would have quietly meant "wherever,
  // except there". Capture phase, so it runs before anything on the way down
  // can stop it. See clearStuckSelection above for what it will not touch.
  useEffect(() => {
    document.addEventListener("pointerdown", clearStuckSelection, true);
    return () => document.removeEventListener("pointerdown", clearStuckSelection, true);
  }, []);

  function updateState(id: string, patch: Partial<PerQuestionState>) {
    setStates((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  // Queues submitPastPaperAnswer calls rather than firing them in parallel -
  // mirrors the same fix in QuestionScreen.tsx's submitSequenced (see its
  // comment). Without this, a rapid re-pick - or the same re-pick landing out
  // of order on a slow connection - can leave the saved answer as whichever
  // request's write happened to land last, not the choice actually picked
  // last.
  const submitQueueRef = useRef<Promise<void>>(Promise.resolve());
  function inOrder<T>(send: () => Promise<T>): Promise<T> {
    const run = submitQueueRef.current.then(send);
    submitQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
  function submitSequenced(
    questionId: string,
    choice: string,
    revealed = false
  ): Promise<{ isCorrect: boolean }> {
    return inOrder(() => submitPastPaperAnswer(questionId, choice, revealed));
  }

  // Every tap on a question gets a number, so that a save which fails can tell
  // whether it still matters (failedPaperSave).
  const tapsRef = useRef<Record<string, number>>({});
  const checkedTapRef = useRef<Record<string, number>>({});

  // Crossing a choice out and then picking it are contradictory instructions,
  // so the struck option cannot be answered. Mouse and touch already cannot
  // reach it (AnswerChoice disables the button), but the guard lives here, on
  // the one path every caller goes through, rather than being re-derived per
  // caller the way it was before.
  // All four now take the question they act on. Every question in the group is
  // on screen at once, so "the current question" no longer exists as a concept
  // this component can read off a single index.
  async function handlePick(id: string, label: string) {
    const st = states[id];
    if (st?.checked || (eliminatedMapRef.current[id] ?? []).includes(label)) return;
    const tap = (tapsRef.current[id] ?? 0) + 1;
    tapsRef.current[id] = tap;
    updateState(id, { selectedChoice: label, saveFailed: false, unsent: null });
    try {
      // The answer is SAVED here and judged nowhere.
      //
      // This used to write isCorrect straight into state, and `solved` is
      // derived from it - so tapping the right option turned the choice green,
      // revealed the answer and locked the list BEFORE Check was ever pressed.
      // The Check pill then vanished, because AnswerChoiceList only shows it
      // while the row is unlocked. The owner saw the consequence on a resumed
      // section: "why you are making first question as inherent correct and
      // showing me its explanation man, it should be concealed".
      //
      // handleCheck already contained the correct branch for this and it was
      // effectively dead code for multiple choice. Judging now belongs there,
      // and only there.
      // Kept, not judged. serverCorrect feeds the end-of-section count only;
      // isCorrect - the field that would turn the option green and reveal the
      // rationale - is still written by handleCheck and nowhere else.
      const { isCorrect: verdict } = await submitSequenced(id, label);
      updateState(id, { serverCorrect: verdict });
    } catch {
      // CLAUDE.md rule 5: a student's answer goes to the server the moment it
      // is given. When it cannot, the screen must not pretend otherwise.
      //
      // There was no catch here at all, and submitPastPaperAnswer throws
      // (past-papers-answer.ts). On a dropped connection - which is the normal
      // case on Uzbek mobile data - the choice stayed highlighted because
      // updateState had already run, the rejection went nowhere, isCorrect was
      // never set, and no past_paper_attempts row existed. The student then
      // pressed Check, which for a multiple-choice question only sets a local
      // flag, so the question looked answered; the end-of-section summary
      // counted it wrong, and the answer was simply absent from the server.
      //
      // Rolled back and said out loud instead, exactly as QuestionScreen does.
      const checkedTap = checkedTapRef.current[id];
      const lost = failedPaperSave({ kind: "pick", tap, latestTap: tapsRef.current[id], checkedTap });
      if (lost === "choose-again") {
        updateState(id, { selectedChoice: null, saveFailed: true });
      } else if (checkedTap === tap) {
        // Checked meanwhile. The server has nothing yet, so the result does not
        // count it until Check's own save arrives.
        updateState(id, { serverCorrect: null });
      }
    }
  }

  // CHECK'S OWN SAVE, FOR MULTIPLE CHOICE. The verdict is on screen before it
  // leaves. If it does not arrive, the verdict stays (opening the question
  // again would let the student guess) and the note offers one tap to send it
  // again - the same as a checked choice in the question bank.
  async function sendCheck(id: string, choice: string) {
    const tap = tapsRef.current[id] ?? 0;
    checkedTapRef.current[id] = tap;
    try {
      const { isCorrect } = await submitSequenced(id, choice, true);
      // Another option was tapped meanwhile: that tap has a save of its own.
      if ((tapsRef.current[id] ?? 0) !== tap) return;
      updateState(id, { serverCorrect: isCorrect, saveFailed: false, unsent: null });
    } catch {
      const latestTap = tapsRef.current[id] ?? 0;
      if (failedPaperSave({ kind: "check", tap, latestTap, checkedTap: tap }) === "send-again") {
        updateState(id, { saveFailed: true, unsent: { choice, sending: false } });
      }
    }
  }

  function sendAgain(id: string) {
    const unsent = states[id]?.unsent;
    if (!unsent || unsent.sending) return;
    updateState(id, { unsent: { ...unsent, sending: true } });
    if (unsent.choice !== null) void sendCheck(id, unsent.choice);
    if (states[id]?.gaveUp) void sendShown(id);
  }

  // Remembered on the server, so that the answer is still shown on the next
  // visit. It has to find a saved answer to write on, so whatever is waiting
  // goes out in front of it.
  async function sendShown(id: string) {
    const saved = await inOrder(() => markPastPaperAnswerShown(id)).then(
      (reply) => reply.saved,
      () => false
    );
    setStates((prev) => {
      const waiting = prev[id].unsent?.choice ?? null;
      const unsent = saved ? null : { choice: waiting, sending: false };
      return { ...prev, [id]: { ...prev[id], saveFailed: !saved, unsent } };
    });
  }

  // The deliberate way out, for a student who has genuinely run out of ideas.
  // Marked as given-up rather than solved, so the summary is still honest about
  // what they worked out themselves.
  function showAnswer(id: string) {
    // Asking to be shown is a reveal, and resume must honour it - otherwise a
    // student who gave up comes back to a question that pretends they never
    // did, with the explanation shut again.
    const shown = states[id]?.selectedChoice ?? states[id]?.unsent?.choice;
    if (shown) void sendCheck(id, shown);
    void sendShown(id);
    // A note that says "choose again" has nothing left to choose from now on.
    updateState(id, { gaveUp: true, checked: true, saveFailed: Boolean(states[id]?.unsent) });
  }

  function toggleEliminate(id: string, label: string) {
    // Reads the REF, not the state variable - see eliminatedMapRef's comment.
    // Still computed outside the state updater, because updater functions must
    // stay pure and React may invoke one more than once.
    const current = new Set(eliminatedMapRef.current[id] ?? []);
    if (current.has(label)) {
      current.delete(label);
    } else {
      current.add(label);
    }
    eliminatedMapRef.current = { ...eliminatedMapRef.current, [id]: [...current] };
    setEliminatedMap(eliminatedMapRef.current);
  }

  async function handleCheck(id: string) {
    const st = states[id];
    if (st?.checked || st?.checking) return;
    const q = questions.find((item) => item.id === id);
    if (!q) return;
    if (q.choices) {
      // Mirrors the inline Check pill's own guard (AnswerChoiceList: showCheck
      // requires !isElim) - a student who crossed out the option they had
      // already picked must not be able to submit it.
      if (!st?.selectedChoice || (eliminatedMapRef.current[id] ?? []).includes(st.selectedChoice)) {
        return;
      }
      // THE ANSWER IS DISCLOSED ONLY WHEN THEY GET IT RIGHT.
      //
      // This used to set checked:true on any Check, so the first wrong pick
      // turned that choice red and the correct one green in the same instant.
      // The owner's words: "it should not instantly show me the correct answer
      // if I choose the wrong one." He is right, and the question bank already
      // works this way - QuestionScreen's `revealCorrect = answeredCorrectly`,
      // with the reasoning written beside it: two misses on a four-option
      // question is most of the way to guessing, and printing "Correct answer:
      // D" at that point ends the thinking.
      //
      // So a miss strikes that option and leaves the rest live. The board
      // narrows as they work, which is what a student is supposed to be doing.
      // "Show answer" below is the deliberate way out for someone genuinely
      // stuck - a door, not a trapdoor they fall through on their first try.
      const correct = st.selectedChoice === q.correctAnswer;
      // Multiple choice is judged locally - the answer key is already on the
      // client - so nothing here would otherwise reach the server. But resume
      // has to know the student ASKED, or it cannot tell this apart from a
      // bare pick and will not restore the reveal. Re-sending the same choice
      // with revealed:true is an idempotent upsert; the queue keeps it in
      // order behind the pick that preceded it.
      void sendCheck(id, st.selectedChoice);
      if (correct) {
        // isCorrect is set HERE now, not on the pick. It is what `solved` is
        // derived from, so this is the single line that reveals the answer -
        // and it fires only when the student asked to be checked.
        updateState(id, { isCorrect: true, serverCorrect: true, checked: true });
      } else {
        const already = st.wrongChoices ?? [];
        updateState(id, {
          isCorrect: false,
          serverCorrect: false,
          wrongChoices: already.includes(st.selectedChoice) ? already : [...already, st.selectedChoice],
          selectedChoice: null,
        });
      }
    } else {
      // WHAT THE BOX SHOWS, which is not only what was typed on this visit.
      // A grid-in typed and left (leaving the box saves it) but never checked
      // comes back on resume with the stored answer in the box - sprValueFor
      // below starts the box from it - while nothing has been typed into the
      // draft map yet. Reading the map alone found nothing and returned, so
      // Check did nothing to an answer in plain view, however often it was
      // pressed. `??`, not `||`: a box the student emptied is empty, not the
      // stored answer. tests/fu-papers-resume-check.test.ts holds this to the
      // exact expression sprValueFor uses.
      const draft = sprDraftsRef.current[id] ?? st?.selectedChoice ?? "";
      if (!draft.trim()) return;
      // THE PRESS IS ANSWERED NOW; THE ANSWER IS ANSWERED WHEN IT IS ANSWERED.
      //
      // The only pre-await write here used to be `saveFailed: false`, which
      // paints nothing at all unless the red alert happened to be showing - so
      // every visible consequence of pressing Check (lock the box, print the
      // verdict, open the explanation) sat behind a server action queued
      // behind every other action in flight, usually including this same
      // question's own blur flush. Two chained round trips on slow mobile
      // data, and the button did not so much as dim. `checking` is what the
      // Check button reads to say it heard.
      updateState(id, { saveFailed: false, checking: true });
      let isCorrect: boolean;
      try {
        // revealed: pressing Check IS the student asking to be told.
        ({ isCorrect } = await saveAnswer(id, draft, true));
      } catch {
        // Worse than the multiple-choice path before this: the throw escaped
        // an uncaught await, so `checked` was never set and pressing Check did
        // nothing at all, for ever, with nothing on screen to explain it.
        updateState(id, { saveFailed: true, checking: false });
        return;
      }
      if (isCorrect) {
        updateState(id, {
          selectedChoice: draft,
          isCorrect,
          serverCorrect: isCorrect,
          checked: true,
          checking: false,
        });
      } else {
        // A grid-in has no options to strike, so the miss is recorded and the
        // box stays open for another value.
        const already = st?.wrongChoices ?? [];
        updateState(id, {
          isCorrect,
          serverCorrect: isCorrect,
          checking: false,
          wrongChoices: already.includes(draft) ? already : [...already, draft],
        });
      }
    }
  }

  // LEAVING A PASSAGE DOES NOT UN-ANSWER ITS GRID-INS.
  //
  // The same bug QuestionScreen had, in the same shape, and it was fixed there
  // today and not here. handleCheck is the only place that submits an SPR
  // value, and typing into the box only ever touches the local draft map -
  // so a student who solved a grid-in, typed the number and tapped "Next
  // passage" without pressing Check had it written nowhere. Not a race, not a
  // slow connection: every time.
  //
  // Multiple choice was never affected here - a pick submits immediately (see
  // onPick above) - which is exactly the inconsistency that makes this easy to
  // miss and easy for a student to fall into: the answer type with no tap to
  // make is the one that silently lost the answer.
  //
  // A whole passage's questions are on screen at once, so this flushes all of
  // them rather than one.
  // LEAVING THE BOX IS WHAT SAVES IT.
  //
  // The first version of this fix flushed on passage navigation, and against
  // this dataset that was DEAD CODE. Measured on the live table:
  //
  //   math : 174 questions, 39 grid-ins,   0 with a stimulus
  //   rw   : 250 questions,  0 grid-ins, 250 with a stimulus
  //
  // Groups are formed by consecutive questions sharing a stimulus, and the
  // passage navigation only renders when `groups.length > 1`. Math questions
  // carry no stimulus at all, so a Math section is always exactly ONE group
  // and that navigation never appears - while grid-ins exist ONLY in Math.
  // The control that triggered the save and the answer type that needed
  // saving could never occur on the same screen. The function ran, the test
  // passed, and not one answer was ever saved by it.
  //
  // Blur is the invariant that actually holds: a draft can only exist if the
  // student focused the box, and every way out of it - tapping another
  // question, the Check button, the Back link, the next section, anywhere at
  // all - blurs it first. It does not depend on which controls this dataset
  // happens to render.
  // ONE WRITE PER (QUESTION, VALUE), however many callers ask for it.
  //
  // blur fires BEFORE a button's click - a mousedown moves focus off the
  // still-focused input - so typing a grid-in and tapping Check called
  // submitPastPaperAnswer TWICE with the same value, on the most common
  // interaction this screen has, on an app built for slow mobile data.
  //
  // The duplicate round trip is the small half. The dangerous half is that the
  // two calls could split: the blur's write succeeding and the Check's write
  // failing left the answer correctly stored on the server while the student
  // was shown "that answer did not save" and never got their reveal. Sharing
  // one promise means one request and, more importantly, one outcome.
  const pendingSaveRef = useRef<Record<string, { value: string; run: Promise<{ isCorrect: boolean }> }>>(
    {}
  );

  function saveAnswer(
    questionId: string,
    value: string,
    revealed = false
  ): Promise<{ isCorrect: boolean }> {
    const existing = pendingSaveRef.current[questionId];
    // The reveal flag is part of the identity. A blur flush writes the same
    // value WITHOUT revealing, so returning its promise to a subsequent Check
    // would hand back the right verdict while never recording that the
    // student asked to be told - and the question would resume unrevealed.
    const key = `${value}::${revealed}`;
    if (existing && existing.value === key) return existing.run;
    // Check has already saved this very value. Saving it again on the way out
    // of the box would make it a new, unchecked answer (wasChecked).
    if (existing && existing.value === `${value}::true`) return existing.run;
    const run = submitSequenced(questionId, value, revealed);
    pendingSaveRef.current[questionId] = { value: key, run };
    // A failed write must not be remembered as done, or a retry with the same
    // value would hand back the old rejection instead of trying again.
    void run.catch(() => {
      if (pendingSaveRef.current[questionId]?.run === run) delete pendingSaveRef.current[questionId];
    });
    return run;
  }

  async function flushDraft(questionId: string) {
    const q = questions.find((item) => item.id === questionId);
    // Multiple choice already saved on the pick.
    if (!q || q.choices) return;
    const st = states[questionId];
    // `checked` means solved or shown - handleCheck already wrote it.
    if (st?.checked) return;
    // AND STAND DOWN WHILE A CHECK IS RUNNING. saveAnswer's dedupe key is
    // `${value}::${revealed}`, deliberately, so a flush of the same value with
    // revealed:false is a SECOND write - and queued behind Check's
    // revealed:true one it lands last and un-reveals the attempt on the
    // server, so the question resumes with the explanation shut on a student
    // who had asked for it.
    if (st?.checking) return;
    const draft = (sprDraftsRef.current[questionId] ?? "").trim();
    if (!draft) return;
    // Already the stored answer; nothing to write.
    if (st?.selectedChoice === draft) return;
    try {
      const { isCorrect } = await saveAnswer(questionId, draft);
      // Deliberately does NOT set `checked`. The answer is recorded, but the
      // rationale stays closed - revealing it because they clicked away would
      // hand over the answer to a question they never asked to be shown,
      // which is the exact rule the reveal logic above protects.
      //
      // wrongChoices IS updated, and has to be: it is what gates the "Not
      // quite - try another" badge and the "Show the answer" escape hatch,
      // both of which mean "a real attempt was made and missed". Typing an
      // answer and moving on is a real attempt. Without this the state was
      // half-updated - isCorrect said wrong, the screen said nothing - and the
      // student had earned a way out they could not see.
      const already = st?.wrongChoices ?? [];
      updateState(questionId, {
        isCorrect,
        // The section score reads this one. A grid-in typed and left without
        // Check is still an answer the student gave, and it counted zero.
        serverCorrect: isCorrect,
        saveFailed: false,
        // selectedChoice is written ONLY when the answer is right - which is
        // exactly what handleCheck's own wrong branch does, and for the same
        // reason: a grid-in has no option to strike through, so the box has to
        // stay open for another value. Writing it on a miss is what froze the
        // input.
        ...(isCorrect
          ? { selectedChoice: draft }
          : { wrongChoices: already.includes(draft) ? already : [...already, draft] }),
      });
    } catch {
      updateState(questionId, { saveFailed: true });
    }
  }

  // Kept as well as blur, not instead of it. It is genuinely unreachable for
  // grid-ins in today's data (see above), but it costs nothing, and if a Math
  // paper ever arrives carrying a stimulus - a chart shared by several
  // questions - this is already correct rather than a bug waiting to be
  // re-found.
  // AND WHEN THE PHONE TAKES THE BROWSER AWAY.
  //
  // Element blur covers every exit the student makes inside the app. It does
  // NOT fire when the operating system backgrounds the browser - an app
  // switch, a screen lock, an incoming call - because only document-level
  // events do. On the low-end Android hardware this product targets, a
  // backgrounded tab is routinely discarded to reclaim memory; the component
  // then remounts with its drafts empty and a typed grid-in is gone with no
  // trace and no warning, because there was never a failed save - there was
  // no save at all.
  //
  // This is not a save-on-unmount (CLAUDE.md rule 5 forbids that, and rightly:
  // unmount is not an event a student caused). visibilitychange IS something
  // they did - they left - and it fires while the page is still alive and can
  // still make the request.
  //
  // The ref indirection exists so the listener is registered once instead of
  // on every render, while still calling the CURRENT flushDraft. Written in an
  // effect rather than during render, which React 19 forbids.
  const flushAllDraftsRef = useRef<() => void>(() => {});
  useEffect(() => {
    flushAllDraftsRef.current = () => {
      for (const q of questions) void flushDraft(q.id);
    };
  });
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushAllDraftsRef.current();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  async function flushGroupDrafts(fromIndex: number) {
    const leaving = groups[fromIndex];
    if (!leaving) return;
    for (const q of leaving.questions) await flushDraft(q.id);
  }

  function goToGroup(newIndex: number) {
    if (newIndex < 0 || newIndex >= groups.length) return;
    // Fire-and-forget: navigation between passages must not wait on a round
    // trip. submitSequenced queues the writes, so they still land in order.
    void flushGroupDrafts(groupIndex);
    setGroupIndex(newIndex);
    // Without this, a note card the student opened but never wrote in stays
    // "focused" - see NotesPanel's visibility rule - so coming back to this
    // passage later would resurrect an empty card. Same reason QuestionScreen
    // clears it as part of loading a question.
    setNoteFocus(null);
    // A new passage starts at the top rather than wherever the previous one was
    // scrolled to. This is the phone's half; on a computer the two panes are
    // new ones, because PaperSectionView is keyed by the passage.
    scrollerRef.current?.scrollTo({ top: 0 });
  }

  // ATTEMPTED, not solved.
  //
  // This counted `checked`, which used to mean "the student pressed Check".
  // Since the reveal rule changed, checked means "solved, or asked to be
  // shown" - so a student who had genuinely worked through ten questions and
  // missed them read "0 / 11 answered" and could never reach the
  // end-of-section summary. Their own effort was invisible to the only
  // progress number on the screen.
  const answeredIndexes = new Set(questions.flatMap((q, i) => (hasAnswer(states[q.id]) ? [i] : [])));
  const answeredCount = answeredIndexes.size;
  const allAnswered = answeredCount === questions.length;
  // THE SUMMARY IS AN ANSWER KEY, so it may only appear once the student has
  // actually asked for every answer.
  //
  // answeredCount counts a PICK, deliberately - it is the progress number, and
  // a student who worked ten questions should see that. But the result draws a
  // green tick or a red cross per question and prints the raw score,
  // which tells a student who marked a whole passage without checking it
  // exactly which of their answers are wrong while every question is still
  // open. That is the same disclosure the reveal rule exists to prevent.
  //
  // So the summary waits for `checked` on every question - pressed Check, or
  // asked to be shown - which is the point at which nothing is left to give
  // away.
  const allChecked = questions.every((q) => states[q.id]?.checked);
  // Raw count only, same reasoning as ExamResults for mocks: no scaled score,
  // and no domain/skill breakdown - PastPaperQuestion carries neither field
  // (see src/lib/past-papers.ts), because this data was hand-transcribed from
  // a 2017-2020 paper PDF and CB's own answer-key source for it, not the
  // digital bank's metadata-rich pipeline. Showing a breakdown here would mean
  // inventing categories that do not exist in the source.
  const rawScore = questions.filter((q) => states[q.id]?.serverCorrect === true).length;

  // Does this chain of passages actually cover the printed test? See
  // PRINTED_UNITS. Only the last passage asks.
  const chainCoversTest = sectionTotal >= PRINTED_UNITS[subject];
  // Math never reaches the shortfall sentence - its printed unit count is 1 -
  // so this only ever names one of the two reading tests.
  const printedTestName = subject === "writing" ? "Writing and Language" : "Reading";

  // A group with a passage gets the two panes; a math group has nothing to
  // put beside its questions and stays one column.
  const isSplit = Boolean(group.passage);

  // Computed over the WHOLE section rather than the group on screen: the
  // heading and the questions that share its information block are always in
  // one section, and a math section is one group anyway. Empty for every
  // Reading and Writing section, and for 2017-01 math.
  const stemOverrides = useMemo(() => renumberSharedHeadings(questions), [questions]);

  // THE SLOTS ARE BUILT ONCE PER ANSWER, NOT ONCE PER CHARACTER.
  //
  // This was inline in the JSX, so every render allocated a fresh array of up
  // to 58 objects carrying two fresh Sets each - 116 Sets per keystroke on a
  // math section, back when the grid-in draft lived in this component's state.
  // The draft is not here at all now: the box keeps its own (see
  // sprDraftsRef), so a keystroke does not render this component.
  //
  // An answer DOES rebuild every slot, and that is fine: PaperSectionView
  // compares each card's slot by content (sameSlot), not by identity, so only
  // the card whose answer changed redraws.
  const slots = useMemo(
    () =>
      group.questions.map((q) => ({
        id: q.id,
        position: q.position,
        choices: q.choices,
        correctAnswer: q.correctAnswer,
        rationaleHtml: q.rationaleHtml,
        stemHtml: stemOverrides.get(q.id) ?? q.stemHtml,
        selectedChoice: states[q.id]?.selectedChoice ?? null,
        isCorrect: states[q.id]?.isCorrect ?? null,
        checked: states[q.id]?.checked ?? false,
        checking: states[q.id]?.checking ?? false,
        saveFailed: states[q.id]?.saveFailed ?? false,
        unsent: states[q.id]?.unsent ?? null,
        wrongChoices: new Set(states[q.id]?.wrongChoices ?? []),
        gaveUp: states[q.id]?.gaveUp ?? false,
        solved: states[q.id]?.isCorrect === true,
        eliminated: new Set(eliminatedMap[q.id] ?? []),
        // Null, not undefined, when the question has no SAT TOP row - which
        // is the ordinary case. PaperSectionView draws the badged block only
        // for a truthy value, so a miss renders exactly what this screen
        // rendered before the layer existed.
        satTop: satTopExplanations[q.id] ?? null,
      })),
    // satTopExplanations is a prop, so its identity is stable across this
    // screen's own re-renders; it is listed because a slot now shows it, and
    // a dependency that is missing is a card showing the wrong question's
    // explanation.
    [group, states, eliminatedMap, stemOverrides, satTopExplanations]
  );

  // THE STEM RENDERER IS STABLE, SO A TAP REDRAWS ONE CARD.
  //
  // PaperSectionView memoises each question card, and this function is one of
  // the things a card is drawn from. It used to be an inline closure - a new
  // function on every render - so every card redrew on every tap and the memo
  // would have been decoration. Now an answer tap or a grid-in keystroke
  // leaves it as it is. It changes with the group, with a renumbered heading,
  // and with ANY change to this passage's marks - a highlight on any stem or
  // on the passage, a note saved, the group's marks first loading - because
  // stemAnnotationsByQuestion, one map of every stem's marks, is rebuilt from
  // groupRows on each of those. Each such change still redraws every card in
  // React, which costs a little time and nothing else: a stem's own array
  // keeps its identity unless its marks changed, so AnnotatableHtml rewrites
  // the DOM of the affected stem only.
  //
  // The four toolbar actions are read through a ref at the moment of the
  // press, not captured here. They are plain functions declared in this
  // component, new on every render, so capturing them would change this on
  // every render; reading them at press time also means a stem can never call
  // a handler from a render ago. The ref is written at commit
  // (useLayoutEffect, a no-op in React 19's server render), before the browser
  // can deliver a press.
  const annotationActionsRef = useRef({
    save: handleSaveHighlight,
    restyle: handleRestyleAnnotation,
    remove: handleRemoveAnnotation,
    openNote: focusNote,
  });
  useLayoutEffect(() => {
    annotationActionsRef.current = {
      save: handleSaveHighlight,
      restyle: handleRestyleAnnotation,
      remove: handleRemoveAnnotation,
      openNote: focusNote,
    };
  });
  const renderStem = useCallback(
    (id: string) => {
      const q = group.questions.find((item) => item.id === id)!;
      return (
        <AnnotatableHtml
          key={`${id}-stem`}
          // The SAME text the slot above carries, so the stem a student
          // reads and the stem parseRationale quotes back at them can
          // never disagree about which questions the heading names.
          html={stemOverrides.get(id) ?? q.stemHtml}
          // question-figures for the same reason as the passage below:
          // the scope belongs on the injected markup, not on a wrapper
          // that also holds this app's own controls.
          className="prose-question question-figures"
          // The same array as last render unless THIS stem's marks changed -
          // see rowsForTarget - so a highlight elsewhere does not repaint it.
          annotations={stemAnnotationsByQuestion[id] ?? NO_ANNOTATIONS}
          onSave={(request, openNote) =>
            void annotationActionsRef.current.save(id, "stem", request, openNote)
          }
          onRestyle={(annId, colour, underline) =>
            void annotationActionsRef.current.restyle(annId, colour, underline)
          }
          onRemove={(annId) => void annotationActionsRef.current.remove(annId)}
          onOpenNote={(annId) => annotationActionsRef.current.openNote(annId)}
        />
      );
    },
    [group, stemOverrides, stemAnnotationsByQuestion]
  );

  // WHAT ONE UNIT OF THIS BOOKLET IS CALLED. Reading and Writing are read as
  // passages; the Math unit is a section. The same two words
  // getSectionNeighbours uses for the neighbour labels, so the strip at the top
  // and the one at the bottom never call one thing by two names.
  const subjectName = t(PAST_PAPER_SUBJECT_LABEL[subject]);
  const unitVars = { position: sectionPosition, total: sectionTotal };
  const unitLine =
    subject === "math"
      ? t("section {position} of {total}", unitVars)
      : t("passage {position} of {total}", unitVars);

  // A passage group's printed range, "12-20". Only ever needed on the one
  // paired-passage sitting, where a section holds two groups.
  function groupRange(i: number): string {
    const g = groups[i];
    const first = g.questions[0].position;
    const last = g.questions[g.questions.length - 1].position;
    return `${first}-${last}`;
  }

  // IS THERE A WAY FORWARD FROM HERE? The bottom strip offers the next passage
  // group, then the next passage, then the same paper's next subject. When none
  // of the three exists the student has reached the end of the booklet, and the
  // result is the one place left to offer the way home.
  const hasForward = !isLastGroup || Boolean(nextSection) || Boolean(otherSubject);

  // THE WAY ON TURNS YELLOW WHEN THE PASSAGE IS DONE, and not before. It leads
  // out of this passage, and the strip is always on screen: yellow from the
  // start, it would be the first thing on the page and the wrong thing to press.
  const groupDone = group.questions.every((q) => hasAnswer(states[q.id]));
  const forward = `${groupDone ? MAIN_BUTTON : BACK_BUTTON} px-4 whitespace-nowrap min-[360px]:px-5`;
  const back = `${BACK_BUTTON} hover:bg-lift sm:px-5`;

  // To one question, from the list or from a tile of the result. The frame is
  // waited for because the question may be in the other passage.
  function goToQuestion(index: number) {
    const question = questions[index];
    const target = groups.findIndex((g) => g.questions.includes(question));
    if (target !== groupIndex) goToGroup(target);
    requestAnimationFrame(() => {
      const card = document.getElementById(`paper-question-${question.position}`);
      card?.scrollIntoView({ block: "start" });
      card?.focus({ preventScroll: true });
    });
  }

  // The list marks where the student is. Many questions are on this screen at
  // once, so that is the first one still in view.
  function openNavigator() {
    const page = pageRef.current?.getBoundingClientRect();
    if (!page) return;
    setNavigatorAt(
      questions.findIndex((q) => {
        const card = document.getElementById(`paper-question-${q.position}`)?.getBoundingClientRect();
        return card !== undefined && card.bottom > page.top + 80 && card.top < page.bottom - 80;
      })
    );
  }

  return (
    // ONE LAYOUT IN TWO BOXES, and it is the layout of every question screen: a
    // strip, the page, a strip. In paper mode, which is the state this
    // component is born in (see useFocusMode's initialActive), the box is the
    // whole screen, so no sidebar and no mobile bar is visible beside it or
    // under it. After "Exit paper mode" the same three rows stand inside the
    // app: a phone's height less its own bottom bar, which is 57px tall
    // (AppShellClient).
    //
    // THE STRIPS HAVE FIXED HEIGHTS AND THE PAGE TAKES THE REST. Everything
    // whose height depends on its text - the disclosure, the passage tabs, the
    // result, the note about missing passages - is INSIDE the page and scrolls.
    // They used to be rows of this column, and on a 375x667 phone they left the
    // paper itself 1.6px.
    <div
      ref={containerRef}
      data-paper="page"
      className={`flex flex-col bg-canvas ${
        focus.active ? "fixed inset-0 z-50" : "h-[calc(100dvh-57px)] shrink-0 md:h-dvh"
      }`}
    >
      <QuestionBar
        start={
          <>
            {/* The way back to the catalogue. An arrow on a phone, where the
                strip has to hold the paper's name as well. */}
            <Link
              href={backHref}
              aria-label={t("Back to {page}", { page: backLabel })}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-control px-2 text-base text-text-2 hover:bg-surface hover:text-text"
            >
              <ArrowLeftIcon className="h-5 w-5" />
              <span className="hidden lg:inline">{backLabel}</span>
            </Link>
            {/* Two lines that give way before the tools do, like the label of a
                mock exam. At 13px "January 2017 USA" fits beside the four Math
                buttons on a 375px phone. On a narrower one it takes both lines,
                and the word "Math" gives up its own. */}
            <h1 className="-ml-1.5 min-w-0 sm:ml-0">
              <span
                className={`block truncate text-text sm:text-base ${
                  mathTools
                    ? "text-note max-[374px]:line-clamp-2 max-[374px]:leading-tight max-[374px]:whitespace-normal"
                    : "text-base"
                }`}
              >
                {paperTitle}
              </span>
              <span className={`block truncate text-note text-text-2 ${mathTools ? "max-[374px]:hidden" : ""}`}>
                {subjectName}
                {sectionTotal > 1 && `, ${unitLine}`}
              </span>
            </h1>
          </>
        }
        clock={null}
        end={
          <>
            {mathTools && (
              <>
                <BarButton
                  active={calculatorOpen}
                  onClick={() => {
                    setCalculatorEverOpened(true);
                    setCalculatorOpen((open) => !open);
                  }}
                  label={t("Calculator")}
                  shortLabel={t("Calc")}
                  icon={<CalculatorIcon className="h-5 w-5" />}
                  onIntent={prefetchDesmosNow}
                />
                <BarButton
                  active={referenceOpen}
                  onClick={() => setReferenceOpen((open) => !open)}
                  label={t("Reference")}
                  icon={<ReferenceIcon className="h-5 w-5" />}
                />
              </>
            )}
            {/* THE ABC SWITCH. Practice draws it in the row over its one
                question. Here one switch serves every question on the page, so
                it stands on the strip, which is always on screen. */}
            <button
              type="button"
              onClick={() => setEliminateVisible((v) => !v)}
              aria-pressed={eliminateVisible}
              aria-label={eliminateVisible ? t("Hide the cross-out buttons") : t("Show the cross-out buttons")}
              title={eliminateVisible ? t("Hide the cross-out buttons") : t("Show the cross-out buttons")}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control hover:bg-surface"
            >
              <span
                className={`relative rounded-chip px-1.5 py-1 text-sm font-medium ${
                  eliminateVisible ? "bg-lift text-blue-on-wash" : "text-text-2"
                }`}
              >
                ABC
                <span aria-hidden="true" className="absolute inset-x-1 top-1/2 h-px bg-current" />
              </span>
            </button>
            {/* The same overflow menu the other question screens use: the way
                in and out of paper mode, the white or dark page, and the
                report. The focus row is named for what it does HERE. */}
            <MoreMenu
              focusActive={focus.active}
              onToggleFocusMode={() => (focus.active ? focus.exit() : focus.enter())}
              onBugReport={() => setBugOpen(true)}
              focusModeLabels={{ enter: t("Paper mode"), exit: t("Exit paper mode") }}
            />
          </>
        }
      >
        <RidgeLine done={answeredCount} total={questions.length} />
      </QuestionBar>

      {/* NO INTERRUPTION BANNER HERE, deliberately.
          It used to report "You left the question. Focus mode: N
          interruptions." That belongs on the mock exam, which is timed and
          scored. Past Papers is untimed practice on 2017-2020 papers: a
          student who checks a word in another tab is studying, and telling
          them it was noticed teaches them to feel watched for doing the right
          thing. useFocusMode is passed trackInterruptions:false, so nothing is
          counted and there is nothing to announce. */}

      {/* THE PAGE. It holds still, and what is in it scrolls, so the calculator
          and the reference sheet can stand on it without moving. */}
      <div ref={pageRef} className="question-page relative flex min-h-0 flex-1">
        <div
          // BELOW md THIS IS THE ONE THING THAT SCROLLS: the passage runs its
          // full height and its questions follow it, the way the paper reads in
          // the hand. From md up it is bounded instead, and the two panes in
          // PaperSectionView scroll on their own: the passage stays put while
          // the questions move, the way the paper sits on a desk.
          ref={scrollerRef}
          className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto md:overflow-hidden ${
            mathTools && calculatorOpen && calculatorDocked ? CALCULATOR_ROOM : ""
          }`}
        >
          {/* Passage tabs, only when the section actually has more than one -
              which today is the single paired-passage sitting,
              2017-05-usa-reading-p2. A row of one tab is noise. It scrolls
              sideways on a phone rather than wrapping. */}
          {groups.length > 1 && (
            <div className="shrink-0 overflow-x-auto border-b border-divider px-5 py-2">
              <div className="flex gap-2">
                {groups.map((g, i) => {
                  const done = g.questions.every((q) => states[q.id]?.checked);
                  const isCurrent = i === groupIndex;
                  return (
                    <button
                      key={g.questions[0].id}
                      type="button"
                      onClick={() => goToGroup(i)}
                      aria-current={isCurrent ? "true" : undefined}
                      className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-4 text-base ${
                        isCurrent ? "bg-lift font-medium text-text" : "text-text-2 hover:bg-surface hover:text-text"
                      }`}
                    >
                      {t("Questions {range}", { range: groupRange(i) })}
                      {done && <CheckIcon className="h-4 w-4 text-green" title={t("All checked")} />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <PaperSectionView
            // A new passage starts at the top of both of its panes.
            key={groupIndex}
            intro={
              // WHAT THIS PAPER IS NOT, BEFORE THE FIRST WORD OF IT. Required
              // verbatim on every past-paper screen by SAT-TOP-BUILD-SPEC-v2.md
              // section D, and tests/copy.test.ts checks that it is whole and
              // inside the box that covers the screen.
              <>
                <p className="mb-4 text-sm leading-6 text-text-2">
                  {t(
                    "Paper SAT, 2017–2020 format. Useful for content practice. The section timing and passage length differ from the digital exam you'll sit."
                  )}
                </p>
                {mathTools && (
                  <p className="mb-6 text-sm leading-6 text-text-2">
                    {t("On the printed test, questions 1-{n} were solved without a calculator.", {
                      n: NO_CALCULATOR_QUESTIONS,
                    })}
                  </p>
                )}
              </>
            }
            subject={subject}
            passageHtml={group.passage}
            eliminateVisible={eliminateVisible}
            // The passage takes a little over half. These are the long
            // 2017-2020 prose passages and the student reads far more than they
            // answer, but the question column now holds ten questions rather
            // than one, so it needs more room than the old 62/38 gave it.
            defaultSplitPercent={55}
            questions={slots}
            onPick={handlePick}
            onToggleEliminate={toggleEliminate}
            onCheck={handleCheck}
            onShowAnswer={showAnswer}
            onSendAgain={sendAgain}
            // WHAT A GRID-IN BOX STARTS FROM, read once when the box mounts;
            // after that the box keeps its own draft and nothing overwrites
            // it.
            //
            // The DRAFT wins. This used to read selectedChoice first, and once
            // anything wrote that field the controlled input stopped accepting
            // keystrokes - React reverted every character back to the stored
            // value on re-render. A student who checked a wrong grid-in could
            // not type a second attempt at all; their only way forward was
            // "Show the answer", which defeats the entire "Not quite - try
            // another" rule this screen is built on. On first load the drafts
            // are empty, so a resumed answer still shows - and a box that
            // remounts (another passage, and back) gets back what was typed.
            sprValueFor={(id) => sprDraftsRef.current[id] ?? states[id]?.selectedChoice ?? ""}
            // RECORDED, NOT RENDERED. A keystroke writes the draft where the
            // two saves read it and sets no state, so typing re-renders the
            // box alone - see sprDraftsRef.
            onSprChange={(id, value) => {
              sprDraftsRef.current[id] = value;
            }}
            onSprBlur={(id) => void flushDraft(id)}
            // The same three-pen toolbar the question bank and the mock exam
            // use, unmodified - it is handed a different set of rows and a
            // different set of save handlers, and nothing else changes.
            //
            // The passage's marks are owned by the group's anchor question, so
            // they survive across every question in the set instead of vanishing
            // when the student looks at the next one.
            renderPassage={(html) => (
              <AnnotatableHtml
                key={`${anchorId}-stimulus`}
                html={html}
                // paper-passage moves the <span class="line-num"> markers out of
                // the sentence and into a margin, where the printed test puts
                // them - see globals.css for how, and for why they cannot simply
                // be redrawn every fifth rendered line.
                //
                // THE THIRD CLASS IS THE FIGURE SCOPE, AND IT HAS TO BE HERE.
                //
                // PaperSectionView sweeps that scope for graphs, marks each one
                // tappable and hangs "Tap or click to see it bigger" under it.
                // It used to be written on a WRAPPER div in that file - one that
                // contains this whole component, and this component renders the
                // highlight toolbar as well as the passage. The toolbar has two
                // <svg> icons in it, the bin and the note-plus, so the moment a
                // student highlighted a sentence the sweep found them, called
                // them figures, and printed the hint twice inside the toolbar
                // sitting over their own highlight. That is the owner's
                // screenshot of 11 September.
                //
                // AnnotatableHtml puts this className on the HOST - the element
                // the passage HTML is injected into - and renders the toolbar as
                // its sibling. So the scope now covers exactly the markup the
                // paper wrote and nothing this app draws. It is also where
                // QuestionBody has always put it, which is why the question bank
                // never had this bug.
                className="prose-question paper-passage question-figures"
                annotations={stimulusAnnotations}
                onSave={(request, openNote) =>
                  void handleSaveHighlight(anchorId, "stimulus", request, openNote)
                }
                onRestyle={(id, colour, underline) =>
                  void handleRestyleAnnotation(id, colour, underline)
                }
                onRemove={(id) => void handleRemoveAnnotation(id)}
                onOpenNote={(id) => focusNote(id)}
              />
            )}
            // Stable across taps and keystrokes - see renderStem above - so
            // PaperSectionView's memoised cards hold.
            renderStem={renderStem}
            // One panel for the whole passage, holding notes from the passage
            // and from every stem together - a student looking for what they
            // wrote does not care which half of the screen it came from.
            notesPanel={
              <NotesPanel
                annotations={annotations}
                focusId={noteFocus?.id ?? null}
                focusKey={noteFocus?.nonce ?? 0}
                onChangeNote={(id, note) => void handleSaveNote(id, note)}
                onRemoveNote={(id) => {
                  void handleSaveNote(id, "");
                  setNoteFocus((prev) => (prev?.id === id ? null : prev));
                }}
                // Pending id -> stored id, so a card opened on a mark that has
                // just been drawn keeps its draft and its caret when the
                // stored row takes the mark's place. See renamedIds above.
                renamedIds={renamedIds}
              />
            }
            afterQuestions={
              isLastGroup ? (
                <>
                  {/* THE RESULT, WHERE THE QUESTIONS END. The strip under the
                      page says the number as soon as there is one; here it is
                      again with every question behind it, and a tile leads
                      back to its question.

                      There is no section or skill breakdown, because
                      getSectionQuestions() never carries that for past papers
                      (see the rawScore comment above), and no word about a
                      scaled score: "7 of 11 correct" cannot be read as 520. */}
                  {allAnswered && allChecked && (
                    <section
                      id="paper-result"
                      aria-label={t("Section result")}
                      className="animate-pop scroll-mt-4 rounded-card bg-surface p-5"
                    >
                      <p className="font-heading text-2xl font-semibold text-text">
                        {rawScore}{" "}
                        <span className="font-sans text-base text-text-2">
                          {t("of {total} correct", { total: questions.length })}
                        </span>
                      </p>

                      <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2">
                        {questions.map((q, i) => {
                          const correct = states[q.id]?.serverCorrect === true;
                          return (
                            // The drawn mark carries the meaning for the eye and
                            // the label carries it for the ear. Colour alone is
                            // red against green, the pair a colour-blind student
                            // most often cannot tell apart.
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => goToQuestion(i)}
                              aria-label={
                                correct
                                  ? t("Question {n}: correct", { n: q.position })
                                  : t("Question {n}: incorrect", { n: q.position })
                              }
                              className={`flex min-h-11 items-center justify-center gap-1 rounded-control text-base hover:brightness-95 ${
                                correct ? "bg-green/12 text-green" : "bg-red/12 text-red"
                              }`}
                            >
                              {correct ? <CheckIcon className="h-4 w-4" /> : <CloseIcon className="h-4 w-4" />}
                              {q.position}
                            </button>
                          );
                        })}
                      </div>

                      {/* The end of the booklet: no next passage, no next group
                          and no other subject in this paper. The strip has
                          nothing forward to offer, so this is the one next step
                          there is. */}
                      {!hasForward && (
                        <Link href={backHref} className={`${MAIN_BUTTON} mt-5 w-fit px-6`}>
                          {t("Back to {page}", { page: backLabel })}
                        </Link>
                      )}
                    </section>
                  )}

                  {/* WHERE THE PRINTED PAPER SPEAKS. The booklet ends its last
                      page with STOP, so STOP appears only where the paper puts
                      it: under the last question of a chain that actually covers
                      the printed test (PRINTED_UNITS).

                      When the transcription simply ran out before the test did,
                      that is said in words instead - a student must not be told
                      a test is over when 20 of its questions are just missing
                      from the source. */}
                  {sectionPosition === sectionTotal && chainCoversTest && (
                    <p className="text-center font-heading text-base tracking-[0.2em] text-text-2">{t("STOP")}</p>
                  )}
                  {sectionPosition === sectionTotal && !chainCoversTest && (
                    <p className="text-sm leading-6 text-text-2">
                      {t(
                        "The printed {test} Test has {printed} passages and this sitting has {total}. The rest could not be read from the source paper. This is where the transcription ends, not where the test does.",
                        { test: printedTestName, printed: PRINTED_UNITS[subject], total: sectionTotal }
                      )}
                    </p>
                  )}
                </>
              ) : null
            }
          />
        </div>

        {/* Mounted from the first time it is opened and only hidden after that:
            removing it would lose what the student typed into it. */}
        {calculatorEverOpened && (
          <div className={calculatorOpen ? "contents" : "contents invisible"}>
            <DesmosCalculator
              onClose={() => setCalculatorOpen(false)}
              boundsRef={pageRef}
              docked={calculatorDocked}
              onDockedChange={setCalculatorDocked}
            />
          </div>
        )}
        {referenceOpen && <ReferenceSheet onClose={() => setReferenceOpen(false)} boundsRef={pageRef} />}
      </div>

      {/* THE WAY ON, IN ORDER. The next passage GROUP inside this section first
          (the paired sitting), then the next passage of this test, then this
          same paper's next subject - the last passage of a Reading test is not
          the end of a sitting that also has a Math test, and sending the
          student out to a filtered list to switch a tab to reach it is the
          seam this closes. */}
      <nav aria-label={t("Sections in this paper")} className="shrink-0">
        <BottomBar
          notice={
            <div className="mx-auto w-full max-w-[47rem] px-4 text-base">
              {/* It stays until it is dismissed: a highlight that did not save is
                  worth one tap to acknowledge, and it must not race a student
                  who is mid-sentence. */}
              {saveNotice && (
                <div role="alert" className="flex items-center gap-3 pt-3 text-red">
                  <p className="min-w-0 flex-1">{t(saveNotice)}</p>
                  <button
                    type="button"
                    onClick={() => setSaveNotice(null)}
                    className="min-h-11 shrink-0 rounded-control bg-surface px-4 text-text hover:bg-lift"
                  >
                    {t("Close")}
                  </button>
                </div>
              )}
              {/* Always here and usually empty: a screen reader announces a
                  change inside a box it already knows. */}
              <div role="status">
                {isLastGroup && allAnswered && !allChecked && (
                  <p className="pt-3 text-text-2">{t("Check every question to see your score.")}</p>
                )}
                {isLastGroup && allAnswered && allChecked && (
                  <p className="flex items-center justify-between gap-3 pt-2 text-text">
                    <span className="font-medium">
                      {t("{correct} of {total} correct", { correct: rawScore, total: questions.length })}
                    </span>
                    <button
                      type="button"
                      onClick={() => document.getElementById("paper-result")?.scrollIntoView({ block: "start" })}
                      className="min-h-11 shrink-0 rounded-control bg-surface px-4 hover:bg-lift"
                    >
                      {t("See every question")}
                    </button>
                  </p>
                )}
              </div>
            </div>
          }
        >
          <div className="flex min-w-0 flex-1 justify-start">
            {!isFirstGroup ? (
              <button type="button" onClick={() => goToGroup(groupIndex - 1)} className={back}>
                <ArrowLeftIcon className="h-5 w-5" />
                <span className="max-sm:sr-only">{t("Questions {range}", { range: groupRange(groupIndex - 1) })}</span>
              </button>
            ) : previousSection ? (
              <Link href={`/app/past-papers/${previousSection.id}`} className={back}>
                <ArrowLeftIcon className="h-5 w-5" />
                <span className="max-sm:sr-only">{t(previousSection.label)}</span>
              </Link>
            ) : null}
          </div>

          {/* The same control practice has here, with the same list behind it.
              Practice counts places; a page of questions has no place, so this
              counts answers. */}
          <button
            type="button"
            onClick={openNavigator}
            aria-haspopup="dialog"
            aria-expanded={navigatorAt !== null}
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-control px-1 text-base whitespace-nowrap text-text-2 hover:bg-surface hover:text-text min-[360px]:px-3"
          >
            <span>
              {/* "3 of 10" / "3/10": a number pair, not a sentence, so it is
                  built here rather than through a "{a} of {b}" key, which
                  would match every untranslated line that has " of " in it. */}
              {locale === "uz"
                ? `${answeredCount}/${questions.length}`
                : `${answeredCount} of ${questions.length}`}
              <span className="max-sm:sr-only"> {t("answered")}</span>
            </span>
            <span className="sr-only">{t("Open the question navigator")}</span>
            <ChevronUpIcon className="h-4 w-4 shrink-0" />
          </button>

          <div className="flex min-w-fit flex-1 justify-end">
            {!isLastGroup ? (
              <button type="button" onClick={() => goToGroup(groupIndex + 1)} className={forward}>
                <span>
                  <span className="max-sm:sr-only">{t("Questions")} </span>
                  {groupRange(groupIndex + 1)}
                </span>
                <ArrowRightIcon className="h-5 w-5" />
              </button>
            ) : nextSection ? (
              <Link href={`/app/past-papers/${nextSection.id}`} className={forward}>
                {t(nextSection.label)}
                <ArrowRightIcon className="h-5 w-5" />
              </Link>
            ) : (
              otherSubject && (
                <Link href={`/app/past-papers/${otherSubject.id}`} className={forward}>
                  {t(otherSubject.label)}
                  <ArrowRightIcon className="h-5 w-5" />
                </Link>
              )
            )}
          </div>
        </BottomBar>
      </nav>

      {navigatorAt !== null && (
        <QuestionNavigator
          total={questions.length}
          numbers={questions.map((q) => q.position)}
          currentIndex={navigatorAt}
          answeredIndexes={answeredIndexes}
          onPick={(i) => {
            setNavigatorAt(null);
            goToQuestion(i);
          }}
          onClose={() => setNavigatorAt(null)}
        >
          {/* On a phone the passage is over the questions, a long way up. */}
          {isSplit && (
            <button
              type="button"
              onClick={() => {
                setNavigatorAt(null);
                scrollerRef.current?.scrollTo({ top: 0 });
              }}
              className="mt-4 min-h-12 w-full rounded-control border border-input-border text-base text-text hover:bg-lift md:hidden"
            >
              {t("Go to the passage")}
            </button>
          )}
        </QuestionNavigator>
      )}

      {/* Rendered inside the surface, never through a portal to <body>: in paper
          mode the surface may be the fullscreen element, and a dialog outside it
          would simply not be painted. */}
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
    </div>
  );
}

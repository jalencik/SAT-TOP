"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { QuestionBody, type RenderableQuestion } from "@/components/practice/QuestionBody";
import { submitPastPaperAnswer } from "@/lib/past-papers-answer";
import type { PastPaperQuestion, PastPaperSectionKind } from "@/lib/past-papers";
import { BackLink } from "@/components/app/BackLink";
import { useFocusMode } from "@/components/practice/useFocusMode";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BugReportModal } from "@/components/app/BugReportModal";
import { CloseIcon } from "@/components/practice/exam-icons";
import { BugIcon } from "@/components/app/icons";
import { AnnotatableHtml, type HighlightRequest } from "@/components/practice/AnnotatableHtml";
import { NotesPanel } from "@/components/practice/NotesPanel";
import {
  getPastPaperAnnotations,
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

type PerQuestionState = {
  selectedChoice: string | null;
  isCorrect: boolean | null;
  checked: boolean;
};

function toRenderable(
  q: PastPaperQuestion,
  section: PastPaperSectionKind
): RenderableQuestion {
  return {
    id: q.id,
    section: section === "math" ? "math" : "rw",
    questionType: q.choices ? "mcq" : "spr",
    stimulusHtml: q.stimulusHtml,
    stemHtml: q.stemHtml,
    choices: q.choices,
  };
}

export function PastPaperRunner({
  sectionKind,
  questions,
  initialAttempts,
  initialIndex,
  backHref,
  backLabel,
}: {
  sectionKind: PastPaperSectionKind;
  questions: PastPaperQuestion[];
  initialAttempts: Record<string, { selectedChoice: string | null; isCorrect: boolean | null }>;
  initialIndex: number;
  backHref: string;
  backLabel: string;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [sprDraft, setSprDraft] = useState("");
  const [states, setStates] = useState<Record<string, PerQuestionState>>(() => {
    const map: Record<string, PerQuestionState> = {};
    for (const q of questions) {
      const a = initialAttempts[q.id];
      map[q.id] = {
        selectedChoice: a?.selectedChoice ?? null,
        isCorrect: a?.isCorrect ?? null,
        // An answer already saved from a previous visit counts as checked -
        // resuming should not un-reveal a question the student already saw.
        checked: a != null && a.selectedChoice != null,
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
  // The ABC toggle in the question header. On by default, exactly as Bluebook
  // opens, and deliberately NOT reset per question - a student who turned the
  // cross-out circles off wants them off for the whole sitting.
  const [eliminateVisible, setEliminateVisible] = useState(true);
  const [bugOpen, setBugOpen] = useState(false);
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
    questionId: string;
    rows: Annotation[];
  }>({ questionId: "", rows: [] });
  // Which note card the caret should jump to. Carries a counter as well as an
  // id, so pressing the note button twice on the SAME highlight focuses it
  // twice - with the id alone the second press would not change the prop and
  // the panel would have nothing to react to.
  const [noteFocus, setNoteFocus] = useState<{ id: string; nonce: number } | null>(null);
  // A plain incrementing counter rather than Date.now(): react-hooks/purity
  // flags Date.now() as an impure call reachable from render.
  const noteFocusNonceRef = useRef(0);

  const question = questions[index];
  const state = states[question.id];
  const isLast = index === questions.length - 1;
  const isFirst = index === 0;

  const eliminated = useMemo(
    () => new Set(eliminatedMap[question.id] ?? []),
    [eliminatedMap, question.id]
  );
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

  // THE SCOPING RULE, in one expression: rows are only ever handed to the
  // renderer when they were loaded for the question now on screen. Paging to
  // question 12 shows nothing until 12's own read lands, rather than briefly
  // painting 11's offsets onto 12's passage - offsets are character counts into
  // a specific block, so those marks would land on whatever words happen to sit
  // at the same positions in a different question.
  const questionId = question.id;
  const annotations = useMemo(
    () => (loadedAnnotations.questionId === questionId ? loadedAnnotations.rows : NO_ANNOTATIONS),
    [loadedAnnotations, questionId]
  );
  // Split once here rather than inside the render callback: a fresh .filter()
  // on every render would be a new array identity every render, and
  // AnnotatableHtml repaints its DOM whenever that prop changes - wiping the
  // student's in-progress selection on any unrelated state change.
  const stimulusAnnotations = useMemo(
    () => annotations.filter((a) => a.target === "stimulus"),
    [annotations]
  );
  const stemAnnotations = useMemo(() => annotations.filter((a) => a.target === "stem"), [annotations]);

  // Loaded per question, on demand, rather than for the whole section up front.
  // A 52-question Reading section would otherwise mean 52 reads before the
  // first passage appeared, to draw marks on 51 questions nobody is looking at.
  // The runner already has every question's TEXT in memory (the page loads the
  // section in one go) so this is the only round trip paging costs.
  useEffect(() => {
    let cancelled = false;
    getPastPaperAnnotations(questionId)
      .then((rows) => {
        // The race guard. Cleanup flips this the instant questionId changes, so
        // a reply for a question the student has already left cannot paint over
        // the one they are on now.
        if (!cancelled) setLoadedAnnotations({ questionId, rows });
      })
      .catch(() => {
        // Highlights are an aid, not the question. Failing to load them leaves
        // the passage perfectly readable and answerable.
      });
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  function focusNote(id: string) {
    noteFocusNonceRef.current += 1;
    setNoteFocus({ id, nonce: noteFocusNonceRef.current });
  }

  async function handleSaveHighlight(
    target: AnnotationTarget,
    request: HighlightRequest,
    openNote: boolean
  ) {
    // Captured before the await: the student can page to another question while
    // the insert is in flight, and the row must be filed under the question it
    // was actually drawn on.
    const savedFor = questionId;
    // The server returns the row it actually stored, including its id, so the
    // mark that appears is the mark that persisted. An optimistic insert would
    // have to invent an id and could show a highlight that never saved.
    const created = await savePastPaperHighlight({
      questionId: savedFor,
      target,
      startOffset: request.startOffset,
      endOffset: request.endOffset,
      quotedText: request.quotedText,
      colour: request.colour,
      underline: request.underline,
      note: request.note,
      replaceIds: request.replaceIds,
    });
    if (!created) return;
    // Re-tagged with the question id on every write, so a highlight made before
    // the initial read landed is still kept rather than dropped for belonging
    // to the placeholder "" question. The filter is the local half of the
    // merge: the rows this highlight swallowed have just been deleted on the
    // server and must not be drawn under it in the meantime.
    //
    // The first clause is the slow-connection guard: if a DIFFERENT question's
    // rows have already loaded by the time this resolves, applying the write
    // would stamp loadedAnnotations back to the question that just saved and
    // bury the current question's visible highlights under it. Dropping the
    // stale write is correct - the row is safely on the server and loads
    // normally next time this question is opened.
    setLoadedAnnotations((prev) => {
      if (prev.questionId !== savedFor && prev.questionId !== "") return prev;
      const kept = prev.rows.filter((a) => !request.replaceIds.includes(a.id));
      return { questionId: savedFor, rows: [...kept, created] };
    });
    if (openNote) focusNote(created.id);
  }

  async function handleRestyleAnnotation(
    annotationId: string,
    colour: AnnotationColour,
    underline: AnnotationUnderline
  ) {
    // Recolouring is the one annotation change with no server round trip worth
    // waiting for - the mark repaints from local state immediately and the
    // write catches up.
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.map((a) => (a.id === annotationId ? { ...a, colour, underline } : a)),
    }));
    await setPastPaperAnnotationStyle(annotationId, colour, underline);
  }

  async function handleSaveNote(annotationId: string, note: string) {
    const trimmed = note.trim();
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.map((a) => (a.id === annotationId ? { ...a, note: trimmed || null } : a)),
    }));
    await setPastPaperAnnotationNote(annotationId, trimmed);
  }

  async function handleRemoveAnnotation(annotationId: string) {
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.filter((a) => a.id !== annotationId),
    }));
    await removePastPaperAnnotation(annotationId);
  }

  // Fullscreen is requested on the runner itself, not on <html>: both hide the
  // browser's chrome, but only this takes the sidebar, the mobile nav and the
  // "Paper SAT, 2017-2020 format" banner off the screen too, which is the part
  // of focus mode that matters. It is also why BugReportModal is rendered
  // inside this container below - an element outside the fullscreen element is
  // not painted at all.
  const containerRef = useRef<HTMLDivElement>(null);
  const focus = useFocusMode(containerRef);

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
  function submitSequenced(questionId: string, choice: string): Promise<{ isCorrect: boolean }> {
    const run = submitQueueRef.current.then(() => submitPastPaperAnswer(questionId, choice));
    submitQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  // Crossing a choice out and then picking it are contradictory instructions,
  // so the struck option cannot be answered. Mouse and touch already cannot
  // reach it (AnswerChoice disables the button), but the guard lives here, on
  // the one path every caller goes through, rather than being re-derived per
  // caller the way it was before.
  async function handlePick(label: string) {
    if (state.checked || eliminated.has(label)) return;
    updateState(question.id, { selectedChoice: label });
    const { isCorrect } = await submitSequenced(question.id, label);
    updateState(question.id, { isCorrect });
  }

  function toggleEliminate(label: string) {
    // Reads the REF, not the state variable - see eliminatedMapRef's comment.
    // Still computed outside the state updater, because updater functions must
    // stay pure and React may invoke one more than once.
    const current = new Set(eliminatedMapRef.current[question.id] ?? []);
    if (current.has(label)) {
      current.delete(label);
    } else {
      current.add(label);
    }
    eliminatedMapRef.current = { ...eliminatedMapRef.current, [question.id]: [...current] };
    setEliminatedMap(eliminatedMapRef.current);
  }

  async function handleCheck() {
    if (state.checked) return;
    if (question.choices) {
      // Mirrors the inline Check pill's own guard (AnswerChoiceList: showCheck
      // requires !isElim) - a student who crossed out the option they had
      // already picked must not be able to submit it.
      if (!state.selectedChoice || eliminated.has(state.selectedChoice)) return;
      updateState(question.id, { checked: true });
    } else {
      if (!sprDraft.trim()) return;
      const { isCorrect } = await submitSequenced(question.id, sprDraft);
      updateState(question.id, { selectedChoice: sprDraft, isCorrect, checked: true });
    }
  }

  function goTo(newIndex: number) {
    if (newIndex < 0 || newIndex >= questions.length) return;
    setIndex(newIndex);
    setSprDraft("");
    // Without this, a note card the student opened but never wrote in stays
    // "focused" - see NotesPanel's visibility rule - so coming back to this
    // question later would resurrect an empty card. Same reason QuestionScreen
    // clears it as part of loading a question.
    setNoteFocus(null);
  }

  const answeredCount = questions.filter((q) => states[q.id]?.checked).length;
  const allAnswered = answeredCount === questions.length;
  // Raw count only, same reasoning as ExamResults for mocks: no scaled score,
  // and no domain/skill breakdown - PastPaperQuestion carries neither field
  // (see src/lib/past-papers.ts), because this data was hand-transcribed from
  // a 2017-2020 paper PDF and CB's own answer-key source for it, not the
  // digital bank's metadata-rich pipeline. Showing a breakdown here would mean
  // inventing categories that do not exist in the source.
  const rawScore = questions.filter((q) => states[q.id]?.isCorrect).length;

  // Same rule QuestionBody uses to decide whether to draw two panes at all
  // (its `isSplit`): a question with a stimulus gets passage-left /
  // question-right, one without stays a single column.
  const isSplit = Boolean(question.stimulusHtml);

  return (
    // max-w-2xl (672px) was strangling the split reading layout. QuestionBody
    // turns the two panes side by side at md (768px VIEWPORT, not a container
    // query) - so on a desktop the panes did go horizontal, but inside this
    // 672px shell, which left each of them about 336px wide. The passage came
    // out as a column of two or three words per line. QuestionScreen and
    // ExamScreen put no cap here at all for exactly this reason; Past Papers
    // was the outlier.
    //
    // max-w-6xl (1152px) rather than no cap: the passage pane takes the
    // majority of this width, and uncapped on an ultra-wide monitor that
    // becomes a 1400px-plus line of prose, which reads worse than the
    // too-narrow version. 1152px puts the passage at roughly 645px of text -
    // about the 80 characters a line wants.
    //
    // Still max-w-2xl with no stimulus: a single-column question has nothing
    // to fill the extra width with, and widening its card would only float a
    // 672px text column inside a 1152px box.
    //
    // In focus mode the cap comes OFF and the shell goes fixed inset-0. Both
    // halves matter. fixed inset-0 covers the app shell even on browsers that
    // refused the fullscreen request (iOS Safari has no
    // Element.requestFullscreen at all), so "only the question is on screen"
    // holds either way - the same fallback QuestionScreen relies on. And the
    // cap has to go with it, because a fixed element that is still capped at
    // 1152px and centred would leave the sidebar and the page banner showing
    // down both sides of it. Nothing is lost by dropping it: QuestionBody caps
    // the passage column at max-w-2xl internally, so a fullscreen passage is
    // still a readable measure rather than one 1800px line.
    <div
      ref={containerRef}
      className={`flex w-full flex-1 flex-col px-4 py-5 ${
        focus.active
          ? "fixed inset-0 z-50 overflow-y-auto bg-canvas"
          : `mx-auto ${isSplit ? "max-w-6xl" : "max-w-2xl"}`
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <BackLink href={backHref} label={backLabel} />
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs text-text-3">
            {answeredCount} / {questions.length} answered
          </span>
          {/* The same overflow menu the exam surface uses, unmodified: focus
              mode, the theme switch and a bug report. Past Papers passes no
              onContinueLater/onCloseMock - there is no timed session here to
              leave, the student can simply walk away and the answers are
              already saved. */}
          <MoreMenu
            focusActive={focus.active}
            onToggleFocusMode={() => (focus.active ? focus.exit() : focus.enter())}
            onBugReport={() => setBugOpen(true)}
          />
        </div>
      </div>

      {/* Calm and factual, never punitive - the same wording ExamTopBar uses,
          because it is the same event. It reports, it does not accuse, and
          useFocusMode takes it off screen after a few seconds. */}
      {focus.bannerVisible && (
        <div
          role="status"
          className="mt-3 flex min-h-11 shrink-0 items-center gap-2 rounded-[2px] border border-divider bg-surface px-3 text-sm text-text-2"
        >
          <span className="min-w-0">
            You left the question. Focus mode: {focus.interruptions}{" "}
            {focus.interruptions === 1 ? "interruption" : "interruptions"}.
          </span>
          <button
            type="button"
            onClick={focus.dismissBanner}
            aria-label="Dismiss this notice"
            className="ml-auto flex min-h-11 min-w-11 shrink-0 items-center justify-center text-text-3 hover:text-text"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Position dots - tap any to jump straight there. Scrolls horizontally
          on a phone rather than wrapping, so it never pushes the question
          below the fold on a 375px screen. */}
      <div className="mt-3 -mx-4 overflow-x-auto px-4">
        <div className="flex gap-1.5 pb-1">
          {questions.map((q, i) => {
            const s = states[q.id];
            const isCurrent = i === index;
            let dotClass = "border-divider text-text-3";
            if (s?.checked) {
              dotClass =
                s.isCorrect === true
                  ? "border-green bg-green/15 text-green"
                  : "border-red bg-red/15 text-red";
            }
            if (isCurrent) dotClass += " ring-2 ring-blue";
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Question ${q.position}${isCurrent ? " (current)" : ""}`}
                aria-current={isCurrent ? "true" : undefined}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border text-xs font-medium ${dotClass}`}
              >
                {q.position}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex-1 rounded-[2px] border border-divider bg-surface">
        <QuestionBody
          question={toRenderable(question, sectionKind)}
          splitResizable
          // The passage takes the majority, per the Past Papers spec: these
          // are the long 2017-2020 prose passages, and the student reads far
          // more than they answer. The mock exam and practice keep the even
          // Bluebook split - this is a per-surface prop, not a change to the
          // shared default. Still draggable from here, 25% to 75%.
          defaultSplitPercent={62}
          selectedChoice={state.selectedChoice}
          sprValue={question.choices ? "" : (state.selectedChoice ?? sprDraft)}
          eliminated={eliminated}
          locked={state.checked}
          revealAnswer={state.checked ? question.correctAnswer : null}
          // Past papers keeps its own behaviour: it reveals on the first check,
          // because this is a completed exam being reviewed rather than a
          // drill. AnswerChoiceList now takes the SET of wrong picks instead of
          // a boolean, so the single wrong choice is handed over as a one-item
          // set. Without this the screen would silently lose its red entirely.
          wrongChoices={
            state.checked && state.selectedChoice && state.selectedChoice !== question.correctAnswer
              ? new Set([state.selectedChoice])
              : undefined
          }
          onPick={handlePick}
          onSprChange={setSprDraft}
          onToggleEliminate={toggleEliminate}
          eliminateVisible={eliminateVisible}
          onCheck={handleCheck}
          // The same three-pen toolbar the question bank and the mock exam use,
          // unmodified - it is handed a different set of rows and a different
          // set of save handlers, and nothing else about it changes.
          renderHtml={({ html, block, className }) => (
            <AnnotatableHtml
              // New question, new offset space - remount rather than repaint.
              // The key is also the second half of the per-question scoping:
              // even if a stale read did slip through, a remount throws away
              // the painted DOM and any toolbar left open over the old passage.
              key={`${question.id}-${block}`}
              html={html}
              className={className}
              annotations={block === "stimulus" ? stimulusAnnotations : stemAnnotations}
              onSave={(request, openNote) => void handleSaveHighlight(block, request, openNote)}
              onRestyle={(id, colour, underline) => void handleRestyleAnnotation(id, colour, underline)}
              onRemove={(id) => void handleRemoveAnnotation(id)}
              onOpenNote={(id) => focusNote(id)}
            />
          )}
          // One panel for the whole question, holding notes from the passage
          // and from the stem together - a student looking for what they wrote
          // does not care which half of the screen it came from. On a 375px
          // phone the panes stack, so this lands directly under the passage and
          // above the stem; it renders nothing at all when there are no notes.
          notesPanel={
            <NotesPanel
              annotations={annotations}
              focusId={noteFocus?.id ?? null}
              focusKey={noteFocus?.nonce ?? 0}
              onChangeNote={(id, note) => void handleSaveNote(id, note)}
              onRemoveNote={(id) => {
                void handleSaveNote(id, "");
                // Deleting the note this card is focused on has to release that
                // focus too, or the empty card it leaves behind keeps matching
                // NotesPanel's "id === focusId" test and never clears.
                setNoteFocus((prev) => (prev?.id === id ? null : prev));
              }}
            />
          }
          headerBar={
            <PastPaperHeaderBar
              eliminateVisible={eliminateVisible}
              onToggleEliminateVisible={() => setEliminateVisible((v) => !v)}
              onReport={() => setBugOpen(true)}
            />
          }
          beforeStem={
            <p className="mb-2 text-xs font-medium tracking-wide text-text-3 uppercase">
              Question {question.position} of {questions.length}
            </p>
          }
          actionBar={
            <div className="flex items-center justify-between gap-3 border-t border-divider px-6 py-4">
              <button
                type="button"
                onClick={() => goTo(index - 1)}
                disabled={isFirst}
                className="flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                disabled={isLast}
                className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent disabled:opacity-40"
              >
                Next
              </button>
            </div>
          }
        >
          {state.checked && (
            <div className="mt-6 border-t border-divider pt-4">
              <p className="font-heading text-sm text-text">
                {state.isCorrect ? "Correct" : "Incorrect"} — correct answer: {question.correctAnswer}
              </p>
              <div
                className="prose-question mt-2 text-sm text-text-2"
                dangerouslySetInnerHTML={{ __html: question.rationaleHtml }}
              />
            </div>
          )}
        </QuestionBody>
      </div>

      {/* The finish screen. mock/ExamResults.tsx is the reference pattern
          (CLAUDE.md non-negotiable #8's sibling idea: reuse the renderer,
          don't build a second one from scratch) - same animate-pop headline
          score, same animate-rise detail below it, same "raw count, not a
          scaled score" honesty. What's deliberately absent: a section/domain
          breakdown, because getSectionQuestions() never carries that for past
          papers (see the rawScore comment above) - unlike the mock exam,
          which always has a real rw/math split to show. */}
      {isLast && allAnswered && (
        <div className="animate-pop mt-4 rounded-[2px] border border-divider bg-surface p-5 text-center">
          <p className="text-xs text-text-3 uppercase tracking-wide">Section complete - raw score</p>
          <p className="font-heading text-3xl text-text">
            {rawScore} <span className="text-lg font-normal text-text-3">/ {questions.length}</span>
          </p>
          <p className="mt-1 text-xs text-text-3">
            A count of correct answers, not an estimated SAT score - this paper predates the digital
            exam&apos;s scale and has no official curve to convert with.
          </p>

          <div
            className="animate-rise mt-4 grid grid-cols-6 gap-1.5 sm:grid-cols-10"
            style={{ animationDelay: "100ms" }}
          >
            {questions.map((q) => {
              const correct = states[q.id]?.isCorrect === true;
              return (
                <span
                  key={q.id}
                  title={`Question ${q.position}: ${correct ? "correct" : "incorrect"}`}
                  className={`flex h-9 items-center justify-center rounded-[2px] border text-xs font-medium ${
                    correct ? "border-green bg-green/15 text-green" : "border-red bg-red/15 text-red"
                  }`}
                >
                  {q.position}
                </span>
              );
            })}
          </div>

          <Link
            href={backHref}
            className="animate-rise mt-5 inline-flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
            style={{ animationDelay: "180ms" }}
          >
            Back to {backLabel}
          </Link>
        </div>
      )}

      {/* Rendered inside the shell, never through a portal to <body>: in focus
          mode the shell is the fullscreen element, and a dialog outside it
          would simply not be painted. Both the header's flag and the overflow
          menu's "Bug report" row open this one modal, exactly as on the
          question bank screen. */}
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
    </div>
  );
}

// The grey bar above the question, Past Papers' cut of it.
//
// NOT QuestionHeaderBar. That component's `marked`/`onToggleMark` are required
// props, and Past Papers has nothing to write them to: marked_for_review and
// saved live on question_attempts, which is foreign-keyed to public.questions,
// and a past paper question is a row in past_paper_questions instead. Passing
// a no-op would put a Mark for Review button on screen that silently does
// nothing - worse than no button. So this bar carries only the two controls
// that DO work here, styled from QuestionHeaderBar so the two screens look
// like one product. Give past papers a real bookmark table and the right move
// is to delete this and use QuestionHeaderBar.
function PastPaperHeaderBar({
  eliminateVisible,
  onToggleEliminateVisible,
  onReport,
}: {
  eliminateVisible: boolean;
  onToggleEliminateVisible: () => void;
  onReport: () => void;
}) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-end gap-2 border-b border-divider bg-surface px-3 py-2">
      <button
        type="button"
        onClick={onReport}
        aria-label="Report a problem with this question"
        title="Report a problem with this question"
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[2px] border border-divider px-2 text-sm text-text-2 hover:text-text"
      >
        <BugIcon className="h-4 w-4" />
        <span className="hidden md:inline">Report</span>
      </button>

      {/* Blue fill = circles visible. Unfilled = circles hidden and the option
          boxes take back that horizontal space - which is why this belongs on
          a 375px screen at all. text-canvas rather than text-on-blue because
          canvas flips with the theme and stays readable on both blues. */}
      <button
        type="button"
        onClick={onToggleEliminateVisible}
        aria-pressed={eliminateVisible}
        aria-label={eliminateVisible ? "Hide the cross-out buttons" : "Show the cross-out buttons"}
        title={eliminateVisible ? "Hide the cross-out buttons" : "Show the cross-out buttons"}
        className={`flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border px-3 text-sm font-medium ${
          eliminateVisible
            ? "border-blue bg-blue text-canvas"
            : "border-input-border bg-canvas text-text-2 hover:text-text"
        }`}
      >
        <span className="relative">
          ABC
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current"
          />
        </span>
      </button>
    </div>
  );
}

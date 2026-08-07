"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getQuestionWithAttempt,
  submitAnswer,
  setMarkedForReview,
  setSaved,
  getCommunityStats,
  type QuestionData,
  type AttemptState,
  type CommunityChoiceStat,
} from "@/lib/practice-session";
import { isAnswerCorrect } from "@/lib/answer-check";
import { MountainIcon, TimerIcon, SavedIcon, VocabIcon, ListIcon, ArrowLeftIcon } from "@/components/app/icons";
import { ThemeToggle } from "@/components/app/ThemeToggle";
import { QuestionNavigator } from "@/components/practice/QuestionNavigator";
import { BugReportModal } from "@/components/app/BugReportModal";
import { AddVocabWordModal } from "@/components/practice/AddVocabWordModal";
import { QuestionBody, CHOICE_KEYS } from "@/components/practice/QuestionBody";
import { SessionSummary, type SessionResult } from "@/components/practice/SessionSummary";
import { QuestionChips } from "@/components/practice/QuestionChips";
import { ExplanationPanel } from "@/components/practice/ExplanationPanel";
import { AnnotatableHtml, type PendingSelection } from "@/components/practice/AnnotatableHtml";
import {
  getAnnotations,
  addHighlight,
  setAnnotationNote,
  removeAnnotation,
  type Annotation,
  type AnnotationTarget,
} from "@/lib/annotations";

// One shared frozen empty array, so "this question has no highlights yet" is
// the same identity on every render. A fresh [] would be a new identity each
// time and would repaint AnnotatableHtml's DOM on every timer tick.
const NO_ANNOTATIONS: Annotation[] = [];

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// Describes the student's place in a run of practice sessions. Optional: the
// Saved and Mistakes lists render this same screen over a fixed set of
// questions, where "the next session" means nothing, and they simply omit it.
export type PracticeSessionMeta = {
  number: number;
  continueHref: string | null;
  autoContinue: boolean;
  reusingAnswered: boolean;
  remainingUnseen: number;
};

export function QuestionScreen({
  questionIds,
  initialIndex = 0,
  returnHref = "/app/question-bank",
  session,
}: {
  questionIds: string[];
  initialIndex?: number;
  returnHref?: string;
  session?: PracticeSessionMeta;
}) {
  const router = useRouter();
  const [index, setIndex] = useState(initialIndex);
  const [question, setQuestion] = useState<QuestionData | null>(null);
  const [attempt, setAttempt] = useState<AttemptState | null>(null);
  const [pendingChoice, setPendingChoice] = useState<string | null>(null);
  const [sprValue, setSprValue] = useState("");
  const [checked, setChecked] = useState(false);
  const [eliminated, setEliminated] = useState<Set<string>>(new Set());
  const [seconds, setSeconds] = useState(0);
  const [timerVisible, setTimerVisible] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);
  const [results, setResults] = useState<SessionResult[]>([]);
  const [finished, setFinished] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  // Explanation is docked beside the question on desktop the moment it is
  // checked. On a phone it starts collapsed - "View explanation" opens it as
  // a full sheet - and this is what that sheet's open/closed state is.
  const [explanationExpanded, setExplanationExpanded] = useState(false);
  const [communityStats, setCommunityStats] = useState<CommunityChoiceStat[] | null>(null);
  // Highlights are stored WITH the question they were loaded for, rather than
  // in a bare array that an effect clears on every question change. Two
  // reasons: clearing synchronously inside an effect is the cascading render
  // react-hooks/set-state-in-effect rejects, and tagging them makes it
  // structurally impossible to paint one question's highlights onto another's
  // passage during the moment between switching questions and the new read
  // arriving.
  const [loadedAnnotations, setLoadedAnnotations] = useState<{
    questionId: string;
    rows: Annotation[];
  }>({ questionId: "", rows: [] });
  const containerRef = useRef<HTMLDivElement>(null);

  const currentId = questionIds[index];
  const annotations = useMemo(
    () => (loadedAnnotations.questionId === currentId ? loadedAnnotations.rows : NO_ANNOTATIONS),
    [loadedAnnotations, currentId]
  );

  // Split once here rather than inside the render callback: a fresh
  // .filter() every render would be a new array identity every render, and
  // AnnotatableHtml repaints its DOM whenever that changes - which would wipe
  // the student's in-progress text selection on any unrelated state change,
  // including the once-a-second timer tick.
  const stimulusAnnotations = useMemo(
    () => annotations.filter((a) => a.target === "stimulus"),
    [annotations]
  );
  const stemAnnotations = useMemo(() => annotations.filter((a) => a.target === "stem"), [annotations]);

  const isLast = index === questionIds.length - 1;

  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    getQuestionWithAttempt(currentId).then(({ question, attempt }) => {
      if (cancelled) return;
      setQuestion(question);
      setAttempt(attempt);
      setPendingChoice(attempt.selectedChoice);
      setSprValue(question.questionType === "spr" ? (attempt.selectedChoice ?? "") : "");
      setChecked(attempt.selectedChoice !== null);
      setEliminated(new Set());
      setCommunityStats(null);
      // Reopening an already-answered question (from Mistakes, or coming back
      // to it) should show the same community read a fresh check would.
      if (attempt.selectedChoice !== null && question.questionType === "mcq") {
        getCommunityStats(question.id).then((stats) => {
          if (!cancelled) setCommunityStats(stats);
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentId]);

  // Phase 10. Loaded separately from the question so a slow annotation read
  // never delays the question itself appearing - a student with no highlights
  // should not wait on an empty list.
  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    getAnnotations(currentId)
      .then((rows) => {
        if (!cancelled) setLoadedAnnotations({ questionId: currentId, rows });
      })
      .catch(() => {
        // Highlights are an aid, not the question. Failing to load them leaves
        // the passage perfectly usable, so this stays silent rather than
        // throwing an error screen over a readable question.
      });
    return () => {
      cancelled = true;
    };
  }, [currentId]);

  useEffect(() => {
    if (finished) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [finished]);

  async function handleCreateHighlight(target: AnnotationTarget, selection: PendingSelection) {
    if (!question) return;
    // Captured before the await: the student can move to another question
    // while the insert is in flight, and the row must be filed under the
    // question it was actually drawn on.
    const questionId = question.id;
    // The server returns the row it actually stored, including its id, so the
    // mark that appears is the mark that persisted. An optimistic insert would
    // have to invent an id and could show a highlight that never saved.
    const created = await addHighlight({
      questionId: question.id,
      target,
      startOffset: selection.startOffset,
      endOffset: selection.endOffset,
      quotedText: selection.quotedText,
    });
    if (!created) return;
    // Re-tagged with the question id on every write, so a highlight made
    // before the initial read landed is still kept rather than dropped for
    // belonging to the placeholder "" question.
    setLoadedAnnotations((prev) => ({
      questionId: questionId,
      rows: prev.questionId === questionId ? [...prev.rows, created] : [created],
    }));
  }

  async function handleSaveNote(annotationId: string, note: string) {
    const trimmed = note.trim();
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.map((a) => (a.id === annotationId ? { ...a, note: trimmed || null } : a)),
    }));
    await setAnnotationNote(annotationId, trimmed);
  }

  async function handleRemoveAnnotation(annotationId: string) {
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.filter((a) => a.id !== annotationId),
    }));
    await removeAnnotation(annotationId);
  }

  // One row per question. Re-answering after "Try again" replaces the earlier
  // row so the summary reflects where the student actually ended up.
  function recordResult(q: QuestionData, correct: boolean) {
    setResults((prev) => {
      const row = { questionId: q.id, skill: q.skill, correct, seconds };
      const existing = prev.findIndex((r) => r.questionId === q.id);
      if (existing === -1) return [...prev, row];
      const next = [...prev];
      next[existing] = row;
      return next;
    });
  }

  // Questions reached from Mistakes/Saved load already answered, which would
  // otherwise leave every input disabled - the one thing a student on the
  // Mistakes page actually came to do is attempt it again.
  function handleTryAgain() {
    setChecked(false);
    setPendingChoice(null);
    setSprValue("");
    setEliminated(new Set());
    setSeconds(0);
    setCommunityStats(null);
    setExplanationExpanded(false);
  }

  async function handlePick(choiceLabel: string) {
    if (!question || checked) return;
    setPendingChoice(choiceLabel);
    const { isCorrect } = await submitAnswer(question.id, choiceLabel);
    setAttempt((prev) => (prev ? { ...prev, selectedChoice: choiceLabel, isCorrect } : prev));
  }

  async function handleCheck() {
    if (!question || checked) return;
    if (question.questionType === "spr") {
      if (!sprValue.trim()) return;
      const { isCorrect } = await submitAnswer(question.id, sprValue);
      setAttempt((prev) => (prev ? { ...prev, selectedChoice: sprValue, isCorrect } : prev));
      recordResult(question, isCorrect);
    } else {
      if (!pendingChoice) return;
      recordResult(question, isAnswerCorrect("mcq", pendingChoice, question.correctAnswer));
      // Fire and forget: below the 30-response threshold this is just null and
      // nothing renders, so there is nothing to wait on before revealing.
      void getCommunityStats(question.id).then(setCommunityStats);
    }
    setChecked(true);
  }

  function goTo(newIndex: number) {
    if (newIndex < 0 || newIndex >= questionIds.length) return;
    setIndex(newIndex);
    setSeconds(0);
    setMoreOpen(false);
    // A new question's explanation must open collapsed on a phone, never
    // inherit the last question's sheet sitting open over the new stem.
    setExplanationExpanded(false);
  }

  function handleAdvance() {
    if (isLast) {
      // Endless practice never stops at a summary: finishing a batch rolls
      // straight into the next one. Leaving is done with the exit control in
      // the header, which is always on screen.
      if (session?.autoContinue && session.continueHref) {
        router.push(session.continueHref);
        return;
      }
      setFinished(true);
      return;
    }
    goTo(index + 1);
  }

  function handleRestart() {
    setResults([]);
    setFinished(false);
    setIndex(0);
    setSeconds(0);
  }

  async function toggleMark() {
    if (!question || !attempt) return;
    const next = !attempt.markedForReview;
    setAttempt({ ...attempt, markedForReview: next });
    await setMarkedForReview(question.id, next);
  }

  async function toggleSave() {
    if (!question || !attempt) return;
    const next = !attempt.saved;
    setAttempt({ ...attempt, saved: next });
    await setSaved(question.id, next);
  }

  function toggleEliminate(label: string) {
    setEliminated((prev) => {
      const next = new Set(prev);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  }

  // Fullscreen on the whole document, not just the question pane - anything
  // narrower leaves browser chrome and the rest of the app on screen, which
  // is the opposite of what focus mode is for.
  function toggleFocusMode() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    setMoreOpen(false);
  }

  // Students drilling a 100-question set work far faster on the keyboard than
  // with a mouse, and the real Bluebook app supports the same muscle memory.
  useEffect(() => {
    if (finished) return;
    // While any overlay is open its keystrokes belong to it. Without this,
    // pressing Enter in the bug-report textarea silently advanced the question
    // behind the dialog, and a/b/c/d answered it. The explanation sheet only
    // covers the screen below lg - see ExplanationPanel - but explanationExpanded
    // only ever becomes true from the phone-only "View explanation" button, so
    // this never blocks arrow-key navigation on desktop.
    if (bugOpen || vocabOpen || navOpen || explanationExpanded) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) {
        if (event.key === "Enter" && checked) handleAdvance();
        return;
      }
      // A focused button or link owns its own Enter/Space - swallowing those
      // here would leave keyboard-only students unable to use the sidebar.
      if (tag === "BUTTON" || tag === "A" || tag === "SELECT") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Enter") {
        event.preventDefault();
        if (checked) handleAdvance();
        else handleCheck();
        return;
      }
      if (event.key === "ArrowRight" && checked && !isLast) {
        event.preventDefault();
        goTo(index + 1);
        return;
      }
      if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        goTo(index - 1);
        return;
      }
      const keyIndex = CHOICE_KEYS.indexOf(event.key.toLowerCase());
      if (keyIndex !== -1 && question?.questionType === "mcq" && question.choices && !checked) {
        const choice = question.choices[keyIndex];
        if (choice) {
          event.preventDefault();
          handlePick(choice.label);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (finished) {
    return (
      <SessionSummary
        results={results}
        totalQuestions={questionIds.length}
        returnHref={returnHref}
        onPracticeAgain={handleRestart}
        sessionNumber={session?.number}
        continueHref={session?.continueHref ?? null}
        reusingAnswered={session?.reusingAnswered ?? false}
        remainingUnseen={session?.remainingUnseen ?? 0}
      />
    );
  }

  if (!question || !attempt) {
    return (
      <div className="flex flex-1 items-center justify-center text-text-2" role="status" aria-live="polite">
        Loading…
      </div>
    );
  }

  const answeredCorrectly = checked && attempt.isCorrect;
  const progressPercent = Math.round(((index + 1) / questionIds.length) * 100);

  return (
    // Bounded to the viewport so the answer controls stay pinned at the bottom
    // and only the question body scrolls - a long math question must never
    // push Check/Next off the screen.
    <div ref={containerRef} className="flex h-full min-h-0 flex-1 flex-col bg-canvas">
      {/* top bar */}
      <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-divider px-4">
        <div className="flex items-center gap-3">
          <Link
            href={returnHref}
            aria-label="Back to the question list"
            // min-w-11: below sm the label is hidden and only the 16px arrow
            // remains, which left the escape hatch out of a practice session
            // at 41.6px wide - under the 44px floor.
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[2px] border border-divider px-3 text-sm text-text-2 hover:text-text"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Back</span>
          </Link>
          <MountainIcon className="hidden text-yellow sm:block" />
        </div>
        <div className="flex items-center gap-3">
          {timerVisible ? (
            <button
              onClick={() => setTimerVisible(false)}
              title="Hide timer"
              // Without this the name is just the clock reading - "1:12 button"
              // tells a screen reader nothing about what pressing it does. The
              // width floor matters too: a short time like "0:05" rendered the
              // control at 41.6px.
              aria-label={`Hide timer, ${formatTime(seconds)} elapsed`}
              className="flex min-h-11 min-w-11 items-center justify-center gap-1 text-sm text-text-2"
            >
              <TimerIcon className="h-4 w-4" /> {formatTime(seconds)}
            </button>
          ) : (
            <button onClick={() => setTimerVisible(true)} className="min-h-11 text-sm text-text-2">
              Show timer
            </button>
          )}
          <button
            onClick={toggleMark}
            className={`min-h-11 rounded-[2px] border px-3 text-sm ${
              attempt.markedForReview ? "border-yellow text-yellow" : "border-divider text-text-2"
            }`}
          >
            {attempt.markedForReview ? "Marked" : "Mark for review"}
          </button>
          <div className="relative">
            <button
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="More options"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-2"
            >
              ⋯
            </button>
            {moreOpen && (
              <div className="absolute right-0 z-20 mt-1 w-52 rounded-[2px] border border-divider bg-surface py-1 shadow-lg">
                <MenuItem label="Focus mode" onClick={toggleFocusMode} />
                <div className="px-3 py-1">
                  <ThemeToggle withLabel className="text-text hover:text-blue" />
                </div>
                <MenuItem
                  label="Report a bug"
                  onClick={() => {
                    setBugOpen(true);
                    setMoreOpen(false);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* progress through the set - a visible finish line keeps students going */}
      <div className="h-0.5 w-full bg-divider" role="presentation">
        <div
          className="h-full bg-blue transition-[width] duration-300 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* body row - the question on the left, the explanation docked to its
          right on desktop (ExplanationPanel is `hidden` below lg unless the
          student opened it, and always visible at lg+ once checked). */}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <QuestionBody
            question={question}
            selectedChoice={pendingChoice}
            sprValue={sprValue}
            eliminated={eliminated}
            locked={checked}
            revealAnswer={checked ? question.correctAnswer : null}
            onPick={handlePick}
            onSprChange={setSprValue}
            onToggleEliminate={toggleEliminate}
            communityStats={communityStats}
            // Phase 10, practice only. ExamScreen passes neither of these two, so
            // the exam keeps the plain renderer and the fixed 50/50 split.
            splitResizable
            renderHtml={({ html, block, className }) => (
              <AnnotatableHtml
                // New question, new offset space - remount rather than repaint.
                key={`${question.id}-${block}`}
                html={html}
                className={className}
                annotations={block === "stimulus" ? stimulusAnnotations : stemAnnotations}
                onCreate={(selection) => void handleCreateHighlight(block, selection)}
                onSaveNote={(id, note) => void handleSaveNote(id, note)}
                onRemove={(id) => void handleRemoveAnnotation(id)}
              />
            )}
            beforeStem={
              // Identity of the question sits in its own panel above the stem
              // rather than trailing under the answer as a stray line of text.
              <div className="mb-5 rounded-[2px] border border-divider bg-surface px-4 py-3">
                <QuestionChips
                  section={question.section}
                  domain={question.domain}
                  skill={question.skill}
                  difficulty={question.difficulty}
                />
              </div>
            }
            stemAside={
              <button
                onClick={toggleSave}
                className="min-h-11 min-w-11 shrink-0 text-text-3 hover:text-yellow"
                aria-label={attempt.saved ? "Remove from saved" : "Save question"}
                aria-pressed={attempt.saved}
              >
                <SavedIcon className={attempt.saved ? "text-yellow" : ""} />
              </button>
            }
          >
            {checked && (
              <div
                className={`animate-rise mt-5 flex items-center gap-2 rounded-[2px] border px-4 py-3 ${
                  answeredCorrectly ? "border-green/40 bg-green/10" : "border-red/40 bg-red/10"
                }`}
                role="status"
                aria-live="polite"
              >
                <span className={`font-medium ${answeredCorrectly ? "text-green" : "text-red"}`}>
                  {answeredCorrectly ? "Correct" : "Not quite"}
                </span>
                {!answeredCorrectly && (
                  <span className="text-sm text-text-2">Correct answer: {question.correctAnswer}</span>
                )}
                <button
                  onClick={handleTryAgain}
                  className="ml-auto min-h-11 shrink-0 rounded-[2px] border border-divider px-3 text-sm text-text-2 hover:text-text"
                >
                  Try again
                </button>
              </div>
            )}

            {/* Below lg, ExplanationPanel is a sheet the student opens, not a
                dock they can already see - see its header comment - so a phone
                needs its own way in. At lg+ the panel sits in the row to the
                right the moment the question is checked, and this button would
                be redundant, hence lg:hidden. */}
            {checked && (
              <button
                onClick={() => setExplanationExpanded(true)}
                className="animate-rise mt-4 flex min-h-11 w-full items-center justify-center rounded-[2px] border border-divider text-sm text-text-2 hover:text-text lg:hidden"
              >
                View explanation
              </button>
            )}
          </QuestionBody>
        </div>

        {/* Explanation, Ask AI and Question Info - see ExplanationPanel's
            header comment. Keyed by question id: its own "which choice is
            open" state has to reset on a new question exactly like
            AnnotatableHtml's offset space does above, and a key is the only
            way to force that since the panel has no effect watching question.id. */}
        {checked && (
          <ExplanationPanel
            key={question.id}
            question={question}
            selectedChoice={pendingChoice}
            expanded={explanationExpanded}
            onClose={() => setExplanationExpanded(false)}
            onReport={() => setBugOpen(true)}
          />
        )}
      </div>

      {/* bottom bar - the full desktop row needs ~408px of content and a 375px
          phone only offers 343px, so it used to overflow into a sideways
          scroll and Check, the most-pressed control in the app, was the thing
          that got clipped. On phones Previous collapses to its arrow, the
          navigator drops its icon, paddings tighten, and every control on the
          right is shrink-0 so Check can never be the one that gives way.
          Everything stays >=44x44. */}
      <div className="relative flex min-h-14 shrink-0 items-center justify-between gap-1.5 border-t border-divider bg-canvas px-2 sm:gap-2 sm:px-4">
        <button
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          aria-label="Previous question"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] border border-divider text-sm text-text-2 disabled:opacity-40 sm:px-4"
        >
          <ArrowLeftIcon className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">Previous</span>
        </button>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {/* Position in the set, and the way into the full question list. */}
          <button
            onClick={() => setNavOpen(true)}
            className="flex min-h-11 items-center gap-2 rounded-[2px] border border-divider px-2 text-sm text-text hover:border-blue sm:px-4"
          >
            <ListIcon className="hidden h-4 w-4 text-text-3 sm:block" />
            <span className="whitespace-nowrap font-medium">
              {index + 1} <span className="text-text-3">of</span> {questionIds.length}
            </span>
          </button>

          {/* Collecting unknown words is a Reading & Writing habit; on Math it
              was just an extra control in the way. */}
          {question.section === "rw" && (
            <button
              onClick={() => setVocabOpen(true)}
              aria-label="Add a word to your vocabulary"
              title="Add a word to your vocabulary"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] border border-divider text-text-3 hover:text-text"
            >
              <VocabIcon />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {!checked && (
            <button
              onClick={handleAdvance}
              className="min-h-11 min-w-11 shrink-0 rounded-[2px] px-2 text-sm text-text-3 hover:text-text sm:px-3"
            >
              {isLast ? "Finish" : "Skip"}
            </button>
          )}
          <button
            onClick={checked ? handleAdvance : handleCheck}
            className="min-h-11 shrink-0 rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent sm:px-6"
          >
            {checked ? (isLast ? "Finish" : "Next") : "Check"}
          </button>
        </div>
      </div>

      {navOpen && (
        <QuestionNavigator
          total={questionIds.length}
          currentIndex={index}
          onPick={(i) => {
            goTo(i);
            setNavOpen(false);
          }}
          onClose={() => setNavOpen(false)}
        />
      )}

      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
      <AddVocabWordModal open={vocabOpen} onClose={() => setVocabOpen(false)} />
    </div>
  );
}

function MenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-11 w-full items-center px-3 text-left text-sm text-text hover:bg-canvas">
      {label}
    </button>
  );
}


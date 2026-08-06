"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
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

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function QuestionScreen({
  questionIds,
  initialIndex = 0,
  returnHref = "/app/question-bank",
}: {
  questionIds: string[];
  initialIndex?: number;
  returnHref?: string;
}) {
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
  const [communityStats, setCommunityStats] = useState<CommunityChoiceStat[] | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentId = questionIds[index];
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

  useEffect(() => {
    if (finished) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [finished]);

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
  }

  function handleAdvance() {
    if (isLast) {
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
    // behind the dialog, and a/b/c/d answered it.
    if (bugOpen || vocabOpen || navOpen) return;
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
            className="flex min-h-11 items-center gap-1.5 rounded-[2px] border border-divider px-3 text-sm text-text-2 hover:text-text"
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
              className="flex min-h-11 items-center gap-1 text-sm text-text-2"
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

      {/* body - the shared renderer, the same one the mock exam draws through */}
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

        {checked && (
          <div className="animate-rise mt-4 rounded-[2px] border border-divider bg-surface p-4">
            <p className="mb-2 text-sm font-medium text-text-2">Explanation</p>
            <div className="prose-question" dangerouslySetInnerHTML={{ __html: question.rationaleHtml }} />
          </div>
        )}

        <p className="mt-6 text-[11px] text-text-3">Question ID {question.id.slice(0, 8)}</p>
      </QuestionBody>

      {/* bottom bar */}
      <div className="relative flex min-h-14 shrink-0 items-center justify-between gap-2 border-t border-divider bg-canvas px-4">
        <button
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 disabled:opacity-40"
        >
          Previous
        </button>

        <div className="flex items-center gap-2">
          {/* Position in the set, and the way into the full question list. */}
          <button
            onClick={() => setNavOpen(true)}
            className="flex min-h-11 items-center gap-2 rounded-[2px] border border-divider px-4 text-sm text-text hover:border-blue"
          >
            <ListIcon className="h-4 w-4 text-text-3" />
            <span className="font-medium">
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
              className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-3 hover:text-text"
            >
              <VocabIcon />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!checked && (
            <button
              onClick={handleAdvance}
              className="min-h-11 rounded-[2px] px-3 text-sm text-text-3 hover:text-text"
            >
              {isLast ? "Finish" : "Skip"}
            </button>
          )}
          <button
            onClick={checked ? handleAdvance : handleCheck}
            className="min-h-11 rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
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


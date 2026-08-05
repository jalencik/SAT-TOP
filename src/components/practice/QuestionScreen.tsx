"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  getQuestionWithAttempt,
  submitAnswer,
  setMarkedForReview,
  setSaved,
  type QuestionData,
  type AttemptState,
} from "@/lib/practice-session";
import { MountainIcon, TimerIcon, SavedIcon, VocabIcon } from "@/components/app/icons";
import { BugReportModal } from "@/components/app/BugReportModal";
import { AddVocabWordModal } from "@/components/practice/AddVocabWordModal";

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function QuestionScreen({
  questionIds,
  initialIndex = 0,
}: {
  questionIds: string[];
  initialIndex?: number;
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
  const containerRef = useRef<HTMLDivElement>(null);

  const currentId = questionIds[index];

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
    });
    return () => {
      cancelled = true;
    };
  }, [currentId]);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  async function handlePick(choiceLabel: string) {
    if (!question || checked) return;
    setPendingChoice(choiceLabel);
    const { isCorrect } = await submitAnswer(question.id, "mcq", choiceLabel, question.correctAnswer);
    setAttempt((prev) => (prev ? { ...prev, selectedChoice: choiceLabel, isCorrect } : prev));
  }

  async function handleCheck() {
    if (!question) return;
    if (question.questionType === "spr") {
      if (!sprValue.trim()) return;
      const { isCorrect } = await submitAnswer(question.id, "spr", sprValue, question.correctAnswer);
      setAttempt((prev) => (prev ? { ...prev, selectedChoice: sprValue, isCorrect } : prev));
    } else if (!pendingChoice) {
      return;
    }
    setChecked(true);
  }

  function goTo(newIndex: number) {
    if (newIndex < 0 || newIndex >= questionIds.length) return;
    setIndex(newIndex);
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

  function toggleFocusMode() {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    setMoreOpen(false);
  }

  if (!question || !attempt) {
    return <div className="flex flex-1 items-center justify-center text-text-2">Loading…</div>;
  }

  const isRw = question.section === "rw" && question.stimulusHtml;

  return (
    <div ref={containerRef} className="flex flex-1 flex-col bg-canvas">
      {/* top bar */}
      <div className="flex min-h-14 items-center justify-between border-b border-divider px-4">
        <div className="flex items-center gap-3">
          <MountainIcon className="text-yellow" />
          <span className="text-sm text-text-2">
            Question {index + 1} of {questionIds.length}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {timerVisible ? (
            <button onClick={() => setTimerVisible(false)} className="flex items-center gap-1 text-sm text-text-2">
              <TimerIcon className="h-4 w-4" /> {formatTime(seconds)}
            </button>
          ) : (
            <button onClick={() => setTimerVisible(true)} className="text-sm text-text-2">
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
              className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-2"
            >
              ⋯
            </button>
            {moreOpen && (
              <div className="absolute right-0 z-20 mt-1 w-48 rounded-[2px] border border-divider bg-surface py-1 shadow-lg">
                <MenuItem label="Focus mode" onClick={toggleFocusMode} />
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

      {/* body */}
      <div className={`flex flex-1 flex-col overflow-y-auto ${isRw ? "md:flex-row md:divide-x md:divide-divider" : ""}`}>
        {isRw && (
          <div className="flex-1 px-6 py-6 md:w-1/2">
            <div className="prose-question" dangerouslySetInnerHTML={{ __html: question.stimulusHtml! }} />
          </div>
        )}
        <div className={`flex-1 px-6 py-6 ${isRw ? "md:w-1/2" : "mx-auto w-full max-w-2xl"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="prose-question flex-1" dangerouslySetInnerHTML={{ __html: question.stemHtml }} />
            <button onClick={toggleSave} className="min-h-11 min-w-11 shrink-0 text-text-3 hover:text-yellow" aria-label="Save question">
              <SavedIcon className={attempt.saved ? "text-yellow" : ""} />
            </button>
          </div>

          {question.questionType === "mcq" && question.choices && (
            <ul className="mt-5 flex flex-col gap-2">
              {question.choices.map((choice) => {
                const isSelected = pendingChoice === choice.label;
                const isElim = eliminated.has(choice.label);
                const isCorrectChoice = checked && choice.label === question.correctAnswer;
                const isWrongPick = checked && isSelected && choice.label !== question.correctAnswer;
                return (
                  <li key={choice.label} className="flex items-center gap-2">
                    <button
                      disabled={checked || isElim}
                      onClick={() => handlePick(choice.label)}
                      className={`flex min-h-11 flex-1 items-start gap-3 rounded-[2px] border px-3 py-2 text-left text-sm ${
                        isCorrectChoice
                          ? "border-green bg-green/10 text-text"
                          : isWrongPick
                            ? "border-red bg-red/10 text-text"
                            : isSelected
                              ? "border-blue text-text"
                              : "border-divider text-text-2"
                      } ${isElim ? "opacity-40" : ""}`}
                    >
                      <span className="font-medium">{choice.label}</span>
                      <span className="prose-question" dangerouslySetInnerHTML={{ __html: choice.html }} />
                    </button>
                    {!checked && (
                      <button
                        onClick={() => toggleEliminate(choice.label)}
                        aria-label={`Eliminate choice ${choice.label}`}
                        className={`flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border text-xs ${
                          isElim ? "border-blue bg-blue text-text" : "border-divider text-text-3"
                        }`}
                      >
                        {isElim ? "Undo" : `${choice.label}̶`}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {question.questionType === "spr" && (
            <div className="mt-5">
              <input
                type="text"
                value={sprValue}
                disabled={checked}
                onChange={(e) => setSprValue(e.target.value)}
                placeholder="Enter your answer"
                className="min-h-11 w-full max-w-xs rounded-[2px] border border-input-border bg-surface px-3 text-text placeholder:text-text-3"
              />
              {checked && (
                <p className={`mt-2 text-sm ${attempt.isCorrect ? "text-green" : "text-red"}`}>
                  Correct answer: {question.correctAnswer}
                </p>
              )}
            </div>
          )}

          {checked && (
            <div className="mt-6 rounded-[2px] border border-divider bg-surface p-4">
              <p className="mb-2 text-sm font-medium text-text-2">Explanation</p>
              <div className="prose-question" dangerouslySetInnerHTML={{ __html: question.rationaleHtml }} />
            </div>
          )}

          <MetadataPanel question={question} />
        </div>
      </div>

      {/* bottom bar */}
      <div className="flex min-h-14 items-center justify-between border-t border-divider px-4">
        <button
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 disabled:opacity-40"
        >
          Previous
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setVocabOpen(true)}
            aria-label="Add a word to your vocabulary"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-3"
          >
            <VocabIcon />
          </button>
          {!checked ? (
            <button
              onClick={handleCheck}
              className="min-h-11 rounded-[2px] bg-blue-button px-6 text-sm font-medium text-text"
            >
              Check
            </button>
          ) : (
            <Link
              href="#"
              onClick={(e) => {
                e.preventDefault();
                goTo(index + 1);
              }}
              className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-text"
            >
              Next
            </Link>
          )}
        </div>
        <button
          onClick={() => goTo(index + 1)}
          disabled={index === questionIds.length - 1}
          className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 disabled:opacity-40"
        >
          Next
        </button>
      </div>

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

function MetadataPanel({ question }: { question: QuestionData }) {
  return (
    <div className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-3">
      <span>Difficulty: {question.difficulty}</span>
      <span>Domain: {question.domain}</span>
      <span>Skill: {question.skill}</span>
      <span>ID: {question.id.slice(0, 8)}</span>
    </div>
  );
}

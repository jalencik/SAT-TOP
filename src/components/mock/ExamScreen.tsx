"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  getExamState,
  startCurrentModule,
  submitCurrentModule,
  type ExamState,
  type ExamAnswer,
} from "@/lib/mock-session";
import { useExamAutosave } from "@/lib/exam-autosave";
import { QuestionBody, CHOICE_KEYS } from "@/components/practice/QuestionBody";
import { TimerIcon } from "@/components/app/icons";
import { ExamResults } from "@/components/mock/ExamResults";

// The mock exam runtime.
//
// Covers the app shell with `fixed inset-0` on purpose: during a timed exam the
// sidebar and the mobile tab bar are escape hatches and distractions, and on a
// 375px phone the tab bar was eating 56px of the question.
//
// The screen owns no truth. Time, whether a module is open, and what happens
// when it closes are all decided in mock-session.ts on the server; this file
// renders what it is told and asks the server to act.

const SECTION_LABEL: Record<"rw" | "math", { full: string; short: string }> = {
  rw: { full: "Reading and Writing", short: "R&W" },
  math: { full: "Math", short: "Math" },
};

const LOW_TIME_MS = 5 * 60 * 1000;
const RESYNC_MS = 60 * 1000;

type AnswerState = { choice: string | null; marked: boolean };

function toAnswerMap(answers: ExamAnswer[]): Map<string, AnswerState> {
  return new Map(answers.map((a) => [a.questionId, { choice: a.choice, marked: a.marked }]));
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function ExamScreen({ initialState }: { initialState: ExamState }) {
  const [state, setState] = useState<ExamState>(initialState);
  const [answers, setAnswers] = useState<Map<string, AnswerState>>(() => toAnswerMap(initialState.answers));
  // Resuming a module used to land on question 1 even though every answer was
  // still there, so a student who closed the tab had to tap Next past all the
  // work they had already done - on a clock that never stopped for them. Start
  // on the first question they have not answered instead. A fresh module has no
  // answers, so this is question 1 for them anyway.
  const [index, setIndex] = useState(() => {
    const qs = initialState.module?.questions ?? [];
    if (qs.length === 0) return 0;
    const answered = new Set(
      initialState.answers.filter((a) => a.choice !== null).map((a) => a.questionId)
    );
    const firstUnanswered = qs.findIndex((q) => !answered.has(q.id));
    // Everything answered: they are almost certainly heading for review, and
    // question 1 is the honest place to put them rather than the last one.
    return firstUnanswered === -1 ? 0 : firstUnanswered;
  });
  const [eliminated, setEliminated] = useState<Map<string, Set<string>>>(new Map());
  const [view, setView] = useState<"question" | "review">("question");
  const [navOpen, setNavOpen] = useState(false);
  const [timerVisible, setTimerVisible] = useState(true);
  const [busy, setBusy] = useState(false);

  const { status, enqueue, flush } = useExamAutosave(state.sessionId);

  const activeModule = state.module;
  const questions = useMemo(() => activeModule?.questions ?? [], [activeModule]);
  const current = questions[index];
  const moduleSeq = activeModule?.seq ?? null;

  // ---------------------------------------------------------------- the clock

  // How much time was left at the instant of the last server read. Both numbers
  // are stamped by the server in the same read, so their difference is real
  // remaining time with no client clock anywhere in it. <Countdown> takes it
  // from here and counts down monotonically.
  const remainingAtLoadMs =
    state.phase === "live" && state.expiresAtMs !== null ? state.expiresAtMs - state.serverNowMs : null;

  // ------------------------------------------------------------ server calls

  const resync = useCallback(() => {
    getExamState(state.sessionId)
      .then(setState)
      .catch(() => {
        // Offline. The countdown keeps running from the last known anchor and
        // the next successful resync corrects any drift.
      });
  }, [state.sessionId]);

  // Correct drift, and notice a module the server closed while we were away.
  useEffect(() => {
    if (state.phase !== "live") return;
    const timer = setInterval(resync, RESYNC_MS);
    return () => clearInterval(timer);
  }, [state.phase, resync]);

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === "visible") resync();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", resync);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", resync);
    };
  }, [resync]);

  const finishModule = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Push every queued answer before closing, so an answer given in the last
      // seconds still counts. The server rejects anything that arrives late.
      await flush();
      setState(await submitCurrentModule(state.sessionId));
      setView("question");
      setNavOpen(false);
    } finally {
      setBusy(false);
    }
  }, [busy, flush, state.sessionId]);

  // A new module means a fresh set of questions, answers and eliminations.
  const seededSeqRef = useRef(moduleSeq);
  useEffect(() => {
    if (seededSeqRef.current === moduleSeq) return;
    seededSeqRef.current = moduleSeq;
    setAnswers(toAnswerMap(state.answers));
    setEliminated(new Map());
    setIndex(0);
    setView("question");
  }, [moduleSeq, state.answers]);

  // ------------------------------------------------------------- interaction

  const pick = useCallback(
    (choice: string) => {
      if (!current) return;
      setAnswers((prev) => {
        const next = new Map(prev);
        next.set(current.id, { choice, marked: prev.get(current.id)?.marked ?? false });
        return next;
      });
      // Straight to the server, the instant it is picked.
      enqueue({ kind: "answer", questionId: current.id, choice });
    },
    [current, enqueue]
  );

  const toggleMark = useCallback(() => {
    if (!current) return;
    const marked = !(answers.get(current.id)?.marked ?? false);
    setAnswers((prev) => {
      const next = new Map(prev);
      next.set(current.id, { choice: prev.get(current.id)?.choice ?? null, marked });
      return next;
    });
    enqueue({ kind: "mark", questionId: current.id, marked });
  }, [answers, current, enqueue]);

  const toggleEliminate = useCallback(
    (label: string) => {
      if (!current) return;
      setEliminated((prev) => {
        const next = new Map(prev);
        const set = new Set(next.get(current.id) ?? []);
        if (set.has(label)) set.delete(label);
        else set.add(label);
        next.set(current.id, set);
        return next;
      });
    },
    [current]
  );

  const goTo = useCallback(
    (target: number) => {
      if (target < 0 || target >= questions.length) return;
      setIndex(target);
      setNavOpen(false);
      setView("question");
    },
    [questions.length]
  );

  // Same muscle memory as practice and as Bluebook itself.
  useEffect(() => {
    if (state.phase !== "live" || view !== "question") return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      if (tag === "BUTTON" || tag === "A" || tag === "SELECT") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(index + 1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(index - 1);
        return;
      }
      const keyIndex = CHOICE_KEYS.indexOf(event.key.toLowerCase());
      if (keyIndex !== -1 && current?.questionType === "mcq" && current.choices) {
        const choice = current.choices[keyIndex];
        if (choice) {
          event.preventDefault();
          pick(choice.label);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.phase, view, index, current, goTo, pick]);

  // ----------------------------------------------------------------- screens

  if (state.phase === "complete") {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-10">
          <p className="font-heading text-2xl text-text">Exam complete</p>
          <p className="mt-1 text-sm text-text-2">
            You finished {state.mockTitle}.
            {state.status === "expired" && " Time ran out on the final module."}
          </p>

          <div className="mt-6">
            <ExamResults finished={state.finished} />
          </div>

          <p className="mt-6 max-w-sm text-center text-xs text-text-3">
            A domain/skill breakdown and the official explanation for every question are coming in a
            later step.
          </p>

          <Link
            href="/app/mocks"
            className="mt-4 flex min-h-11 items-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
          >
            Back to mocks
          </Link>
        </div>
      </Shell>
    );
  }

  if (state.phase === "awaiting_start" && activeModule) {
    const label = SECTION_LABEL[activeModule.section].full;
    const minutes = Math.round(activeModule.timeLimitSec / 60);
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="text-xs tracking-wide text-text-3 uppercase">
            Module {activeModule.seq} of 4
          </p>
          <p className="font-heading text-2xl text-text">{label}</p>
          <p className="font-heading text-lg text-text-2">Module {activeModule.moduleNo}</p>
          <p className="mt-1 text-sm text-text-2">
            {activeModule.questions.length} questions · {minutes} minutes
          </p>
          <p className="mt-3 max-w-sm text-sm text-text-3">
            The clock starts when you press Start and does not pause. Take your break before you
            press it.
          </p>
          <button
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                setState(await startCurrentModule(state.sessionId));
              } finally {
                setBusy(false);
              }
            }}
            disabled={busy}
            className="mt-4 flex min-h-11 items-center rounded-[2px] bg-blue-button px-8 text-sm font-medium text-on-accent disabled:opacity-50"
          >
            {busy ? "Starting…" : "Start module"}
          </button>
          <Link href="/app/mocks" className="mt-1 flex min-h-11 items-center text-sm text-text-3">
            Leave for now
          </Link>
        </div>
      </Shell>
    );
  }

  if (!activeModule || !current) {
    return (
      <Shell>
        <div className="flex flex-1 items-center justify-center text-text-2" role="status">
          Loading…
        </div>
      </Shell>
    );
  }

  const answered = answers.get(current.id);
  const answeredCount = questions.filter((q) => answers.get(q.id)?.choice).length;
  const section = SECTION_LABEL[activeModule.section];

  return (
    <Shell>
      {/* top bar: which module, and how long is left */}
      <div className="flex min-h-14 items-center justify-between gap-2 border-b border-divider px-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-text">
            <span className="sm:hidden">{section.short}</span>
            <span className="hidden sm:inline">{section.full}</span>
            {" · Module "}
            {activeModule.moduleNo}
          </p>
          <p className="text-xs text-text-3">Module {activeModule.seq} of 4</p>
        </div>
        {timerVisible ? (
          // Remounted whenever the server hands back a new expiry, which is how
          // the countdown re-anchors after a refresh, a resync or a new module.
          <Countdown
            key={state.expiresAtMs ?? "none"}
            remainingAtLoadMs={remainingAtLoadMs}
            onHide={() => setTimerVisible(false)}
            onExpire={finishModule}
          />
        ) : (
          <button
            onClick={() => setTimerVisible(true)}
            className="min-h-11 shrink-0 text-sm text-text-3"
          >
            Show timer
          </button>
        )}
      </div>

      <SaveIndicator
        pendingCount={status.pendingCount}
        online={status.online}
        lastError={status.lastError}
      />

      {view === "review" ? (
        <ReviewScreen
          questions={questions}
          answers={answers}
          answeredCount={answeredCount}
          busy={busy}
          onGoTo={goTo}
          onBack={() => setView("question")}
          onSubmit={finishModule}
        />
      ) : (
        <>
          <div className="h-0.5 w-full bg-divider" role="presentation">
            <div
              className="h-full bg-blue transition-[width] duration-300 ease-out"
              style={{ width: `${Math.round(((index + 1) / questions.length) * 100)}%` }}
            />
          </div>

          <div className="flex min-h-11 items-center justify-between gap-2 border-b border-divider px-4">
            <span className="text-sm text-text-2">
              Question {index + 1} of {questions.length}
            </span>
            <button
              onClick={toggleMark}
              aria-pressed={answered?.marked ?? false}
              className={`min-h-11 rounded-[2px] border px-3 text-sm ${
                answered?.marked ? "border-yellow text-yellow" : "border-divider text-text-2"
              }`}
            >
              {answered?.marked ? "Marked" : "Mark for review"}
            </button>
          </div>

          {/* The shared renderer. revealAnswer is null: in an exam the browser
              is never told which choice is correct. */}
          <QuestionBody
            question={current}
            selectedChoice={current.questionType === "mcq" ? (answered?.choice ?? null) : null}
            sprValue={current.questionType === "spr" ? (answered?.choice ?? "") : ""}
            eliminated={eliminated.get(current.id) ?? new Set()}
            revealAnswer={null}
            onPick={pick}
            onSprChange={pick}
            onToggleEliminate={toggleEliminate}
          />

          <div className="flex min-h-14 items-center justify-between gap-2 border-t border-divider bg-canvas px-4">
            <button
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
              className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 disabled:opacity-40"
            >
              Back
            </button>
            <button
              onClick={() => setNavOpen((v) => !v)}
              aria-expanded={navOpen}
              className="min-h-11 rounded-[2px] border border-divider px-3 text-sm text-text-2"
            >
              {answeredCount}/{questions.length} answered
            </button>
            {index === questions.length - 1 ? (
              <button
                onClick={() => setView("review")}
                className="min-h-11 rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
              >
                Review
              </button>
            ) : (
              <button
                onClick={() => goTo(index + 1)}
                className="min-h-11 rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
              >
                Next
              </button>
            )}
          </div>

          {navOpen && (
            <Navigator
              questions={questions}
              answers={answers}
              activeIndex={index}
              onGoTo={goTo}
              onClose={() => setNavOpen(false)}
              onReview={() => {
                setNavOpen(false);
                setView("review");
              }}
            />
          )}
        </>
      )}
    </Shell>
  );
}

// Covers the app shell so nothing but the exam is on screen.
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 flex flex-col bg-canvas">{children}</div>;
}

// The countdown, and the single reason a student cannot buy themselves time.
//
// It is handed how much was left at the last server read, and measures
// everything after that with performance.now() - a monotonic clock that counts
// time actually elapsing and cannot be moved. Winding the device clock forward,
// back, or having it simply be wrong changes nothing here.
//
// Starting elapsed at 0 also makes the server render and the first client
// render agree, so a value that by definition changes every second does not
// cause a hydration mismatch.
//
// Reaching zero does not end the module - it asks the server to, and the server
// re-reads expires_at and decides for itself.
function Countdown({
  remainingAtLoadMs,
  onHide,
  onExpire,
}: {
  remainingAtLoadMs: number | null;
  onHide: () => void;
  onExpire: () => void;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const firedRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (remainingAtLoadMs === null) return;
    const startedAt = performance.now();
    // Four ticks a second so the displayed second never visibly stutters. A
    // background tab throttles this, but each tick recomputes from true elapsed
    // time rather than incrementing, so it snaps straight to the right value
    // on return instead of resuming from where it froze.
    const timer = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      setElapsedMs(elapsed);
      if (!firedRef.current && remainingAtLoadMs - elapsed <= 0) {
        firedRef.current = true;
        onExpireRef.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [remainingAtLoadMs]);

  if (remainingAtLoadMs === null) return null;
  const remaining = Math.max(0, remainingAtLoadMs - elapsedMs);

  return (
    <button
      onClick={onHide}
      title="Hide the timer"
      role="timer"
      className={`flex min-h-11 shrink-0 items-center gap-1.5 font-heading text-lg tabular-nums ${
        remaining <= LOW_TIME_MS ? "text-red" : "text-text"
      }`}
    >
      <TimerIcon className="h-4 w-4" />
      {formatClock(remaining)}
    </button>
  );
}

// Silent while everything is saved, which is almost always. It only speaks up
// when there is something the student needs to know.
function SaveIndicator({
  pendingCount,
  online,
  lastError,
}: {
  pendingCount: number;
  online: boolean;
  lastError: "network" | "module_closed" | null;
}) {
  if (lastError === "module_closed") {
    return (
      <div className="border-b border-red/40 bg-red/10 px-4 py-2 text-xs text-red" role="status">
        Time ran out before your last answer reached us, so it was not counted.
      </div>
    );
  }
  if (pendingCount === 0) return null;
  return (
    <div className="border-b border-divider bg-surface px-4 py-2 text-xs text-text-2" role="status">
      {online
        ? `Saving ${pendingCount} answer${pendingCount === 1 ? "" : "s"}…`
        : `Offline. ${pendingCount} answer${pendingCount === 1 ? "" : "s"} saved on this device and will be sent when you reconnect.`}
    </div>
  );
}

function statusClasses(answered: AnswerState | undefined, active: boolean): string {
  // text-on-blue, not text-text: near-white on this lighter blue is 3.9:1,
  // under the AA minimum. The dark canvas colour reaches 5.3:1.
  if (active) return "border-blue bg-blue text-on-blue";
  if (answered?.marked) return "border-yellow text-yellow";
  if (answered?.choice) return "border-blue/60 bg-blue/10 text-text";
  return "border-divider text-text-3";
}

function Navigator({
  questions,
  answers,
  activeIndex,
  onGoTo,
  onClose,
  onReview,
}: {
  questions: { id: string }[];
  answers: Map<string, AnswerState>;
  activeIndex: number;
  onGoTo: (index: number) => void;
  onClose: () => void;
  onReview: () => void;
}) {
  return (
    <div className="absolute inset-x-0 bottom-14 z-10 max-h-[60vh] overflow-y-auto border-t border-divider bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-text">Go to question</p>
        <button onClick={onClose} aria-label="Close" className="min-h-11 min-w-11 text-text-3">
          ✕
        </button>
      </div>
      <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
        {questions.map((q, i) => {
          // Answered and marked-for-review were carried by the tint alone, so
          // every one of these read as a bare number - a screen reader user
          // could not tell what was still unanswered, which is the one thing
          // this grid exists to show. The state goes into the name.
          const a = answers.get(q.id);
          const parts = [`Question ${i + 1}`, a?.choice ? "answered" : "not answered"];
          if (a?.marked) parts.push("marked for review");
          return (
            <button
              key={q.id}
              onClick={() => onGoTo(i)}
              aria-current={i === activeIndex}
              aria-label={parts.join(", ")}
              className={`flex h-11 w-11 items-center justify-center rounded-[2px] border text-sm tabular-nums ${statusClasses(
                a,
                i === activeIndex
              )}`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <button
        onClick={onReview}
        className="mt-4 min-h-11 w-full rounded-[2px] border border-divider text-sm text-text-2"
      >
        Review and submit
      </button>
    </div>
  );
}

function ReviewScreen({
  questions,
  answers,
  answeredCount,
  busy,
  onGoTo,
  onBack,
  onSubmit,
}: {
  questions: { id: string }[];
  answers: Map<string, AnswerState>;
  answeredCount: number;
  busy: boolean;
  onGoTo: (index: number) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const unanswered = questions.length - answeredCount;
  const markedCount = questions.filter((q) => answers.get(q.id)?.marked).length;

  return (
    <>
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <p className="font-heading text-xl text-text">Check your work</p>
        <p className="mt-1 text-sm text-text-2">
          {answeredCount} of {questions.length} answered
          {unanswered > 0 && ` · ${unanswered} left blank`}
          {markedCount > 0 && ` · ${markedCount} marked for review`}
        </p>

        <div className="mt-5 grid grid-cols-6 gap-2 sm:grid-cols-9">
          {questions.map((q, i) => (
            <button
              key={q.id}
              onClick={() => onGoTo(i)}
              className={`flex h-11 w-11 items-center justify-center rounded-[2px] border text-sm tabular-nums ${statusClasses(
                answers.get(q.id),
                false
              )}`}
            >
              {i + 1}
            </button>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-3">
          <span>Filled = answered</span>
          <span className="text-yellow">Yellow = marked for review</span>
          <span>Outline = not answered</span>
        </div>

        <p className="mt-6 text-sm text-text-3">
          Submitting ends this module. You cannot come back to it.
        </p>
      </div>

      <div className="flex min-h-14 items-center justify-between gap-2 border-t border-divider bg-canvas px-4">
        <button
          onClick={onBack}
          className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2"
        >
          Back to questions
        </button>
        <button
          onClick={onSubmit}
          disabled={busy}
          className="min-h-11 rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent disabled:opacity-50"
        >
          {busy ? "Submitting…" : "Submit module"}
        </button>
      </div>
    </>
  );
}

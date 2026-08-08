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
import { MountainIcon, TimerIcon } from "@/components/app/icons";
import { CalculatorIcon, ReferenceIcon, CloseIcon } from "@/components/practice/exam-icons";
import { DesmosCalculator } from "@/components/practice/DesmosCalculator";
import { ReferenceSheet } from "@/components/practice/ReferenceSheet";
import { useFocusMode } from "@/components/practice/useFocusMode";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BatteryIndicator } from "@/components/practice/BatteryIndicator";
import { QuestionHeaderBar } from "@/components/practice/QuestionHeaderBar";
import { ExamActionBar } from "@/components/practice/ExamActionBar";
import { AnnotatableHtml, type HighlightRequest } from "@/components/practice/AnnotatableHtml";
import { NotesPanel } from "@/components/practice/NotesPanel";
import { BugReportModal } from "@/components/app/BugReportModal";
import { ExamResults } from "@/components/mock/ExamResults";
import {
  getMockAnnotations,
  saveMockHighlight,
  setMockAnnotationStyle,
  setMockAnnotationNote,
  removeMockAnnotation,
  type Annotation,
  type AnnotationTarget,
  type AnnotationColour,
  type AnnotationUnderline,
} from "@/lib/mock-annotations";

// The mock exam runtime.
//
// Covers the app shell with `fixed inset-0` on purpose: during a timed exam the
// sidebar and the mobile tab bar are escape hatches and distractions, and on a
// 375px phone the tab bar was eating 56px of the question.
//
// The screen owns no truth. Time, whether a module is open, and what happens
// when it closes are all decided in mock-session.ts on the server; this file
// renders what it is told and asks the server to act.
//
// Wave 2 Agent 1 brought the Bluebook chrome practice already had into this
// screen: the Desmos calculator, the reference sheet, focus mode, highlighting
// and notes (own storage - see lib/mock-annotations.ts), and the shared
// QuestionHeaderBar/ExamActionBar. What did NOT come along, on purpose: Check,
// the explanation panel, community stats, and anything that pauses the clock.
// QuestionBody is always called with revealAnswer={null} and no onCheck, the
// same guarantee that held before this pass - the browser is never told which
// choice is correct until the module is scored on the server.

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

// One shared frozen empty array, same reasoning as QuestionScreen's own copy:
// a fresh [] every render would be a new identity every render, and
// AnnotatableHtml repaints its DOM whenever that changes.
const NO_ANNOTATIONS: Annotation[] = [];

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
  // The ABC toggle in the question header. On by default, exactly as Bluebook
  // opens, and not reset per question or per module - a student who turned the
  // cross-out circles off wants them off for the rest of the sitting.
  const [eliminateVisible, setEliminateVisible] = useState(true);
  const [view, setView] = useState<"question" | "review">("question");
  const [navOpen, setNavOpen] = useState(false);
  const [timerVisible, setTimerVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  // Keyed by question id, same reasoning as QuestionScreen's copy: clearing it
  // synchronously on every question change would be the cascading render
  // react-hooks/set-state-in-effect rejects, and tagging rows with the question
  // they were loaded for makes it structurally impossible to paint one
  // question's highlights onto another's passage in the gap between switching
  // questions and the new read arriving.
  const [loadedAnnotations, setLoadedAnnotations] = useState<{
    questionId: string;
    rows: Annotation[];
  }>({ questionId: "", rows: [] });
  const [noteFocus, setNoteFocus] = useState<{ id: string; nonce: number } | null>(null);
  const noteFocusNonceRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  // Fullscreen is requested on the exam surface itself. The panels (calculator,
  // reference sheet) are rendered inside this same container, never through a
  // portal, so they stay on screen once the browser grants fullscreen.
  const focus = useFocusMode(containerRef);

  const { status, enqueue, flush } = useExamAutosave(state.sessionId);

  const activeModule = state.module;
  const questions = useMemo(() => activeModule?.questions ?? [], [activeModule]);
  const current = questions[index];
  const moduleSeq = activeModule?.seq ?? null;
  // getExamState hands back a fresh object graph on every resync (every 60s,
  // every tab-focus, every online event), so `current` gets a new identity
  // far more often than the question actually changes. Annotation loading
  // below keys off this instead of `current`, or the exam would re-fetch the
  // same question's highlights over the network on every idle resync - a real
  // cost on the slow mobile connections this app targets.
  const currentQuestionId = current?.id ?? null;

  const annotations = useMemo(
    () => (loadedAnnotations.questionId === currentQuestionId ? loadedAnnotations.rows : NO_ANNOTATIONS),
    [loadedAnnotations, currentQuestionId]
  );
  const stimulusAnnotations = useMemo(
    () => annotations.filter((a) => a.target === "stimulus"),
    [annotations]
  );
  const stemAnnotations = useMemo(() => annotations.filter((a) => a.target === "stem"), [annotations]);

  function focusNote(id: string) {
    noteFocusNonceRef.current += 1;
    setNoteFocus({ id, nonce: noteFocusNonceRef.current });
  }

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
    setSubmitError(false);
    try {
      // Push every queued answer before closing, so an answer given in the last
      // seconds still counts. The server rejects anything that arrives late.
      await flush();
      setState(await submitCurrentModule(state.sessionId));
      setView("question");
      setNavOpen(false);
    } catch {
      // A dropped connection on submit used to leave the button looking
      // pressable with nothing telling the student it had not gone through -
      // on the slow mobile connections this app targets that is a real way to
      // submit, see nothing happen, and give up. The clock is still running
      // and every answer is already saved (flush() above), so the honest fix
      // is to say so and let them press Submit again, not to fail silently.
      setSubmitError(true);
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
    // A leftover panel from the module just closed - almost always the Math
    // calculator carried into a fresh Reading & Writing module - has nothing
    // left to act on.
    setCalculatorOpen(false);
    setReferenceOpen(false);
  }, [moduleSeq, state.answers]);

  // Phase 10 / Wave 1 style annotation load, ported for Wave 2: loaded
  // separately from the question so a slow annotation read never delays the
  // question itself appearing. Keyed on currentQuestionId (a string), not
  // current (an object) - see that variable's comment for why the distinction
  // matters here specifically.
  useEffect(() => {
    if (!currentQuestionId) return;
    let cancelled = false;
    getMockAnnotations(state.sessionId, currentQuestionId)
      .then((rows) => {
        if (!cancelled) setLoadedAnnotations({ questionId: currentQuestionId, rows });
      })
      .catch(() => {
        // Highlights are an aid, not the question. Failing to load them leaves
        // the passage perfectly usable.
      });
    return () => {
      cancelled = true;
    };
  }, [currentQuestionId, state.sessionId]);

  async function handleSaveHighlight(
    target: AnnotationTarget,
    request: HighlightRequest,
    openNote: boolean
  ) {
    if (!current) return;
    const questionId = current.id;
    const created = await saveMockHighlight({
      sessionId: state.sessionId,
      questionId,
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
    setLoadedAnnotations((prev) => {
      if (prev.questionId !== questionId && prev.questionId !== "") return prev;
      const kept = prev.rows.filter((a) => !request.replaceIds.includes(a.id));
      return { questionId, rows: [...kept, created] };
    });
    if (openNote) focusNote(created.id);
  }

  async function handleRestyleAnnotation(
    annotationId: string,
    colour: AnnotationColour,
    underline: AnnotationUnderline
  ) {
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.map((a) => (a.id === annotationId ? { ...a, colour, underline } : a)),
    }));
    await setMockAnnotationStyle(annotationId, colour, underline);
  }

  async function handleSaveNote(annotationId: string, note: string) {
    const trimmed = note.trim();
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.map((a) => (a.id === annotationId ? { ...a, note: trimmed || null } : a)),
    }));
    await setMockAnnotationNote(annotationId, trimmed);
  }

  async function handleRemoveAnnotation(annotationId: string) {
    setLoadedAnnotations((prev) => ({
      ...prev,
      rows: prev.rows.filter((a) => a.id !== annotationId),
    }));
    await removeMockAnnotation(annotationId);
  }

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
    // While the bug report dialog or the question navigator is open, their
    // keystrokes belong to them - without this, Escape or a letter key typed
    // into the bug report textarea could also move the exam behind it.
    if (bugOpen || navOpen) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      // A keystroke typed into the calculator or the reference sheet belongs to
      // that panel - Desmos types into a hidden <textarea>, and without this
      // guard pressing Enter to evaluate an expression moved to the next
      // question instead.
      if (target?.closest("[data-exam-panel]")) return;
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
  }, [state.phase, view, index, current, goTo, pick, bugOpen, navOpen]);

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
  const mathTools = activeModule.section === "math";
  const isLast = index === questions.length - 1;

  return (
    // Bounded to the app shell (fixed inset-0, see the header comment) whether
    // or not focus mode is active - unlike practice, the mock exam already
    // hides the sidebar and the tab bar unconditionally. What focus mode adds
    // here on top is the real Fullscreen API, interruption detection, and
    // suppressing right-click/copy - see useFocusMode's own header comment.
    <div ref={containerRef} className="exam-surface fixed inset-0 z-50 flex flex-col bg-canvas">
      {/* top bar: which module, how long is left, and the Math tools */}
      <div className="flex min-h-14 shrink-0 items-center gap-1 border-b border-divider px-2 sm:gap-2 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <MountainIcon className="h-5 w-5 shrink-0 text-yellow" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm text-text">
              <span className="sm:hidden">{section.short}</span>
              <span className="hidden sm:inline">{section.full}</span>
              {" · Module "}
              {activeModule.moduleNo}
            </p>
            <p className="text-xs text-text-3">Module {activeModule.seq} of 4</p>
          </div>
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
            className="min-h-11 shrink-0 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
          >
            Show timer
          </button>
        )}

        <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
          {mathTools && (
            <>
              <ToolButton
                active={calculatorOpen}
                onClick={() => setCalculatorOpen((v) => !v)}
                label="Calculator"
                icon={<CalculatorIcon className="h-5 w-5" />}
              />
              <ToolButton
                active={referenceOpen}
                onClick={() => setReferenceOpen((v) => !v)}
                label="Reference"
                icon={<ReferenceIcon className="h-5 w-5" />}
              />
            </>
          )}

          <div className="flex shrink-0 flex-col items-center gap-0.5">
            {focus.active && <BatteryIndicator />}
            <MoreMenu
              focusActive={focus.active}
              onToggleFocusMode={() => (focus.active ? focus.exit() : focus.enter())}
              onBugReport={() => setBugOpen(true)}
            />
          </div>
        </div>
      </div>

      {focus.bannerVisible && (
        <div
          role="status"
          className="flex min-h-11 shrink-0 items-center gap-2 border-b border-divider bg-surface px-3 text-sm text-text-2 sm:px-4"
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
          submitError={submitError}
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

          {/* The shared renderer. revealAnswer is null and onCheck is never
              passed: in an exam the browser is never told which choice is
              correct. renderHtml/notesPanel add highlighting and notes on top
              of that without touching either guarantee. */}
          <QuestionBody
            question={current}
            selectedChoice={current.questionType === "mcq" ? (answered?.choice ?? null) : null}
            sprValue={current.questionType === "spr" ? (answered?.choice ?? "") : ""}
            eliminated={eliminated.get(current.id) ?? new Set()}
            revealAnswer={null}
            onPick={pick}
            onSprChange={pick}
            onToggleEliminate={toggleEliminate}
            eliminateVisible={eliminateVisible}
            headerBar={
              <QuestionHeaderBar
                questionNumber={index + 1}
                marked={answered?.marked ?? false}
                onToggleMark={toggleMark}
                eliminateVisible={eliminateVisible}
                onToggleEliminateVisible={() => setEliminateVisible((v) => !v)}
                onReport={() => setBugOpen(true)}
              />
            }
            actionBar={
              <ExamActionBar
                onPrevious={() => goTo(index - 1)}
                previousDisabled={index === 0}
                onNext={() => (isLast ? setView("review") : goTo(index + 1))}
                nextLabel={isLast ? "Review" : "Next"}
                positionLabel={
                  <>
                    {index + 1} <span className="text-text-3">of</span> {questions.length}
                  </>
                }
                onOpenNavigator={() => setNavOpen(true)}
                // explanationOpen is typed as required on ExamActionBar even
                // though it only does anything inside the onToggleExplanation
                // block below it - and onToggleExplanation is never passed
                // here, so this value is never read. false, not undefined,
                // because the prop itself is required.
                explanationOpen={false}
              />
            }
            splitResizable
            renderHtml={({ html, block, className }) => (
              <AnnotatableHtml
                // New question, new offset space - remount rather than repaint.
                key={`${current.id}-${block}`}
                html={html}
                className={className}
                annotations={block === "stimulus" ? stimulusAnnotations : stemAnnotations}
                onSave={(request, openNote) => void handleSaveHighlight(block, request, openNote)}
                onRestyle={(id, colour, underline) => void handleRestyleAnnotation(id, colour, underline)}
                onRemove={(id) => void handleRemoveAnnotation(id)}
                onOpenNote={(id) => focusNote(id)}
              />
            )}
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
              />
            }
          />
        </>
      )}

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

      {/* Rendered inside the surface, never through a portal to <body>: in
          focus mode the surface is the fullscreen element, and anything
          outside it would simply not be painted. */}
      {mathTools && calculatorOpen && (
        <DesmosCalculator onClose={() => setCalculatorOpen(false)} boundsRef={containerRef} />
      )}
      {mathTools && referenceOpen && (
        <ReferenceSheet onClose={() => setReferenceOpen(false)} boundsRef={containerRef} />
      )}

      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
    </div>
  );
}

// Covers the app shell so nothing but the exam is on screen. Used by the
// complete/awaiting-start/loading branches above, which have no question to
// focus on and no tools to show - the live-question branch renders its own
// container instead, so it can carry the focus-mode ref.
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 flex flex-col bg-canvas">{children}</div>;
}

function ToolButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] border ${
        active ? "border-blue text-blue" : "border-divider text-text-2 hover:text-text"
      }`}
    >
      {icon}
    </button>
  );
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
//
// There is deliberately no pause control here, unlike practice's ExamTimer -
// Hide/Show only. A real timed module's clock is never something the student
// can stop; Bluebook itself offers the same trade (hide the number, not the
// countdown).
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
  submitError,
  onGoTo,
  onBack,
  onSubmit,
}: {
  questions: { id: string }[];
  answers: Map<string, AnswerState>;
  answeredCount: number;
  busy: boolean;
  submitError: boolean;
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

      {submitError && (
        <div className="border-t border-red/40 bg-red/10 px-4 py-2 text-xs text-red" role="alert">
          Couldn&apos;t submit - check your connection and press Submit module again. Your answers are
          already saved.
        </div>
      )}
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

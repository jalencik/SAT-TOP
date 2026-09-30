"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getExamClock,
  getExamState,
  startCurrentModule,
  recordViolation,
  submitCurrentModule,
  terminateModuleForViolations,
  type ExamState,
  type ExamAnswer,
} from "@/lib/mock-session";
import { useExamAutosave } from "@/lib/exam-autosave";
import { QuestionBody, CHOICE_KEYS } from "@/components/practice/QuestionBody";
import { MountainIcon, TimerIcon } from "@/components/app/icons";
import { CalculatorIcon, ReferenceIcon } from "@/components/practice/exam-icons";
import { DesmosCalculator } from "@/components/practice/DesmosCalculator";
import { ReferenceSheet } from "@/components/practice/ReferenceSheet";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BatteryIndicator } from "@/components/practice/BatteryIndicator";
import { QuestionHeaderBar } from "@/components/practice/QuestionHeaderBar";
import { ExamActionBar } from "@/components/practice/ExamActionBar";
import { ExamProgressDashes } from "@/components/practice/ExamProgressDashes";
import { AnnotatableHtml, type HighlightRequest } from "@/components/practice/AnnotatableHtml";
import { NotesPanel } from "@/components/practice/NotesPanel";
import { BugReportModal } from "@/components/app/BugReportModal";
import { useDialog } from "@/components/app/useDialog";
import { lockAppChrome } from "@/components/app/AppShellClient";
import { INTERRUPTION_GRACE_MS, STRIKE_LIMIT, createStrikeTracker } from "@/lib/strike-policy";
import { ExamResults } from "@/components/mock/ExamResults";
import { gridInTextAllowed } from "@/lib/mock-errors";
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
// Covering them was only ever half of it, and the half a keyboard notices was
// missing. `fixed inset-0` paints over the sidebar, the mobile tab bar and the
// shell's skip link; it does not take them out of the tab order, so a student
// working through a timed, three-strike exam could Tab out of the paper into
// eleven navigation destinations they could not even see. lockAppChrome()
// below marks all three inert for as long as this screen is mounted - see
// AppShellClient.tsx, which owns the lock and explains the mechanism.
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
//
// Focus mode here no longer shares practice's useFocusMode.ts hook - the owner
// asked for mocks specifically to make it mandatory: forced on the instant a
// module starts, no menu toggle (MoreMenu gets hideFocusModeToggle), and a
// real 3-strike consequence instead of a dismissible banner. Practice's own
// optional focus mode in useFocusMode.ts is untouched; this file just no
// longer imports it. See the "mandatory focus mode" section below for the
// detection wiring (same blur/visibilitychange primitives useFocusMode uses,
// preserved on purpose) and what each strike does.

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

// How long the module's own startup is exempt from the strike detector.
// Deliberately generous: the cost of missing a real tab-away is that a
// student gets away with it once, and the cost of a false strike is a
// destroyed exam module. Those are not symmetric.
//
// The old STRIKE_COOLDOWN_MS that lived beside this is gone. It existed to
// collapse the several events one app switch fires into a single strike;
// strike-policy.ts's tracker does that by construction now (a depart() while
// already away is ignored), and INTERRUPTION_GRACE_MS there is what decides
// whether a departure counts at all.
const START_GRACE_MS = 1500;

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
  const [startError, setStartError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState(false);
  // Separate from `busy`, which also covers starting a module. Only submitting
  // takes over the whole screen - see the SubmittingScreen return below.
  const [submitting, setSubmitting] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  // Separate from `calculatorOpen` on purpose, and the whole point of the
  // distinction: closing the calculator used to UNMOUNT it, and
  // DesmosCalculator's cleanup calls Desmos's destroy(). So a student who
  // opened the calculator, graphed something, closed the panel to read the
  // question underneath it and reopened it got an empty calculator - their
  // work gone, on a clock that does not stop. FloatingPanel already refuses to
  // unmount its body when the panel is COLLAPSED, for exactly this reason
  // ("Hidden, not removed"); closing had simply never been given the same
  // treatment. Once built, the calculator stays in the tree until the module
  // ends, and closing only hides it.
  const [calculatorMounted, setCalculatorMounted] = useState(false);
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

  // Confine the keyboard to the exam for as long as this screen exists. Empty
  // dependency array on purpose: the lock is held across every phase this
  // component renders - awaiting_start, live, review, complete, terminated -
  // because all of them cover the viewport with `fixed inset-0` and none of
  // them wants the sidebar behind them reachable by Tab. Released on unmount,
  // which is the moment the student is routed off the exam and the app chrome
  // is theirs again.
  useEffect(() => lockAppChrome(), []);
  // Mandatory 3-strike focus mode (owner's explicit spec - not a toggle, not
  // negotiable). strikeCount is state purely so the warning overlay can show
  // "warning N of 2"; the decision itself lives in the tracker below, a plain
  // object, so it never has to wait on a React render to know its own count.
  //
  // THE RULE MOVED OUT OF THIS FILE. src/lib/strike-policy.ts now owns when a
  // departure counts, and it is tested there. The change it carries is the
  // owner's, 2026-09-06: only a SUSTAINED departure is a strike. A student
  // back inside INTERRUPTION_GRACE_MS was never gone - which is what stops an
  // incoming call, a lock screen or a pulled-down notification shade from
  // ending a phone student's module. The tracker also absorbs the multi-event
  // dedupe the old awayRef/lastStrikeAtRef pair did by hand: one app switch
  // fires blur AND visibilitychange AND often fullscreenchange, and repeated
  // depart() calls while already away are ignored without restarting the
  // grace clock.
  const strikeTrackerRef = useRef(createStrikeTracker());
  // When the detector became live. Everything within START_GRACE_MS of it is
  // the module's own startup transition, not a student leaving.
  const guardArmedAtRef = useRef(0);
  // The pending "they have been away long enough" timer. Armed on departure,
  // cleared on return. See commitDeparture for why its firing is not trusted
  // on its own.
  const strikeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A strike has been charged but its warning has not been shown yet, because
  // it was charged while the student was still away. Paid on return.
  const pendingWarningRef = useRef(false);
  // True while our own requestFullscreen() is in flight. document.fullscreenElement
  // is still null for the whole async transition, so it cannot be used to tell
  // "already fullscreen" from "asking right now" - which is why two overlapping
  // requests were being issued on every module start.
  const fsPendingRef = useRef(false);
  // Seeded from the server, not from zero. This one initialiser is what makes
  // a reload keep a student's strikes: getExamState reads violation_count off
  // the live module's row, so reopening the tab, opening a second one, or
  // coming back after a crash all show the count the server holds.
  const [strikeCount, setStrikeCount] = useState(initialState.strikeCount);
  const [strikeWarningVisible, setStrikeWarningVisible] = useState(false);
  // WHICH MODULE THIS TAB SAW STRUCK OUT - not a flag over the whole attempt.
  //
  // This was `terminated: boolean`, true from the third strike "forever after"
  // and seeded from any finished module ended by a violation. That was right
  // while a violation ended the whole attempt. Since 2026-09-30 it zeroes only
  // its own module and the exam carries on (the owner: "make it just zero the
  // module"), so a flag that never cleared would have pinned the student on
  // the ended-module screen for every module after the voided one - with a
  // Resume that led straight back to it. It is tied to the module now, and
  // `terminated` below is DERIVED: true only while the module on screen is the
  // one that was struck out.
  //
  // Still seeded from the server's strike count. A student who took their
  // third strike and kept the terminate call from landing reloads into a
  // module the server will close on its very next read (reconcile in
  // mock-session.ts refuses their writes either way); the screen must say so
  // rather than let them answer into a module that will not count.
  const [terminatedSeq, setTerminatedSeq] = useState<number | null>(() =>
    state.strikeCount >= STRIKE_LIMIT ? (state.module?.seq ?? null) : null
  );
  // The "module ended" notice, kept until the student taps Continue rather
  // than derived from state. The terminate call hands back the NEXT module
  // within a second or so, and the third strike is usually charged while the
  // student is still away (the grace timer) - a notice that vanished the moment
  // the server answered would be one they came back and never saw, and they
  // would find themselves on a new module with no idea why.
  const [voidNoticeSeq, setVoidNoticeSeq] = useState<number | null>(() =>
    state.strikeCount >= STRIKE_LIMIT ? (state.module?.seq ?? null) : null
  );
  const [voidContinuing, setVoidContinuing] = useState(false);
  const [voidContinueError, setVoidContinueError] = useState(false);
  const terminated =
    terminatedSeq !== null && terminatedSeq === (state.module?.seq ?? null) && state.phase !== "complete";
  // The owner's two new overflow-menu rows: "Continue later" and "Close the
  // mock". Which one was picked decides where the student lands, nothing
  // else - see leaveExam below. null means neither dialog is open.
  const [leavePrompt, setLeavePrompt] = useState<null | "later" | "close">(null);
  // Set for the whole of a deliberate exit so registerDeparture ignores it.
  // Leaving has to drop fullscreen first, and that fires fullscreenchange -
  // the exact event focus mode counts as an interruption. Without this flag
  // the app would hand the student a way out of the exam and then punish
  // them with a strike for taking it (a third one would end the module at
  // zero). A ref, not state, because the fullscreenchange listener has to see
  // the new value in the same tick it is set, before any re-render.
  const leavingRef = useRef(false);

  const router = useRouter();
  const { status, enqueue, flush, resetError } = useExamAutosave(state.sessionId);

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

  // Polls the CLOCK, not the whole exam.
  //
  // This used to call getExamState once a minute, which re-downloads the live
  // module in full - 22-27 questions with their passages and choices, plus the
  // saved answers - roughly 134 times over a 134-minute exam, on the mobile
  // data this product is built around, to learn an expiry and a strike count.
  //
  // getExamClock returns three scalars. The full state is fetched only when one
  // of the two things that changes it has actually moved: the session's status,
  // or the current module. That covers every case the old code covered - a
  // module advancing, a submission or a strike-out in another tab - because
  // none of those can happen without one of those two fields changing.
  const resync = useCallback(() => {
    getExamClock(state.sessionId)
      .then(async (clock) => {
        const moved =
          clock.status !== state.status ||
          clock.currentModuleSeq !== (state.module?.seq ?? null);
        // Cheap path: the exam is where we left it, so only the numbers move.
        if (!moved) {
          setState((prev) => ({
            ...prev,
            serverNowMs: clock.serverNowMs,
            expiresAtMs: clock.expiresAtMs,
          }));
          setStrikeCount((current) => Math.max(current, clock.strikeCount));
          if (clock.strikeCount >= STRIKE_LIMIT) setTerminatedSeq(clock.currentModuleSeq);
          return;
        }
        // Something really changed - pull the questions that go with it.
        const fresh = await getExamState(state.sessionId);
        setState(fresh);
        const shownSeq = state.module?.seq ?? null;
        const sameModule = (fresh.module?.seq ?? null) === shownSeq;
        // Strikes reconcile here too, which is how a second tab's strike
        // reaches this one. Math.max WITHIN a module: violation_count only
        // ever grows, and a resync that started BEFORE a charge landed would
        // otherwise return the older number and undo it on screen. ACROSS
        // modules it is plain assignment - the count belongs to a module row,
        // and a new module starts at 0; carrying Module 1's third strike onto
        // Module 2 would show a student two warnings they never earned.
        setStrikeCount((current) => (sameModule ? Math.max(current, fresh.strikeCount) : fresh.strikeCount));
        if (fresh.strikeCount >= STRIKE_LIMIT) setTerminatedSeq(fresh.module?.seq ?? null);
        // Another tab may have taken the third strike on the module THIS tab
        // was showing. The server has already closed it and moved on; this tab
        // owes the student the same explanation the other one gave.
        const lastClosed = fresh.finished.at(-1);
        if (!sameModule && lastClosed?.endedBy === "violation" && lastClosed.seq === shownSeq) {
          setVoidNoticeSeq(lastClosed.seq);
        }
      })
      .catch(() => {
        // Offline. The countdown keeps running from the last known anchor and
        // the next successful resync corrects any drift.
      });
  }, [state.sessionId, state.status, state.module?.seq]);

  // Correct drift, and notice a module the server closed while we were away.
  // Stops once terminated: a strike-ended module has nothing left worth
  // resyncing over.
  useEffect(() => {
    if (state.phase !== "live" || terminated) return;
    const timer = setInterval(resync, RESYNC_MS);
    return () => clearInterval(timer);
  }, [state.phase, terminated, resync]);

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === "visible" && !terminated) resync();
    }
    function onOnline() {
      if (!terminated) resync();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [resync, terminated]);

  // The seq of the module this tab is showing, hoisted so the two callbacks
  // below can list a plain value in their deps (the React Compiler lint
  // refuses an optional chain there).
  const liveModuleSeq = state.module?.seq;
  const finishModule = useCallback(async () => {
    // A third strike must never race a submit that was already in flight when
    // it landed into actually finalizing (scoring, saving) this module.
    if (busy || terminated) return;
    setBusy(true);
    setSubmitting(true);
    setSubmitError(false);
    try {
      // Push every queued answer before closing, so an answer given in the last
      // seconds still counts. The server rejects anything that arrives late.
      await flush();
      // The seq names the module THIS tab is showing. If the server has since
      // moved the attempt on (a second device submitted, or a timeout landed),
      // it refuses to close the newer module and just returns current state.
      setState(await submitCurrentModule(state.sessionId, liveModuleSeq));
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
      setSubmitting(false);
    }
  }, [busy, terminated, flush, state.sessionId, liveModuleSeq]);

  // Walking out of a live module, on purpose, from the overflow menu.
  //
  // No server action is involved and none needs to be written. Leaving is
  // already what the session model calls "still in_progress": mock-session.ts
  // has getExamState, startCurrentModule, saveExamAnswer, setExamMarked,
  // submitCurrentModule and terminateModuleForViolations, and every one of
  // them except the last two leaves the row exactly as it is. So the session
  // the student walks away from is picked straight back up by
  // startOrResumeSession, which returns the same session id - the mocks list
  // says "Resume" and the exam reopens on the first unanswered question. The
  // awaiting_start screen has offered the same escape as a plain link
  // ("Leave for now") since Wave 2; this is that, made reachable from inside
  // a running module, which is where the owner asked for it.
  //
  // What it must NOT do is pretend the clock stopped. It does not: expires_at
  // was stamped by the server when the module started, and reconcile() closes
  // the module on the next read once that time passes, whether or not anyone
  // is looking at the screen. Both menu rows therefore go through the
  // confirmation dialog below, which says so in as many words.
  //
  // Order matters here: flush queued answers first (same reason
  // finishModule does it - an answer given seconds ago must not be sitting in
  // the queue when the tab goes), then drop fullscreen, then navigate. Doing
  // it the other way round would leave the mocks list rendering fullscreen.
  const leaveExam = useCallback(
    async (destination: string) => {
      leavingRef.current = true;
      await flush();
      if (document.fullscreenElement) {
        await document.exitFullscreen?.().catch(() => {});
      }
      router.push(destination);
    },
    [flush, router]
  );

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
    // Unmounted, not merely hidden. The calculator now survives a close so the
    // student keeps their graph WITHIN a module; carrying that graph into the
    // next module would be wrong (different questions, and the module they
    // drew it for is over and cannot be returned to), and it would keep a
    // multi-megabyte Desmos instance alive for a Reading & Writing module that
    // has no calculator button at all.
    setCalculatorMounted(false);
    setReferenceOpen(false);
    // A NEW MODULE IS A NEW STRIKE BUDGET. The server keeps violation_count on
    // each module row, so a fresh module starts at 0 there - and the screen has
    // to agree. Before 2026-09-30 nothing needed to reset this, because a third
    // strike ended the attempt; now the exam carries on after one, and a
    // tracker left holding the old departure would never arm on the next
    // module's first real one.
    strikeTrackerRef.current = createStrikeTracker();
    if (strikeTimerRef.current !== null) {
      clearTimeout(strikeTimerRef.current);
      strikeTimerRef.current = null;
    }
    pendingWarningRef.current = false;
    setStrikeWarningVisible(false);
    setStrikeCount(state.strikeCount);
    // Answers that were still queued when a module was voided are refused as
    // "module closed", which the save indicator reports as "Time ran out before
    // your last answer reached us". True of a timed-out module; false of a
    // voided one, and it would sit on the NEXT module's screen. Cleared there.
    if (state.finished.at(-1)?.endedBy === "violation") resetError();
  }, [moduleSeq, state.answers, state.strikeCount, state.finished, resetError]);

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

  // ------------------------------------------------- mandatory focus mode
  //
  // READ useFocusMode.ts's header comment first: a web page cannot block
  // Alt+Tab, cannot stop another window opening, cannot see what else is
  // running. What changes here from that hook is not the ceiling of what is
  // detectable - it is what happens once something is: practice gets a
  // dismissible banner, a mock gets three strikes and, on the third, the
  // module ends.
  //
  // requestFullscreen is called on document.documentElement rather than on
  // containerRef the way practice's hook does it. Reason: the awaiting_start
  // screen and the live-question screen below are two different DOM subtrees
  // (Shell vs. this component's own container), so a ref scoped to one of
  // them would stop existing the moment the other renders - and losing the
  // fullscreen element mid-transition exits fullscreen right when the module
  // starts. document.documentElement never unmounts, so it survives every
  // phase change this screen makes.
  const requestMockFullscreen = useCallback(() => {
    const el = document.documentElement;
    if (!el.requestFullscreen || document.fullscreenElement || fsPendingRef.current) return;
    fsPendingRef.current = true;
    // Entering fullscreen makes the browser emit its own fullscreenchange, and
    // briefly reports the document as hidden mid-transition - a tester captured
    // exactly that: visibilityState "hidden" while never actually in fullscreen
    // and never actually unfocused. Those are OUR events, not the student
    // leaving, so the detector is held off for a moment either side of the
    // transition. This is the entry-side twin of leavingRef, which already
    // exists to stop our own fullscreen EXIT being scored.
    guardArmedAtRef.current = Date.now();
    el.requestFullscreen()
      .then(() => {
        fsPendingRef.current = false;
        guardArmedAtRef.current = Date.now();
      })
      .catch(() => {
      fsPendingRef.current = false;
      // Rejected - no live user gesture, a browser policy, or a browser like
      // iOS Safari with no Fullscreen API at all. Focus mode still does its
      // job without it: this screen already covers the whole viewport with
      // `fixed inset-0` in every phase, and interruption detection below does
      // not depend on the fullscreen request having succeeded.
      //
      // A school-managed Chromebook that denies fullscreen by policy lands
      // here, emits no fullscreenchange, and therefore collects no strikes -
      // that part was always correct and is deliberately unchanged.
    });
  }, []);

  // Counts one interruption and, on the third, ends the module for real -
  // terminateModuleForViolations sets submitted_at server-side (0 raw score,
  // ended_by "violation"), through the exact same race-safe finalize-and-
  // route pipeline a timeout already uses. This used to only flip local
  // React state with no server write at all, which meant an F5 reload or
  // the normal "Resume" flow undid the termination completely while the
  // module's timer kept running - a real bypass, not a theoretical one.
  // setTerminatedSeq/setVoidNoticeSeq still fire immediately so the screen
  // swaps without waiting on the network; the server call runs alongside, and
  // its result (the next module) is taken when it lands, because the student
  // must never be left staring at a spinner at the moment a module ends. Individual answers
  // were already saved to the server the instant they were picked (CLAUDE.md
  // #5 - unrelated to this call, already done before any of this runs).
  // Applies whatever the tracker decided. Split out because three callers
  // need it - the return event, the grace timer, and the fullscreen handler -
  // and the consequences (React state, the server call) belong in exactly one
  // place while the RULE belongs in strike-policy.ts.
  // Charges a strike ON THE SERVER and acts on the number the server returns.
  //
  // The tracker decides WHETHER a departure counts - that is the five-second
  // grace, and it is pure and tested. It does NOT decide how many. That number
  // lives on mock_session_modules.violation_count, because a count kept in a
  // React ref died on reload: a student on their second strike pressed F5 and
  // was back to zero, forever, and the rule bound nobody who thought to try.
  //
  // recordViolation returns null when the charge did not apply - not this
  // student's session, not the live module, already submitted. That is a stale
  // browser rather than a failure, so nothing is shown and the next resync
  // corrects the screen.
  const applyStrikeOutcome = useCallback(
    (outcome: { strike: boolean; count: number; terminate: boolean }) => {
      if (!outcome.strike) return;
      if (liveModuleSeq === undefined) return;
      // SEND WHAT IS QUEUED BEFORE CHARGING. If this charge is the third,
      // reconcile() closes the module on the very next request and every queued
      // answer after that is refused - so answers given in the seconds before
      // leaving would be lost to a charge that happened to go first. Done for
      // every charge rather than "only when it could be the third": flush on an
      // empty queue returns at once, and reading the live strike count here
      // would rebuild this callback on every strike - which re-runs the focus
      // detector's setup and restarts its start-up grace, handing out a few
      // uncounted seconds after each strike. A flush that fails (offline) does
      // not block the charge; the strike still counts.
      void flush()
        .catch(() => {})
        .then(() => recordViolation(state.sessionId, liveModuleSeq))
        .then((result) => {
          if (!result) return;
          setStrikeCount(result.count);
          if (result.count < STRIKE_LIMIT) {
            // Owed, not shown. A strike can be charged while the student is
            // still in another app (the grace timer fires there), and a
            // warning painted on a screen nobody is looking at is a warning
            // nobody reads - the same reasoning useFocusMode's bannerVisible
            // has always used. acknowledgeReturn pays this on the way back.
            pendingWarningRef.current = true;
            return;
          }
          setTerminatedSeq(liveModuleSeq);
          setVoidNoticeSeq(liveModuleSeq);
          // Scoped to this tab's module for the same reason as Submit above: a
          // stale tab's third strike must not terminate a module it never
          // showed. The result is KEPT now - it is the next module, queued and
          // waiting for Start - because the exam carries on after a voided
          // module instead of ending.
          void terminateModuleForViolations(state.sessionId, liveModuleSeq)
            .then((next) => setState(next))
            .catch(() => {
              // Best effort - if this call fails (a network blip at the exact
              // terminating moment) the COUNT is already durable, so the server
              // closes the module on its next read. The notice's Continue
              // button makes that read.
            });
        })
        .catch(() => {
          // The strike could not be recorded - offline, or the server refused.
          // Deliberately silent and deliberately NOT counted locally: an
          // invented local count is exactly the thing this change removes. The
          // next successful charge, or the next resync, re-establishes truth.
        });
    },
    [state.sessionId, liveModuleSeq, flush]
  );

  // CONTINUE, FROM THE "MODULE ENDED" NOTICE. If the server has already handed
  // back the next module (the usual case) this only dismisses the notice. If
  // the terminate call never landed, the state on screen is still the voided
  // module - reading the exam state again lets reconcile() close it and return
  // what comes next.
  const continueAfterVoid = useCallback(async () => {
    setVoidContinueError(false);
    const stillOnVoided = state.phase === "live" && (state.module?.seq ?? null) === voidNoticeSeq;
    if (stillOnVoided) {
      setVoidContinuing(true);
      try {
        setState(await getExamState(state.sessionId));
      } catch {
        setVoidContinueError(true);
        setVoidContinuing(false);
        return;
      }
      setVoidContinuing(false);
    }
    setVoidNoticeSeq(null);
  }, [state.phase, state.module?.seq, state.sessionId, voidNoticeSeq]);

  // Charge the current departure if the student has now been away long enough.
  // Called from the grace timer AND from every return path, because a
  // backgrounded tab's timers are throttled and on Android frozen outright -
  // so the timer may simply not have run while they were away. The tracker is
  // idempotent per departure, so calling it from both is safe and neither can
  // double-charge.
  const commitDeparture = useCallback(() => {
    applyStrikeOutcome(strikeTrackerRef.current.commitIfOverdue(Date.now()));
  }, [applyStrikeOutcome]);

  const registerDeparture = useCallback(() => {
    // A deliberate exit through the menu is not an interruption - see
    // leavingRef's own comment for why this has to be checked here.
    if (leavingRef.current) return;

    const now = Date.now();
    // The module's own startup. The detector arms in the same render commit
    // that asks for fullscreen, so without this every event the transition
    // itself emits landed on an armed listener and a module could end within
    // two seconds of Start, before a single question was drawn.
    if (now - guardArmedAtRef.current < START_GRACE_MS) return;

    const tracker = strikeTrackerRef.current;
    const wasAway = tracker.isAway;
    tracker.depart(now);
    // Only the FIRST event of a departure arms the timer. Re-arming on the
    // blur that follows a visibilitychange would push the deadline out on
    // every event and a real departure could avoid being counted by firing
    // events. The tracker ignores the repeat calls too; this stops the timer
    // from being restarted by them.
    if (wasAway || strikeTimerRef.current !== null) return;
    strikeTimerRef.current = setTimeout(() => {
      strikeTimerRef.current = null;
      commitDeparture();
      // If that was the third strike the screen has already swapped. If not,
      // the student is still away and the warning waits for their return -
      // acknowledgeReturn shows it.
    }, INTERRUPTION_GRACE_MS);
  }, [commitDeparture]);

  // Reveals the warning overlay on the way back - a warning shown while the
  // student is away from the tab is a warning nobody reads, same reasoning as
  // useFocusMode's own bannerVisible. Does nothing once terminated: the
  // render below already swapped to the academic-integrity screen by the time
  // this could possibly fire again.
  const acknowledgeReturn = useCallback(() => {
    const tracker = strikeTrackerRef.current;
    if (!tracker.isAway) return;
    if (strikeTimerRef.current !== null) {
      clearTimeout(strikeTimerRef.current);
      strikeTimerRef.current = null;
    }
    // The tracker decides, from how long they were actually gone - not from
    // whether the timer happened to fire. A phone that froze our timer while
    // the student was on a call still charges the strike here, and a student
    // back inside the grace window is charged nothing even if the timer was
    // late. Either way this closes the departure.
    applyStrikeOutcome(tracker.return(Date.now()));
    // Pay whatever warning is owed - whether this return charged the strike or
    // the grace timer already did while they were away. A brief interruption
    // owes nothing and passes in silence, which is the whole point of the
    // owner's decision: a student who declined a call should not come back to
    // a red screen telling them they are one step from losing the module.
    if (pendingWarningRef.current) {
      pendingWarningRef.current = false;
      setStrikeWarningVisible(true);
    }
  }, [applyStrikeOutcome]);

  const dismissStrikeWarning = useCallback(() => {
    setStrikeWarningVisible(false);
    // This click is a live user gesture - the one guaranteed place left to
    // ask for fullscreen again after an Esc or an OS-level app switch may
    // have dropped it.
    requestMockFullscreen();
  }, [requestMockFullscreen]);

  // Detection: tab switch and window blur (blur/visibilitychange, identical
  // triggers to useFocusMode.ts) plus exiting fullscreen (fullscreenchange),
  // which the owner named explicitly and which the optional hook does not
  // treat as an interruption at all - it just quietly turns focus mode off.
  // Active only while a module is actually running; a strike outside a live
  // module would not mean anything.
  useEffect(() => {
    if (state.phase !== "live" || terminated) return;
    // Arming point. Everything within START_GRACE_MS of here is the module
    // starting up, not a student leaving.
    guardArmedAtRef.current = Date.now();

    function onBlur() {
      registerDeparture();
    }
    function onFocus() {
      acknowledgeReturn();
    }
    function onVisibility() {
      if (document.hidden) registerDeparture();
      else acknowledgeReturn();
    }
    function onFullscreenChange() {
      if (document.fullscreenElement) return;
      registerDeparture();
      // Esc-exiting fullscreen leaves the tab visible and the window focused,
      // so no blur/focus/visibilitychange pair is coming - the student never
      // left the page. Two consequences, and they pull in opposite directions
      // now that a departure has to be SUSTAINED to count:
      //
      //   * nothing will call acknowledgeReturn, so the grace timer armed by
      //     registerDeparture is the only thing that can ever charge this. It
      //     runs in a foreground tab, so it is reliable here.
      //   * the warning would then be owed with no return to pay it. This is
      //     the one case where the student IS looking at the screen the whole
      //     time, so the timer settles it directly.
      //
      // Which means Esc still costs a strike, but only if fullscreen stays
      // dropped for the grace window - a student who Escs and immediately
      // clicks back into fullscreen is not charged, exactly like the phone
      // interruptions this rule was rewritten for.
      window.setTimeout(() => {
        if (document.fullscreenElement) return;
        commitDeparture();
        if (pendingWarningRef.current) {
          pendingWarningRef.current = false;
          setStrikeWarningVisible(true);
        }
      }, INTERRUPTION_GRACE_MS + 50);
    }

    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      // A pending grace timer must not outlive the live module - it would
      // charge a strike against a module that has already ended.
      if (strikeTimerRef.current !== null) {
        clearTimeout(strikeTimerRef.current);
        strikeTimerRef.current = null;
      }
    };
  }, [state.phase, terminated, registerDeparture, acknowledgeReturn, commitDeparture]);

  // Covers the case a page load lands directly on a live module - refreshing
  // mid-module, or a link straight into an already-started session - where
  // there is no click on this screen to borrow a user gesture from. Browsers
  // will likely refuse this silently; see requestMockFullscreen's own comment
  // for why that is an acceptable, already-precedented degradation rather
  // than a failure. The guaranteed-to-work path is the Start module button
  // below, which fires from a real click.
  useEffect(() => {
    if (state.phase !== "live" || terminated) return;
    requestMockFullscreen();
  }, [state.phase, terminated, requestMockFullscreen]);

  // KEEP THE PHONE AWAKE FOR THE LENGTH OF A MODULE.
  //
  // The strike detector above cannot tell the difference between a student
  // leaving the exam and a student's own phone locking itself. Both arrive as
  // visibilitychange with document.hidden true, and the grace window in
  // strike-policy.ts is five seconds - which covers declining a call or
  // pushing the notification shade back, but does NOT cover noticing a dark
  // screen, finding the power button and unlocking with a PIN or a thumb.
  // That is comfortably five to fifteen seconds.
  //
  // A Reading and Writing module is 32 minutes of reading long passages. A
  // student can genuinely go two or three minutes without touching the glass,
  // which is exactly when a 30- or 60-second display timeout fires. Three of
  // those and the module was closed server-side at raw_score 0, ended_by
  // 'violation' - and a violation ends the whole attempt, not just the module.
  // The student was looking at their own screen the entire time.
  //
  // So this removes the cause rather than widening the forgiveness. The grace
  // window stays where the owner set it; there is simply no accidental
  // departure left to forgive on any browser that implements this.
  //
  // The lock is dropped by the browser whenever the page is hidden, so it has
  // to be re-taken on the way back or it protects only until the first real
  // interruption. Feature-detected because older iOS Safari has no Wake Lock
  // API at all: on those devices nothing changes and the grace window remains
  // the only defence, which is why this is an improvement to the odds rather
  // than a guarantee, and why the grace window is not being reduced to suit it.
  useEffect(() => {
    if (state.phase !== "live" || terminated) return;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let sentinel: WakeLockSentinel | null = null;
    let released = false;

    const take = async () => {
      // request() rejects if the document is not visible, which is routine
      // here rather than exceptional - it is precisely what happens when the
      // student is away. Swallowed: a failed wake lock must never interrupt
      // an exam, and the next return will try again.
      try {
        if (released || document.visibilityState !== "visible") return;
        sentinel = await navigator.wakeLock.request("screen");
      } catch {
        sentinel = null;
      }
    };

    const retake = () => {
      if (document.visibilityState === "visible") void take();
    };

    void take();
    document.addEventListener("visibilitychange", retake);

    return () => {
      released = true;
      document.removeEventListener("visibilitychange", retake);
      void sentinel?.release().catch(() => {});
    };
  }, [state.phase, terminated]);

  // Right-click and copy are suppressed for the whole live module, not just
  // inside one ref - mandatory focus mode has no "off" state to scope around.
  // The exam's own floating panels (calculator, reference sheet) stay exempt:
  // a student must still be able to copy a number out of Desmos, and taking
  // the right mouse button away from it breaks its own menus.
  useEffect(() => {
    if (state.phase !== "live" || terminated) return;
    function suppress(event: Event) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-exam-panel]")) return;
      event.preventDefault();
    }
    document.addEventListener("contextmenu", suppress);
    document.addEventListener("copy", suppress);
    return () => {
      document.removeEventListener("contextmenu", suppress);
      document.removeEventListener("copy", suppress);
    };
  }, [state.phase, terminated]);

  // Best-effort tidy-up: hand the browser back once there is no more module
  // to guard, either because the whole mock finished normally or because the
  // third strike ended it.
  useEffect(() => {
    if ((state.phase === "complete" || terminated) && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, [state.phase, terminated]);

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

  // The grid-in box's own filter: a keystroke the server would refuse never
  // becomes an answer, so it never appears on screen either - see
  // gridInTextAllowed. Kept as a stable callback for the same reason pick is:
  // typing a grid-in used to re-render this whole screen a dozen times.
  const pickGridIn = useCallback(
    (value: string) => {
      if (gridInTextAllowed(value)) pick(value);
    },
    [pick]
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
    // While the bug report dialog, the question navigator, or the strike
    // warning overlay is open (or the module has already been struck out),
    // their keystrokes belong to them - without this, Escape or a letter key
    // typed into the bug report textarea could also move the exam behind it,
    // and a keypress landing behind the strike overlay could still pick an
    // answer and save it after the module was supposed to be over.
    if (bugOpen || navOpen || strikeWarningVisible || terminated || leavePrompt) return;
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
  }, [
    state.phase,
    view,
    index,
    current,
    goTo,
    pick,
    bugOpen,
    navOpen,
    strikeWarningVisible,
    terminated,
    leavePrompt,
  ]);

  // Put keyboard focus on the exam surface when a new question arrives, so a
  // screen reader announces it.
  //
  // QuestionScreen has this move for a different reason - its goTo unmounts
  // the whole question while the next one loads, and focus fell to <body>.
  // Nothing unmounts here; goTo only changes an index, and focus stays on the
  // Next button. That is exactly the problem: a screen reader user who presses
  // Next hears... "Next, button". Nothing says the question changed, because
  // nothing that changed had focus. Moving focus to the surface, whose
  // accessible name is the visually-hidden "Question N of M" heading in the
  // live branch below, is what makes the change audible. (For the same reason
  // this reads the sighted student nothing: tabIndex -1 keeps the surface out
  // of the Tab order and it draws no ring - see the container's own comment.)
  //
  // Same shape as QuestionScreen's: skip the first render, so opening the
  // module does not yank the caret before the student has done anything; key
  // on the question id, not `current`, because getExamState hands back a new
  // object graph on every resync (see currentQuestionId's own comment) and a
  // resync must not re-announce the question the student is already reading.
  //
  // Never while anything sits over the exam. The navigator closes in the same
  // goTo that changes the index, so navOpen is already false by the time this
  // runs and the move lands correctly after a pick from it; the rest are
  // real holds - a student mid-expression in the calculator, or reading the
  // strike warning, must not have focus pulled out from under them.
  const focusedQuestionRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.phase !== "live" || view !== "question") return;
    const id = currentQuestionId;
    if (!id) return;
    if (focusedQuestionRef.current === null) {
      focusedQuestionRef.current = id;
      return;
    }
    if (focusedQuestionRef.current === id) return;
    focusedQuestionRef.current = id;
    if (
      navOpen ||
      calculatorOpen ||
      referenceOpen ||
      strikeWarningVisible ||
      leavePrompt ||
      bugOpen ||
      terminated
    ) {
      return;
    }
    containerRef.current?.focus();
  }, [
    state.phase,
    view,
    currentQuestionId,
    navOpen,
    calculatorOpen,
    referenceOpen,
    strikeWarningVisible,
    leavePrompt,
    bugOpen,
    terminated,
  ]);

  // ----------------------------------------------------------------- screens

  // A MODULE ENDED BY THE FOCUS RULE - AND THE EXAM CARRYING ON.
  //
  // This was "Mock ended - academic integrity" with a single Back to mocks
  // link, because a third strike used to end the whole attempt. It now zeroes
  // only the module it happened in (the owner, 2026-09-30: "make it just zero
  // the module"), so the screen says exactly that and offers the way forward.
  // It wins over every other phase until the student taps Continue - see
  // voidNoticeSeq for why it is not simply derived from state.
  if (voidNoticeSeq !== null) {
    const voided = state.finished.find((m) => m.seq === voidNoticeSeq) ?? null;
    const moduleName = voided
      ? `${SECTION_LABEL[voided.section].full} Module ${voided.moduleNo}`
      : "This module";
    const lastModule = voidNoticeSeq >= 4;
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="font-heading text-3xl text-red" aria-hidden="true">
            !!!
          </p>
          <h1 className="font-heading text-2xl text-text">Module ended - focus mode</h1>
          <p className="mt-1 max-w-sm text-sm text-text-2">
            We detected three separate interruptions - leaving the exam window, switching tabs, or
            exiting fullscreen - so {moduleName} was ended the moment the third one happened. It scores
            zero.
          </p>
          {/* "Every answer you gave was saved" would be a promise this screen
              cannot keep: an answer still queued offline at the third strike
              is refused once the module closes. What reached the server is
              kept and shown in the review, and that is what it says. */}
          <p className="mt-1 max-w-sm text-sm text-text-2">
            The answers that reached us are kept, and you can go through them in your review.
            {lastModule ? " That was the last module." : " The rest of your exam carries on as normal."}
          </p>
          {voidContinueError && (
            <p role="alert" className="mt-1 max-w-sm text-sm text-red">
              Could not reach the server. Check your connection and try again.
            </p>
          )}
          <button
            type="button"
            onClick={() => void continueAfterVoid()}
            disabled={voidContinuing}
            className="mt-4 flex min-h-11 items-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent disabled:opacity-70"
          >
            {voidContinuing ? "One moment…" : lastModule ? "See your results" : "Continue to the next module"}
          </button>
        </div>
      </Shell>
    );
  }

  // Submitting takes over the screen, the way the real exam does.
  //
  // Before this, pressing Submit changed one button's label to "Submitting..."
  // and left the student sitting on the review list. That work is a queued
  // answer flush plus a server round trip that scores and closes the module -
  // on a slow connection, several seconds of a screen that looks like nothing
  // happened, which is exactly when a student starts pressing things. Taking
  // the screen makes the wait legible AND puts every other control out of
  // reach while the module is being closed.
  //
  // Deliberately not driven by `busy`: that is also true while a module is
  // STARTING, and covering the instructions card would hide the very text a
  // student is meant to read before the clock begins.
  if (submitting) {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
          {/* animate-spin is Tailwind's own, so this needs no keyframe of its
              own in globals.css. Indeterminate on purpose - we do not know how
              long the server will take, and a fake progress bar that stalls at
              90% is worse than an honest spinner. */}
          <div
            aria-hidden="true"
            className="h-10 w-10 animate-spin rounded-full border-2 border-divider border-t-blue"
          />
          <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
            <h1 className="font-heading text-xl text-text">Submitting your answers</h1>
            <p className="max-w-xs text-sm text-text-2">
              This can take a moment on a slow connection. Do not close this window.
            </p>
          </div>
        </div>
      </Shell>
    );
  }

  if (state.phase === "complete") {
    // Four modules is a whole exam. Anything less, or any module voided by the
    // focus-mode rule, is an attempt that did not run to its natural end.
    // Fewer than four modules means the attempt stopped early - which only the
    // focus rule BEFORE 2026-09-30 could do. Under today's rule a voided module
    // closes at 0 and the exam runs on, so a four-module attempt with one is a
    // finished exam, said as such, with the zero explained underneath.
    const endedEarly = state.finished.length < 4;
    const voidedCount = state.finished.filter((m) => m.endedBy === "violation").length;
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-10">
          {/* "You finished" is a claim, and for 36 of 71 finished attempts on the
              live database it was false: the three-strike rule had ended them
              in Module 1, 2 or 3. An attempt that stopped early says so. */}
          {endedEarly ? (
            <>
              <h1 className="font-heading text-2xl text-text">Attempt ended early</h1>
              <p className="mt-1 text-center text-sm text-text-2">
                {state.mockTitle} stopped before the end. Your answers were saved.
              </p>
            </>
          ) : (
            <>
              <h1 className="font-heading text-2xl text-text">Exam complete</h1>
              <p className="mt-1 text-center text-sm text-text-2">
                You finished {state.mockTitle}.
                {state.status === "expired" && " Time ran out on the final module."}
              </p>
            </>
          )}
          {/* Reaching these results must not quietly drop the fact of the
              ejection - that would be the opposite mistake. Said once, plainly,
              above the per-module rows that each carry their own label. */}
          {voidedCount > 0 &&
            (endedEarly ? (
              <p className="mt-3 max-w-sm text-center text-sm text-red">
                This attempt ended early on academic integrity. The module it ended
                on scores zero; the modules you finished are scored as normal.
              </p>
            ) : (
              <p className="mt-3 max-w-sm text-center text-sm text-red">
                {voidedCount === 1 ? "One module was" : `${voidedCount} modules were`} ended by focus
                mode and {voidedCount === 1 ? "scores" : "score"} zero. Every other module is scored as
                normal.
              </p>
            ))}

          <div className="mt-6">
            <ExamResults finished={state.finished} estimate={state.scoreEstimate} />
          </div>

          {/* THE BUTTON THE OWNER ASKED FOR: "once mock ends, there should
              explicitly be a button ... to be able to view their mistakes".
              This spot used to say "Per-question review for mocks is not here
              yet". The review is its own route, in the normal app shell rather
              than this locked exam one, so the sidebar and back button behave
              as everywhere else - and it is the same page Performance links
              to, so a student can come back to it any time. */}
          <div className="mt-8 flex w-full max-w-md flex-col items-stretch gap-3">
            <Link
              href={`/app/mocks/${state.sessionId}/review`}
              className="flex min-h-12 items-center justify-center rounded-[2px] bg-blue-button px-6 text-base font-medium text-on-accent"
            >
              Review your answers
            </Link>
            <p className="text-center text-xs text-text-3">
              Every question, your answer, the correct answer and College Board&apos;s explanation. Saved in
              Performance, so you can come back to it.
            </p>
            <Link
              href="/app/mocks"
              className="mt-1 flex min-h-11 items-center justify-center rounded-[2px] border border-input-border px-6 text-sm font-medium text-text hover:border-text-3"
            >
              Back to mocks
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  // Deliberately BELOW the "complete" branch: a finished attempt shows its
  // results even if the mock has since been unpublished. This branch is only
  // ever reached between modules - mock-session.ts never sets withdrawn while
  // a module is running, so a live exam is never interrupted by it.
  //
  // Without this the screen would fall through to the "Loading..." state
  // forever, because getExamState now returns module: null for a withdrawn
  // mock and the awaiting_start branch below requires activeModule.
  if (state.withdrawn) {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="font-heading text-2xl text-text">This mock is being updated</p>
          <p className="mt-1 max-w-sm text-sm text-text-2">
            {state.mockTitle} was taken down for changes while you were between modules, so the
            next module can&apos;t start yet.
          </p>
          {/* The reassurance is the point. A student who has just sat a
              70-minute module needs to know instantly that it still counts -
              nothing here is lost, and the attempt resumes on republish. */}
          <p className="mt-1 max-w-sm text-sm text-text-3">
            Nothing is lost. Every module you have already finished is saved and scored, and this
            attempt carries on from here as soon as the mock is back.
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
          {/* THE EXPLANATION THAT SURVIVES A RELOAD. The "module ended" notice
              lives in this tab's memory; this line is derived from what the
              server holds, so a student who reloads - or comes back tomorrow -
              after a voided module still learns why the last one scores 0
              before they start the next. */}
          {state.finished.at(-1)?.endedBy === "violation" && (
            <p className="mb-2 max-w-sm rounded-[2px] border border-red/40 bg-red/10 px-3 py-2 text-sm text-text">
              Your last module was ended by focus mode and scores zero. This one starts fresh, with no
              interruptions counted.
            </p>
          )}
          <p className="text-xs tracking-wide text-text-3 uppercase">
            Module {activeModule.seq} of 4
          </p>
          <p className="font-heading text-2xl text-text">{label}</p>
          <p className="font-heading text-lg text-text-2">Module {activeModule.moduleNo}</p>
          <p className="mt-1 text-sm text-text-2">
            {activeModule.questionCount} questions · {minutes} minutes
          </p>
          <p className="mt-3 max-w-sm text-sm text-text-3">
            The clock starts when you press Start and does not pause. Take your break before you
            press it.
          </p>
          {/* Says the grace out loud on purpose. A student who does not know
              a quick interruption is forgiven will sit through a ringing
              phone rather than risk the module - and a rule nobody is told
              about cannot deter anything, which is the only thing this rule
              is for. */}
          <p className="max-w-sm text-sm text-text-3">
            Focus mode is mandatory for this module. Leaving the exam window - another tab,
            another app, or exiting fullscreen - counts as an interruption, and three of them end
            this module at a score of zero; the rest of the exam carries on. A quick interruption is
            fine: if you are back within a few seconds, nothing is counted.
          </p>
          <button
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                // BEFORE the await, not after. The Fullscreen API needs a live
                // user gesture, and Chrome's transient activation expires
                // about five seconds after the click - so on the connections
                // this audience actually has, awaiting the server first spent
                // the gesture and the request was rejected. The module then
                // ran with the strike detector fully armed and no fullscreen
                // at all, which is the worst of both: the slowest connections
                // got all of the enforcement and none of the protection.
                requestMockFullscreen();
                setStartError(null);
                setState(await startCurrentModule(state.sessionId));
              } catch {
                // There was no catch here, only try/finally - so a dropped
                // connection left the student on the instructions card with
                // the button snapping back to "Start module" and no message
                // at all, as though nothing had happened.
                //
                // Nothing is the one thing that may NOT have happened. The
                // clock is stamped server-side by startCurrentModule, so the
                // request can succeed on the server and still fail to reach
                // the browser - the student then sits reading the card while
                // their 32 minutes runs. The wording says so, and pressing
                // Start again is safe: startCurrentModule resumes an already
                // started module rather than restarting the clock.
                setStartError(
                  "Could not start the module. Check your connection and press Start again - if the clock has already started, this will pick it up where it is."
                );
              } finally {
                setBusy(false);
              }
            }}
            disabled={busy}
            className="mt-4 flex min-h-11 items-center rounded-[2px] bg-blue-button px-8 text-sm font-medium text-on-accent disabled:opacity-50"
          >
            {busy ? "Starting…" : "Start module"}
          </button>
          {startError && (
            <p role="alert" className="mt-3 max-w-sm rounded-[2px] border border-red/40 bg-red/10 px-4 py-3 text-sm text-red">
              {startError}
            </p>
          )}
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
    // Bounded to the app shell (fixed inset-0) in every phase - unlike
    // practice, the mock exam already hides the sidebar and the tab bar
    // unconditionally. Focus mode being mandatory here adds real fullscreen,
    // interruption detection, and suppressed right-click/copy on top of that -
    // see the "mandatory focus mode" section above.
    <div
      ref={containerRef}
      // tabIndex -1: focusable by script, never a Tab stop. It is where the
      // effect above lands focus on each new question. outline-none because
      // the surface IS the viewport (fixed inset-0, and the fullscreen element
      // in focus mode) - the app-wide :focus-visible ring would be a 2px line
      // around the edge of the screen, outlining nothing. It is not a control
      // a keyboard user could reach, so it gives up nothing; the same call
      // QuestionScreen's surface makes.
      tabIndex={-1}
      className="exam-surface fixed inset-0 z-50 flex flex-col bg-canvas outline-none"
    >
      {/* The mock had NO heading at all, the same gap QuestionScreen closed
          for practice: screen reader users navigate by heading first, and the
          one screen a student spends 2h14m on offered none. Visually hidden
          because the question is the visible heading; it doubles as the
          accessible name for the focus move above, so Next is heard as
          "Question 12 of 27" and not as silence. The review list has its own
          visible title, so the heading follows it there. */}
      <h1 className="sr-only">
        {view === "review" ? "Check your work" : <>Question {index + 1} of {questions.length}</>}
      </h1>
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

        {/* ALWAYS MOUNTED, even when the student has hidden the timer.
            This used to be a ternary that swapped Countdown out for a "Show
            timer" button - and Countdown owns the only client-side expiry
            watch, so hiding the timer unmounted the one thing that submits a
            module when the clock reaches zero. A student who found the
            countdown stressful and turned it off - exactly the student least
            likely to be watching the time - could sit past the end of their
            module with the screen still accepting answers.
            The server is the backstop and does close the module, but only on
            the next read: reconcile() runs inside the 60-second poll, so the
            screen could stay wrong for up to a minute. The clock should not
            depend on whether it is being looked at.
            Remounted whenever the server hands back a new expiry, which is how
            the countdown re-anchors after a refresh, a resync or a new module. */}
        <Countdown
          key={state.expiresAtMs ?? "none"}
          remainingAtLoadMs={remainingAtLoadMs}
          visible={timerVisible}
          onHide={() => setTimerVisible(false)}
          onShow={() => setTimerVisible(true)}
          onExpire={finishModule}
        />

        <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
          {mathTools && (
            <>
              <ToolButton
                active={calculatorOpen}
                onClick={() => {
                  setCalculatorOpen((v) => !v);
                  // Unconditional, and safe to be: the only way to reach this
                  // button with the calculator already mounted is to have
                  // opened it, so setting it again is a no-op React drops.
                  setCalculatorMounted(true);
                }}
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
            {/* Unconditional, not gated on a focus.active flag the way
                practice's is - this branch is only ever reached while the
                module is live (see the "complete"/"awaiting_start" returns
                above), and focus mode has no "off" state here to key off. */}
            <BatteryIndicator />
            <MoreMenu
              hideFocusModeToggle
              onBugReport={() => setBugOpen(true)}
              onContinueLater={() => setLeavePrompt("later")}
              onCloseMock={() => setLeavePrompt("close")}
            />
          </div>
        </div>
      </div>

      {/* OUT OF THE COLUMN'S FLOW, on purpose, and this is the fix for "when I
          actually choose the option, the whole website is gonna tremble go up
          and down".
          This was an ordinary flex item in the exam column. enqueue() sets
          pendingCount SYNCHRONOUSLY on the click (lib/exam-autosave.ts), so
          every single answer pick mounted a bar here and unmounted it again
          the moment the write landed - a mount/unmount pair on the exact
          gesture the student is making, with the whole question below it.
          Measured at 375px against the built stylesheet: the choice list moved
          from y=179.4 to y=212.4 and the scrolling body shrank from 591px to
          558px, then both snapped straight back. 33px down and 33px up, twice
          a question, under the student's finger.
          A zero-height slot with the bar drawn absolutely inside it puts the
          message exactly where it has always been and takes its effect on
          everything below it to nothing. h-0 is the whole point - do not give
          this wrapper a height. z-20 clears the dash strip it now floats over
          and stays under every z-50 dialog on this screen. */}
      <div className="relative z-20 h-0 shrink-0">
        <SaveIndicator
          pendingCount={status.pendingCount}
          online={status.online}
          lastError={status.lastError}
        />
      </div>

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
          {/* Round 2: Bluebook's own segmented dash strip, not a plain fill
              bar - see ExamProgressDashes' header comment. */}
          <ExamProgressDashes total={questions.length} />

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
            onSprChange={pickGridIn}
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
                // A TOGGLE, not an opener. ExamActionBar puts
                // aria-haspopup="dialog" and aria-expanded on this button, and
                // aria-expanded is a promise that the same press closes what
                // it opened. setNavOpen(true) meant pressing it a second time
                // did nothing at all while the button still announced itself
                // as expanded - so the one control that says "I close this"
                // was the one control that could not. (QuestionScreen's copy
                // of this bar has always toggled; the mock's did not.)
                onOpenNavigator={() => setNavOpen((open) => !open)}
                navigatorOpen={navOpen}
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

          {/* Round 2: the matching dash strip along the very bottom of the
              exam screen - the same component as the top one. */}
          <ExamProgressDashes total={questions.length} />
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
      {/* Hidden, not removed - the same trick FloatingPanel uses for collapse,
          applied to close.
          `contents` on the wrapper so it generates no box of its own:
          DesmosCalculator's panel is absolutely positioned against this
          container, and a wrapper with a box would become a stray zero-height
          flex item in the column above it.
          `invisible` (visibility:hidden), NOT `hidden` (display:none), and
          that difference was measured rather than guessed. Under display:none
          the panel's box collapses to 0x0, Desmos's own resize detector
          notices and tears its drawing canvas down to 0 within about a second,
          and reopening then shows an EMPTY calculator until Desmos rebuilds
          the canvas - the graph is still in there, but the student is looking
          at a blank one. Under visibility:hidden the box keeps its size, the
          canvas measured a steady 429px across five seconds closed, and it
          repaints the existing graph the instant it is shown. visibility:hidden
          is still not painted, not hit-tested (elementFromPoint over the closed
          panel returns the surface behind it) and not focusable (a button
          inside it refuses focus), so a closed calculator is as inert as a
          removed one. */}
      {mathTools && calculatorMounted && (
        <div className={calculatorOpen ? "contents" : "contents invisible"}>
          <DesmosCalculator onClose={() => setCalculatorOpen(false)} boundsRef={containerRef} />
        </div>
      )}
      {mathTools && referenceOpen && (
        <ReferenceSheet onClose={() => setReferenceOpen(false)} boundsRef={containerRef} />
      )}

      {/* No file picker while a module is live - see allowAttachment. Between
          modules and on the results screen nothing is being timed, so a
          screenshot can be attached as normal. */}
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} allowAttachment={state.phase !== "live"} />

      {/* Sits below the strike overlay's z-[70] on purpose: if a third
          interruption lands while this dialog is open, the module is over and
          that message has to be the one on screen. */}
      {leavePrompt && (
        <LeaveExamDialog
          kind={leavePrompt}
          onCancel={() => setLeavePrompt(null)}
          onConfirm={() => {
            setLeavePrompt(null);
            void leaveExam(leavePrompt === "later" ? "/app/mocks" : "/app");
          }}
        />
      )}

      {/* Last child on purpose: within this container's own stacking context
          (fixed + z-50), later DOM order plus a higher z-index wins over
          every sibling above - the calculator/reference panels (z-30), the
          navigator (z-10) and the bug report modal (z-50, but earlier) all
          end up underneath this. Strikes 1 and 2 only; the 3rd swaps the
          entire screen to the academic-integrity return above instead. */}
      {strikeWarningVisible && (
        <StrikeWarningOverlay strikeCount={strikeCount} onContinue={dismissStrikeWarning} />
      )}
    </div>
  );
}

// Covers the app shell so nothing but the exam is on screen. Used by the
// complete/awaiting-start/terminated/loading branches above, which have no
// question to focus on and no tools to show - the live-question branch
// renders its own container instead, so it can carry the focus-mode ref.
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 flex flex-col bg-canvas">{children}</div>;
}

// The confirmation behind both new menu rows. It exists for one sentence:
// the clock does not stop. "Continue later" is the kind of label a student
// reads as "pause" - it is not, and finding that out by coming back to a
// module the server already timed out would be the worst possible way to
// learn it. The two kinds differ only in wording and in where the student
// lands (the mock list vs. the app home); neither ends the module, neither
// records a violation, and both leave the attempt resumable.
function LeaveExamDialog({
  kind,
  onCancel,
  onConfirm,
}: {
  kind: "later" | "close";
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const later = kind === "later";
  // Escape maps to Cancel, never Confirm: the destructive choice here costs
  // exam time, so the key a student mashes to get out of a popup must be the
  // one that keeps them in the exam.
  const { ref, dialogProps } = useDialog({
    open: true,
    onClose: onCancel,
    labelledBy: "leave-exam-heading",
    describedBy: "leave-exam-detail leave-exam-warning",
    role: "alertdialog",
  });
  return (
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-canvas px-6 text-center"
    >
      <p id="leave-exam-heading" className="font-heading text-xl text-text">
        {later ? "Continue later?" : "Close the mock?"}
      </p>
      <p id="leave-exam-detail" className="max-w-sm text-sm text-text-2">
        Every answer you have given is already saved, and this attempt stays open - it will say
        Resume on the mock list and reopen on your first unanswered question.
      </p>
      <p id="leave-exam-warning" className="max-w-sm text-sm text-red">
        This module&apos;s clock keeps running while you are away. It does not pause. If it runs out
        before you come back, the module is closed and scored as it stands.
      </p>
      {/* Stacked, not side by side: at 375px two 44px buttons in a row leave
          no room for labels this long. Staying is the outlined one - the
          student is one tap from losing exam time, so the button that costs
          them nothing should not be the loud one. */}
      <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
        <button
          type="button"
          onClick={onConfirm}
          className="flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent"
        >
          {later ? "Leave and continue later" : "Close the mock"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          // Focus opens here, not on the button above it. The dialog reads
          // top-down as it looks, but a student who opened this by accident
          // and hits Enter stays in the exam instead of leaving it.
          data-dialog-autofocus
          className="flex min-h-11 items-center justify-center rounded-[2px] border border-divider px-6 text-sm text-text-2 hover:text-text"
        >
          Stay in the exam
        </button>
      </div>
    </div>
  );
}

// The mandatory 3-strike warning (owner's own words: black screen, "!!!",
// "stay focused until your time ends", a Continue button). Shown on the 1st
// and 2nd interruption; strikeCount here is always 1 or 2, never 3 - the 3rd
// ends the module outright instead (see the `terminated` return above the
// "screens" section), so there is nothing left here to show a Continue button
// out of.
function StrikeWarningOverlay({
  strikeCount,
  onContinue,
}: {
  strikeCount: number;
  onContinue: () => void;
}) {
  // Escape is wired to Continue, which is what the only button does anyway -
  // there is no dismissal here that costs anything, and the alternative is a
  // keyboard user trapped on a screen whose sole control they cannot reach.
  const { ref, dialogProps } = useDialog({
    open: true,
    onClose: onContinue,
    labelledBy: "strike-warning-heading",
    describedBy: "strike-warning-detail",
    role: "alertdialog",
  });
  return (
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-canvas px-6 text-center"
    >
      <p className="font-heading text-3xl text-red" aria-hidden="true">
        !!!
      </p>
      <p id="strike-warning-heading" className="font-heading text-xl text-text">
        Please stay focused until your time ends.
      </p>
      <p id="strike-warning-detail" className="max-w-sm text-sm text-text-2">
        You left the exam. This is warning {strikeCount} of 2 - one more interruption ends this
        module immediately, and it will score zero.
      </p>
      <button
        type="button"
        onClick={onContinue}
        className="mt-2 flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-8 text-sm font-medium text-on-accent"
      >
        Continue
      </button>
    </div>
  );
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
  visible,
  onHide,
  onShow,
  onExpire,
}: {
  remainingAtLoadMs: number | null;
  // Whether to DRAW the clock. Never whether to RUN it: the expiry watch below
  // runs either way, which is the whole point of this prop existing rather
  // than the caller swapping this component out for a button.
  visible: boolean;
  onHide: () => void;
  onShow: () => void;
  onExpire: () => void;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);
  // THE ANCHOR THIS ELAPSED COUNT BELONGS TO.
  //
  // What is displayed is `remainingAtLoadMs - elapsedMs`. The first half is a
  // PROP the server re-anchors on every drift poll (RESYNC_MS, and again on
  // visibilitychange and on focus). The second half is state, measuring from
  // the PREVIOUS anchor. Nothing tied them together, so for up to one 250ms
  // tick after every resync the screen rendered a new anchor minus an old
  // elapsed and the clock jumped BACKWARDS by roughly a poll interval - on the
  // most-watched element of a timed exam, telling a student they had less time
  // than they did, and in the last minute able to flash 00:00 on a module that
  // was still running.
  //
  // Adjusted during render rather than in an effect, which is React's own
  // guidance for state derived from props: an effect runs after paint, and the
  // stale frame is precisely the thing being fixed.
  const [anchorMs, setAnchorMs] = useState(remainingAtLoadMs);
  if (anchorMs !== remainingAtLoadMs) {
    setAnchorMs(remainingAtLoadMs);
    setElapsedMs(0);
  }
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

  // Hidden: draw the way back, but the interval above keeps running and will
  // still fire onExpire at zero.
  if (!visible) {
    return (
      <button
        onClick={onShow}
        className="min-h-11 shrink-0 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
      >
        Show timer
      </button>
    );
  }

  return (
    <button
      onClick={onHide}
      title="Hide the timer"
      // NOT role="timer". This control HIDES the timer; announcing it as a
      // timer told a screen-reader student the clock was a readout and gave no
      // hint it could be pressed, so the one control that removes a stressful
      // countdown was invisible to the students most likely to want it.
      // ExamTimer.tsx keeps the timer role on the readout itself.
      aria-label={`Hide the timer, ${formatClock(remaining)} remaining`}
      className={`flex min-h-11 shrink-0 items-center gap-1.5 font-heading text-lg tabular-nums ${
        remaining <= LOW_TIME_MS ? "text-red" : "text-text"
      }`}
    >
      <TimerIcon className="h-4 w-4" />
      {formatClock(remaining)}
    </button>
  );
}

// How long a queued write is allowed to be in flight before this says so.
//
// The second half of the tremble fix. Taking the bar out of the flow (see its
// call site) already means it cannot move the question - but a strip of chrome
// that blinks on for ~200ms on every pick is still the app flinching at the
// student mid-question, and it says nothing they can act on: the write is
// already on its way and CLAUDE.md rule 5 is already satisfied by the enqueue
// itself. So it holds its tongue until the queue has actually been stuck long
// enough to be worth reading. Being OFFLINE gets no grace period at all - that
// one is news immediately, and it is a state that persists rather than a
// flicker.
const SAVE_GRACE_MS = 1500;

// Silent while everything is saved, which is almost always. It only speaks up
// when there is something the student needs to know.
//
// ABSOLUTELY POSITIONED, and its call site hands it a zero-height slot to be
// absolute inside. Nothing in here may ever occupy a row of the exam column
// again - that is what made picking an answer shove the whole question down
// and pull it back up.
function SaveIndicator({
  pendingCount,
  online,
  lastError,
}: {
  pendingCount: number;
  online: boolean;
  lastError: "network" | "module_closed" | null;
}) {
  // Keyed on "is anything queued at all", NOT on pendingCount: a student
  // answering quickly changes the count with every tap, and a timer restarted
  // on the count would never reach the end. The clock starts when the queue
  // first stops being empty and only stops when it drains.
  const pending = pendingCount > 0;
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setStuck(true), SAVE_GRACE_MS);
    // The reset lives in the cleanup, not in the effect body: the body would
    // be a synchronous setState in an effect (react-hooks/set-state-in-effect,
    // and a cascading render), while the cleanup is exactly the moment the
    // queue drained. Without a reset the flag would stay true for the rest of
    // the module and every later pick would flash the bar again.
    return () => {
      clearTimeout(timer);
      setStuck(false);
    };
  }, [pending]);

  if (lastError === "module_closed") {
    return (
      <div
        className="absolute inset-x-0 top-0 border-b border-red/40 bg-red/10 px-4 py-2 text-xs text-red"
        role="status"
      >
        Time ran out before your last answer reached us, so it was not counted.
      </div>
    );
  }
  if (!pending) return null;
  // A save that is online and still inside its grace period is not news.
  if (online && !stuck) return null;
  return (
    <div
      className="absolute inset-x-0 top-0 border-b border-divider bg-surface px-4 py-2 text-xs text-text-2"
      role="status"
    >
      {online
        ? `Saving ${pendingCount} answer${pendingCount === 1 ? "" : "s"}…`
        : `Offline. ${pendingCount} answer${pendingCount === 1 ? "" : "s"} saved on this device and will be sent when you reconnect.`}
    </div>
  );
}

// One box in the two question grids below - the navigator and the review
// screen - so the two can never drift apart from each other again.
//
// What was wrong: marked-for-review was drawn by SWAPPING the box's colours,
// so a question that was both answered and marked read as marked only. The
// student lost the answered signal on exactly the questions they had flagged
// to come back to, which is the worst possible place to lose it. All three
// states were also carried by colour alone, which the house rules forbid.
//
// Now the box's shape says answered (solid border, filled) or not answered
// (dashed, the way Bluebook draws it), and marked is a bookmark glyph in the
// corner that sits on top of either. The practice run's QuestionNavigator
// draws the same three states the same way.
function boxClasses(answered: AnswerState | undefined, active: boolean): string {
  // text-on-blue, not text-text: near-white on this lighter blue is 3.9:1,
  // under the AA minimum. The dark canvas colour reaches 5.3:1.
  if (active) return "border-blue bg-blue text-on-blue";
  if (answered?.choice) return "border-blue/60 bg-blue/10 text-text";
  return "border-dashed border-input-border text-text-3";
}

function NavBox({
  index,
  answered,
  active,
  onGoTo,
}: {
  index: number;
  answered: AnswerState | undefined;
  active: boolean;
  onGoTo: (index: number) => void;
}) {
  // The state words go into the accessible name. Without them every box in
  // this grid reads as a bare number, so the one thing the grid exists to show
  // is invisible to a screen reader - the review screen's grid had no labels
  // at all before this.
  const parts = [`Question ${index + 1}`, answered?.choice ? "answered" : "not answered"];
  if (answered?.marked) parts.push("marked for review");
  return (
    <button
      onClick={() => onGoTo(index)}
      aria-current={active ? "true" : undefined}
      aria-label={parts.join(", ")}
      className={`relative flex h-11 w-11 items-center justify-center rounded-[2px] border text-sm tabular-nums ${boxClasses(
        answered,
        active
      )}`}
    >
      {index + 1}
      {/* The same bookmark glyph the Mark for Review button draws, so it reads
          as "the control you just pressed" rather than as a new symbol to
          learn. Yellow everywhere except on the current question, whose solid
          blue fill it cannot survive: computed from the tokens, yellow on blue
          is 2.4:1 in dark and 1.06:1 in light - the light pair is effectively
          invisible, and both are under the 3:1 minimum for a graphic that is
          carrying meaning. text-on-blue is the colour that fill is already
          contrast-checked against, in both themes. */}
      {answered?.marked && (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={`absolute top-0.5 right-0.5 h-3 w-3 ${active ? "text-on-blue" : "text-yellow"}`}
        >
          <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z" />
        </svg>
      )}
    </button>
  );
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
  // The opener in ExamActionBar has always carried aria-haspopup="dialog", and
  // this was a bare <div>: no role, no accessible name, no aria-modal, and no
  // Escape. A screen reader was told a dialog would open and then given an
  // unnamed group of 27 buttons with the exam still fully readable behind it,
  // and a keyboard student had no way out except finding the ✕ by Tab. Every
  // other overlay in this product goes through useDialog (four in the app
  // shell, two on this very screen) - this one was the odd one out.
  //
  // Same hook, so it gets the same four behaviours the others have: the role
  // and aria-modal, focus moved in on open and back to the opener on close,
  // Tab cycling inside the panel instead of escaping to the exam behind it,
  // and Escape closing it.
  //
  // Picking a question from here does not leave focus on the opener, which is
  // right: goTo closes this and changes the index in one commit, and the
  // screen's own question-change effect then moves focus to the exam surface
  // so the new question is announced. This hook's restore runs first (a
  // child's effect cleanup precedes the parent's effects), so the surface
  // wins, which is the outcome that reads the student the question they asked
  // for.
  const { ref: dialogRef, dialogProps } = useDialog({
    open: true,
    onClose,
    labelledBy: "mock-navigator-title",
  });

  return (
    <div
      ref={dialogRef}
      {...dialogProps}
      className="absolute inset-x-0 bottom-14 z-10 max-h-[60vh] overflow-y-auto border-t border-divider bg-surface p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <p id="mock-navigator-title" className="text-sm text-text">
          Go to question
        </p>
        {/* "Close" alone named nothing in a screen reader's list of controls -
            this screen can have four ✕ buttons alive at once. */}
        <button
          onClick={onClose}
          aria-label="Close the question navigator"
          className="min-h-11 min-w-11 text-text-3"
        >
          ✕
        </button>
      </div>
      <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
        {questions.map((q, i) => (
          <NavBox
            key={q.id}
            index={i}
            answered={answers.get(q.id)}
            active={i === activeIndex}
            onGoTo={onGoTo}
          />
        ))}
      </div>
      {/* None of the three states is guessable until it is named once, and
          this panel is where a student meets them first - the review screen
          carries the same three phrases. */}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-3">
        <span>Filled = answered</span>
        <span>Dashed = not answered</span>
        <span>Bookmark = marked for review</span>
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
            // No active box here: the review screen is not "on" a question.
            <NavBox key={q.id} index={i} answered={answers.get(q.id)} active={false} onGoTo={onGoTo} />
          ))}
        </div>

        {/* "Yellow = marked for review" was the only description of that state
            and it described a colour a colour-blind student cannot see. The
            glyph is the thing to name. */}
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-3">
          <span>Filled = answered</span>
          <span>Dashed = not answered</span>
          <span>Bookmark = marked for review</span>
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

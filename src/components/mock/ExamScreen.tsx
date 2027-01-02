"use client";

import { RisingMountain } from "@/components/app/RisingMountain";
import { useT } from "@/lib/i18n/client";
import { BreakCard } from "@/components/mock/BreakCard";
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
  type ExamQuestion,
} from "@/lib/mock-session";
import { useExamAutosave } from "@/lib/exam-autosave";
import {
  firstUnansweredIndex,
  mayHandIn,
  overlayQueuedAnswers,
  sendWaitingAnswers,
  unsentAnswersLine,
  type QueuedWrite,
} from "@/lib/exam-queue";
import { clockMayBeHidden, createAnchorMemory, handInRetryDelayMs } from "@/lib/practice-timing";
import { QuestionBody, CHOICE_KEYS } from "@/components/practice/QuestionBody";
import { CalculatorIcon, ReferenceIcon } from "@/components/practice/exam-icons";
import {
  DesmosCalculator,
  CALCULATOR_ROOM,
  warmDesmos,
  prefetchDesmosNow,
} from "@/components/practice/DesmosCalculator";
import { ReferenceSheet } from "@/components/practice/ReferenceSheet";
import { MoreMenu } from "@/components/practice/MoreMenu";
import { BatteryIndicator } from "@/components/practice/BatteryIndicator";
import { QuestionHeaderBar } from "@/components/practice/QuestionHeaderBar";
import { ExamActionBar } from "@/components/practice/ExamActionBar";
import { QuestionBar, BarButton, BottomBar, BACK_BUTTON, MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { ClockButton, LastMinutesClock, ShowClockButton } from "@/components/practice/ExamTimer";
import { QuestionNavigator, QuestionTile, TileKey } from "@/components/practice/QuestionNavigator";
import { RidgeLine } from "@/components/climb/RidgeLine";
import { Mountain } from "@/components/climb/Mountain";
import { ResultHeader } from "@/components/climb/ResultHeader";
import { AnnotatableHtml, type HighlightRequest } from "@/components/practice/AnnotatableHtml";
import { NotesPanel } from "@/components/practice/NotesPanel";
import { BugReportModal } from "@/components/app/BugReportModal";
import { useDialog } from "@/components/app/useDialog";
import { lockAppChrome } from "@/components/app/AppShellClient";
import { INTERRUPTION_GRACE_MS, STRIKE_LIMIT, createFocusWatch } from "@/lib/strike-policy";
import { ExamResults, TierChip } from "@/components/mock/ExamResults";
import { LineReader } from "@/components/mock/LineReader";
import { DirectionsDialog } from "@/components/mock/DirectionsDialog";
import { gridInTextAllowed } from "@/lib/mock-errors";
import {
  getMockSessionAnnotations,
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
  rw: { full: "Reading & Writing", short: "R&W" },
  math: { full: "Math", short: "Math" },
};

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
// The empty starting point of annotationsByQuestion, shared for the same reason.
const NO_ANNOTATION_MAP: ReadonlyMap<string, Annotation[]> = new Map();

// A mark that has been DRAWN but whose row the server has not minted yet -
// PastPaperRunner's pattern, brought to the exam. The prefix is what keeps an
// invented id from ever being posted back as though it were a real one: every
// write resolves an id through realAnnotationId (inside the component) first.
const PENDING_PREFIX = "pending-";
function isPendingAnnotationId(id: string): boolean {
  return id.startsWith(PENDING_PREFIX);
}

// One question's rows changed by `fn`, every other question's left as the
// SAME array. Identity is what AnnotatableHtml repaints on, so a write to
// question 4 must not hand question 9 a new array - and a no-op hands back the
// same map, so React skips the render altogether.
function withQuestionRows(
  map: ReadonlyMap<string, Annotation[]>,
  questionId: string,
  fn: (rows: Annotation[]) => Annotation[]
): ReadonlyMap<string, Annotation[]> {
  const before = map.get(questionId) ?? NO_ANNOTATIONS;
  const after = fn(before);
  if (after === before) return map;
  const next = new Map(map);
  next.set(questionId, after);
  return next;
}

// The same across every question, for the three edit-in-place handlers: they
// are handed only a row id, and it matches in exactly one question's list.
function withEveryQuestionRows(
  map: ReadonlyMap<string, Annotation[]>,
  fn: (rows: Annotation[]) => Annotation[]
): ReadonlyMap<string, Annotation[]> {
  let next: Map<string, Annotation[]> | null = null;
  for (const [questionId, rows] of map) {
    const after = fn(rows);
    if (after === rows) continue;
    next ??= new Map(map);
    next.set(questionId, after);
  }
  return next ?? map;
}

// Which question's list holds the row `match` picks out, and the row itself.
function findRow(
  map: ReadonlyMap<string, Annotation[]>,
  match: (a: Annotation) => boolean
): { questionId: string; row: Annotation } | null {
  for (const [questionId, rows] of map) {
    const row = rows.find(match);
    if (row) return { questionId, row };
  }
  return null;
}

// Folds the module's one highlight read into what is already on screen.
//
// It does not simply replace it. The read goes out as the module starts, and a
// student can highlight before it comes back - a plain replace would wipe that
// mark off the screen, and its save would then find its pending row gone and
// treat it as deleted. So, per question: the server's rows, each swapped for
// this tab's own copy where there is one, followed by the rows this tab made
// that the read could not have seen. This tab's copy wins because every edit
// it shows has either reached the server already or is queued to.
//
// `removed` is what the read cannot know about: the stored ids of marks the
// student has taken off the screen whose delete has not landed yet. The
// module's FIRST read always goes out ahead of any write, but a RETRIED one
// (after a failed first read) can reach the server while a delete is still
// queued behind a save in flight - the server then still has the row, this tab
// has no copy of it, and without this check the mark the student just deleted
// would be drawn again until reload. A removed id that is on screen again (an
// upsert handed it back) is this tab's copy like any other and is kept.
//
// A question the read adds nothing to keeps its array - and a read that adds
// nothing anywhere hands back the same map - so nothing on screen is rebuilt
// for a read that only confirms what the student already sees.
function mergeLoadedAnnotations(
  local: ReadonlyMap<string, Annotation[]>,
  loaded: Record<string, Annotation[]>,
  removed: ReadonlySet<string>
): ReadonlyMap<string, Annotation[]> {
  let next: Map<string, Annotation[]> | null = null;
  for (const [questionId, serverRows] of Object.entries(loaded)) {
    const mine = local.get(questionId) ?? NO_ANNOTATIONS;
    const mineById = new Map(mine.map((a) => [a.id, a]));
    const kept = serverRows.filter((a) => mineById.has(a.id) || !removed.has(a.id));
    if (kept.length === 0) continue;
    const serverIds = new Set(kept.map((a) => a.id));
    const merged = [
      ...kept.map((a) => mineById.get(a.id) ?? a),
      ...mine.filter((a) => !serverIds.has(a.id)),
    ];
    if (merged.length === mine.length && merged.every((a, i) => a === mine[i])) continue;
    next ??= new Map(local);
    next.set(questionId, merged);
  }
  return next ?? local;
}

// How many times one module may try the highlight read before it gives up
// until the next module. A read that fails for good (an expired sign-in, a
// permissions error) would otherwise go out again on every Next - a whole
// session's highlights, queued in front of the student's answer saves, which
// is exactly the per-question cost the single read was brought in to remove.
// Three is the first try plus two retries: enough to ride out a dropped
// connection at the module's start, and the passage stays fully usable
// without highlights either way.
const MAX_ANNOTATION_READ_ATTEMPTS = 3;

// How long the red highlight notice stays before it takes itself away. It
// floats over the top of the question column, where the header's Mark for
// Review sits on a Math question, so it cannot stay until dismissed; eight
// seconds reads a one-line sentence twice over. Its role="alert" is announced
// the moment it appears, so a screen reader hears it whether or not it is
// still on screen later, and Close takes it away sooner.
const SAVE_NOTICE_MS = 8000;
// Bluebook's five-minute alert stays up as long, then goes by itself.
const FIVE_MINUTE_ALERT_MS = 8000;

// The empty starting point of the pending -> stored id pairs NotesPanel is
// handed, shared so the prop keeps one identity until a mark is first saved.
const NO_RENAMES: ReadonlyMap<string, string> = new Map();

// Runs `work` once the phone has nothing better to do, and returns how to call
// it off. requestIdleCallback where there is one, with a deadline so it cannot
// be starved for ever; a plain timer on Safari, which has none. Shared by the
// two warm-ups below - the calculator script and the next question's pictures
// - because neither may compete with what the student is looking at.
function whenIdle(work: () => void, idleTimeoutMs: number, fallbackMs: number): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(() => work(), { timeout: idleTimeoutMs });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(work, fallbackMs);
  return () => window.clearTimeout(timer);
}

// THE NEXT QUESTION'S PICTURES. The pattern, the cap and the connection gate
// below are QuestionScreen's own, measured there (see its figureSources and
// tests/next-question-figures.test.ts); copied rather than imported because
// QuestionScreen is a component file, not a library, and this one cannot be
// split without touching files this screen does not own.
//
// The worst question in the bank carries 10 <img>s, so the cap never bites
// today; it stops one bad import from turning a single Next into fifty
// speculative requests on a phone paying for every byte.
const FIGURE_SRC = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi;
const MAX_WARMED_FIGURES = 12;

// What QuestionBody will paint the moment this question is shown: stimulus,
// stem and choices. Nothing else is read - there is no answer data on an exam
// question to read, and this would not be the place to start. A data: URI is
// already in the payload, so only http(s) is fetched.
function figureSources(question: ExamQuestion): string[] {
  const html = [
    question.stimulusHtml ?? "",
    question.stemHtml,
    ...(question.choices ?? []).map((choice) => choice.html),
  ].join("");
  const urls: string[] = [];
  for (const match of html.matchAll(FIGURE_SRC)) {
    const src = match[1].replace(/&amp;/g, "&");
    if (!/^https?:/i.test(src)) continue;
    if (urls.includes(src)) continue;
    urls.push(src);
    if (urls.length === MAX_WARMED_FIGURES) break;
  }
  return urls;
}

// Data Saver means no, and so does 2g, where the warm-up would compete with
// the question on screen for the only bandwidth there is. No Network
// Information API (Safari, Firefox) means go ahead - see QuestionScreen's
// mayWarmFigures for why "unknown" is not read as "assume the worst" here: the
// cost is a kilobyte a picture for a question the student is about to see.
function mayWarmFigures(): boolean {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  if (!connection) return true;
  if (connection.saveData) return false;
  return connection.effectiveType !== "slow-2g" && connection.effectiveType !== "2g";
}

// How long Leave waits for queued answers before it goes anyway. Answers are
// sent the moment they are given (CLAUDE.md #5), so the queue is almost always
// empty and this wait is nothing. When it is not - a stalled link - the queue
// is already mirrored to this phone's storage by exam-autosave and is sent on
// the next visit, and the flush that is draining it keeps going after the page
// changes. Waiting on it for ever would only hold a student who asked to leave
// on a screen that has stopped answering them.
const LEAVE_FLUSH_CAP_MS = 4000;

// How long Submit, with time left, keeps trying to send waiting answers before
// it gives the module back to the student instead of handing it in without
// them (see mayHandIn in exam-queue.ts). The "Submitting" screen is up for all
// of it. Between tries it pauses, so a dead link is not hammered.
const SUBMIT_SEND_WAIT_MS = 6000;
const SEND_RETRY_PAUSE_MS = 1500;

// First states this tab has already drawn an exam from.
//
// The exam page reads the attempt on the server and hands it in as
// initialState. Next keeps that payload for the browser's Back and Forward
// buttons and restores it without asking the server again, so Back after a
// finished exam drew "Module 1 of 4, Start module", and Back into a running
// module drew a clock with time that had already passed. QuestionScreen meets
// the same thing with usedOpeningBundles, and this is the same answer: a
// restore hands back the very same object, while every real load delivers a
// new one. A state already used is not drawn again; the screen asks the
// server for the present one first. A WeakSet, so nothing is held for ever;
// written only in an effect, so the server never touches it.
const usedInitialStates = new WeakSet<ExamState>();

// Which server read each countdown measures from, for the life of the page:
// see createAnchorMemory. Outside React on purpose, because it has to outlive
// the countdown, which the Submitting screen unmounts.
const examClockAnchors = createAnchorMemory(() => performance.now());

function leaveDestination(kind: "later" | "close"): string {
  return kind === "later" ? "/app/mocks" : "/app";
}

export function ExamScreen({ initialState }: { initialState: ExamState }) {
  const t = useT();
  const [state, setState] = useState<ExamState>(initialState);
  // True while a state restored by Back is being replaced by the present one.
  // Nothing from the old state - a start card, a clock - is drawn meanwhile.
  const [refreshing, setRefreshing] = useState(() => usedInitialStates.has(initialState));
  const [answers, setAnswers] = useState<Map<string, AnswerState>>(() => toAnswerMap(initialState.answers));
  // Resuming a module used to land on question 1 even though every answer was
  // still there, so a student who closed the tab had to tap Next past all the
  // work they had already done - on a clock that never stopped for them. Start
  // on the first question they have not answered instead. A fresh module has no
  // answers, so this is question 1 for them anyway.
  // Everything answered: they are almost certainly heading for review, and
  // question 1 is the honest place to put them rather than the last one.
  const [index, setIndex] = useState(() =>
    firstUnansweredIndex(
      (initialState.module?.questions ?? []).map((q) => q.id),
      toAnswerMap(initialState.answers)
    )
  );
  const [eliminated, setEliminated] = useState<Map<string, Set<string>>>(new Map());
  // The ABC switch over the question. Off until it is asked for, as in the real
  // exam. Not reset per question: a student who turned it on wants it for the
  // whole module.
  const [eliminateVisible, setEliminateVisible] = useState(false);
  const [view, setView] = useState<"question" | "review">("question");
  const [navOpen, setNavOpen] = useState(false);
  const [timerVisible, setTimerVisible] = useState(true);
  // Bluebook's tools that SAT TOP added on Jan 2 2027: the five-minute alert,
  // the line reader and the section's directions.
  const [fiveMinuteAlert, setFiveMinuteAlert] = useState(false);
  const [lineReaderOn, setLineReaderOn] = useState(false);
  const [directionsOpen, setDirectionsOpen] = useState(false);
  useEffect(() => {
    if (!fiveMinuteAlert) return;
    const timer = window.setTimeout(() => setFiveMinuteAlert(false), FIVE_MINUTE_ALERT_MS);
    return () => window.clearTimeout(timer);
  }, [fiveMinuteAlert]);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  // Why the last Submit did not close the module. "held": answers were still
  // waiting on this phone and there was time left, so the module was kept.
  // "failed": the hand-in request itself did not get through. `unsent` is how
  // many answers were still waiting at that moment.
  const [submitProblem, setSubmitProblem] = useState<{ kind: "held" | "failed"; unsent: number } | null>(null);
  // Answers still waiting when Leave was pressed. While it is above 0 the
  // leave dialog says so and offers to leave anyway.
  const [unsentOnLeave, setUnsentOnLeave] = useState(0);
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
  // Docked, it has a side of the page to itself and the question gives way.
  const [calculatorDocked, setCalculatorDocked] = useState(true);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  // EVERY HIGHLIGHT OF THE SITTING, BY QUESTION - read once per module, not
  // once per question.
  //
  // This was one row list tagged with the question it was loaded for, refilled
  // by a server action on every Next. That was 98+ reads a mock, each queued
  // in front of the student's answer saves (Next runs server actions one at a
  // time), and the usual empty answer swapped in a fresh [] a beat after the
  // question appeared - a new identity, so AnnotatableHtml rebuilt the passage
  // a third time, under the student's eyes and through any selection they had
  // started. Now the module's one read fills this map and every save, recolour,
  // note and delete writes into the entry of the question it was made on, so
  // one question's highlights still cannot reach another's passage.
  const [annotationsByQuestion, setAnnotationsByQuestion] =
    useState<ReadonlyMap<string, Annotation[]>>(NO_ANNOTATION_MAP);
  // The module whose highlight read is in flight or done. A ref, because it is
  // bookkeeping for the effect below and nothing on screen depends on it.
  const annotationsLoadRef = useRef<number | null>(null);
  // How many times each module's read has failed, by module seq - see
  // MAX_ANNOTATION_READ_ATTEMPTS.
  const annotationReadFailuresRef = useRef<Map<number, number>>(new Map());
  // The counter behind a pending mark's id. A ref, not state: bumping it must
  // not re-render, and react-hooks/purity rejects Date.now() reachable from
  // render for the same reason noteFocusNonceRef exists.
  const pendingIdRef = useRef(0);
  // What each pending id turned into once its save came back: the row the
  // server minted, or null for a save that never landed. Only ever mutated,
  // never replaced, so a handler may hold the Map itself and see a save that
  // answers after it (see handleSaveHighlight's swallows).
  const resolvedIdsRef = useRef<Map<string, string | null>>(new Map());
  // Every id - pending or stored - of a mark the student has taken off the
  // screen (deleted, or swallowed by a new highlight), so the module's read
  // cannot draw it back while its delete is still queued. See
  // mergeLoadedAnnotations, and rememberRemoved for how ids get in. An id
  // comes back out when the server turns out to still have the mark (a delete
  // or a merge that failed and was put back) or hands it back (an upsert on
  // the same span).
  const removedAnnotationIdsRef = useRef<Set<string>>(new Set());
  // The same pending -> stored pairs as resolvedIdsRef, as state, for the one
  // reader that needs them while rendering: NotesPanel, which keeps a note card
  // opened on a fresh mark - its draft and its caret - when the stored row
  // takes the pending one's place.
  const [renamedAnnotationIds, setRenamedAnnotationIds] = useState<ReadonlyMap<string, string>>(NO_RENAMES);
  // The tail of the annotation write queue - see queueAnnotationWrite.
  const annotationWritesRef = useRef<Promise<void>>(Promise.resolve());
  // A highlight, note or delete that did not reach the server, tagged with the
  // module it was made in. Only a notice for the module on screen is drawn
  // (shownSaveNotice): a write from the module that just closed can come back
  // refused after the next one has started, and "that highlight did not save"
  // on a module where the student has highlighted nothing is a false alarm.
  // It clears itself after SAVE_NOTICE_MS - see that constant for why it may
  // not stay until dismissed.
  const [saveNotice, setSaveNotice] = useState<{ seq: number | null; text: string } | null>(null);
  const [noteFocus, setNoteFocus] = useState<{ id: string; nonce: number } | null>(null);
  const noteFocusNonceRef = useRef(0);
  // The next question's pictures already asked for, kept so the browser cannot
  // drop a detached Image (and its request) before it lands. Emptied when a
  // new module starts.
  const warmedFiguresRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);
  // The page between the two strips, where the calculator and the reference
  // sheet live.
  const pageRef = useRef<HTMLDivElement>(null);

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
  //
  // Since 2026-12-23 the tracker sits inside createFocusWatch, which also
  // decides what one absence IS when full screen is dropped late or on its own
  // (one absence, at most one strike - see its header).
  const focusWatchRef = useRef(createFocusWatch());
  // Full screen was dropped and has not come back: the way back is offered at
  // once, over the exam (FullscreenReturnOverlay).
  const [fullscreenPrompt, setFullscreenPrompt] = useState(false);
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
  // True from the moment Leave is confirmed until this screen unmounts. The
  // dialog used to close on the tap and leave the exam on screen, unchanged,
  // while the queue drained and the next page loaded - a button that looked as
  // though it had not worked. It now stays up, says what it is waiting for,
  // and takes no second press.
  const [leaving, setLeaving] = useState(false);
  // Set for the whole of a deliberate exit so registerDeparture ignores it.
  // Leaving has to drop fullscreen first, and that fires fullscreenchange -
  // the exact event focus mode counts as an interruption. Without this flag
  // the app would hand the student a way out of the exam and then punish
  // them with a strike for taking it (a third one would end the module at
  // zero). A ref, not state, because the fullscreenchange listener has to see
  // the new value in the same tick it is set, before any re-render.
  const leavingRef = useRef(false);

  const router = useRouter();
  // Answers still waiting in this phone's storage from before a reload are
  // shown as given, and the module opens past them (overlayQueuedAnswers).
  // Restored once, right after the first draw, before the student can move.
  const liveQuestionIds = useMemo(() => (state.module?.questions ?? []).map((q) => q.id), [state.module]);
  const onRestore = useCallback(
    (writes: QueuedWrite[]) => {
      const shown = overlayQueuedAnswers(toAnswerMap(state.answers), writes);
      setAnswers(shown);
      setIndex(firstUnansweredIndex(liveQuestionIds, shown));
    },
    [state.answers, liveQuestionIds]
  );
  const { status, enqueue, flush, resetError, unsentAnswers, queuedWrites } = useExamAutosave(
    state.sessionId,
    onRestore
  );

  // A first state that was already used is old: see usedInitialStates.
  useEffect(() => {
    if (!usedInitialStates.has(initialState)) {
      usedInitialStates.add(initialState);
      return;
    }
    let cancelled = false;
    getExamState(initialState.sessionId)
      .then((fresh) => {
        if (cancelled) return;
        setState(fresh);
        // Seeded here, not left to the module effect below: Back into the same
        // running module keeps the same module and phase, and the answers
        // given since the old state was read would otherwise stay blank.
        const shown = overlayQueuedAnswers(toAnswerMap(fresh.answers), queuedWrites());
        setAnswers(shown);
        setIndex(firstUnansweredIndex((fresh.module?.questions ?? []).map((q) => q.id), shown));
      })
      .catch(() => {
        // Offline. The old state is drawn after all, and the first resync that
        // gets through corrects it, as for any page opened without a signal.
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialState, queuedWrites]);

  const activeModule = state.module;
  const questions = useMemo(() => activeModule?.questions ?? [], [activeModule]);
  const current = questions[index];
  const moduleSeq = activeModule?.seq ?? null;
  // The highlight notice, only while the module it was raised in is the one on
  // screen - see saveNotice.
  const shownSaveNotice = saveNotice && saveNotice.seq === moduleSeq ? saveNotice.text : null;
  // getExamState hands back a fresh object graph on every resync (every 60s,
  // every tab-focus, every online event), so `current` gets a new identity
  // far more often than the question actually changes. The focus move and the
  // highlight lookup below key off this instead of `current`, so a resync
  // neither re-announces the question nor hands the passage new highlights.
  const currentQuestionId = current?.id ?? null;
  const nextQuestion = questions[index + 1];

  // An empty list is ALWAYS the one shared NO_ANNOTATIONS, never a fresh []:
  // a new identity makes AnnotatableHtml rebuild the passage, and a question
  // with no highlights - nearly every question, for nearly every student -
  // must never pay for that.
  const annotations = useMemo(() => {
    const rows = currentQuestionId ? annotationsByQuestion.get(currentQuestionId) : undefined;
    return rows?.length ? rows : NO_ANNOTATIONS;
  }, [annotationsByQuestion, currentQuestionId]);
  const stimulusAnnotations = useMemo(
    () => annotations.filter((a) => a.target === "stimulus"),
    [annotations]
  );
  const stemAnnotations = useMemo(() => annotations.filter((a) => a.target === "stem"), [annotations]);

  function focusNote(id: string) {
    // A mark's popover keeps the mark as it was when it opened, so one opened
    // while the mark was still saving names it by its pending id. Once the
    // stored row has taken its place no card has that id, and the popover's
    // note button focused nothing. Resolved through the same pairs rowMatcher
    // reads; a mark still saving keeps its pending id, and its save moves the
    // focus on when it answers.
    const stored = isPendingAnnotationId(id) ? resolvedIdsRef.current.get(id) : null;
    noteFocusNonceRef.current += 1;
    setNoteFocus({ id: stored ?? id, nonce: noteFocusNonceRef.current });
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
        // A clock running on a module this screen still shows as a start card
        // has moved too: the module was started elsewhere, or this is an old
        // start card brought back by Back.
        const moved =
          clock.status !== state.status ||
          clock.currentModuleSeq !== (state.module?.seq ?? null) ||
          (state.phase === "awaiting_start" && clock.expiresAtMs !== null);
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
  }, [state.sessionId, state.status, state.module?.seq, state.phase]);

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
  // `timeUp` is true only when the clock reached zero. Then the module is
  // handed in as it stands; with time left it is handed in only once no answer
  // is waiting on this phone (mayHandIn).
  const finishModule = useCallback(async (timeUp: boolean): Promise<"done" | "held" | "failed" | "skipped"> => {
    // A third strike must never race a submit that was already in flight when
    // it landed into actually finalizing (scoring, saving) this module.
    if (busy || terminated) return "skipped";
    setBusy(true);
    setSubmitting(true);
    setSubmitProblem(null);
    let unsent = 0;
    try {
      // Push every queued answer before closing, so an answer given in the last
      // seconds still counts. The server rejects anything that arrives late.
      // One flush stops at the first failed request, so keep trying for a few
      // seconds while the Submitting screen is up.
      unsent = timeUp
        ? await flush()
        : await sendWaitingAnswers(flush, { budgetMs: SUBMIT_SEND_WAIT_MS, pauseMs: SEND_RETRY_PAUSE_MS });
      if (!mayHandIn({ unsentAnswers: unsent, timeUp })) {
        // Back to the check page, module still open, nothing lost: the answers
        // stay queued here and the retry timer keeps sending them.
        setSubmitProblem({ kind: "held", unsent });
        return "held";
      }
      // The seq names the module THIS tab is showing. If the server has since
      // moved the attempt on (a second device submitted, or a timeout landed),
      // it refuses to close the newer module and just returns current state.
      setState(await submitCurrentModule(state.sessionId, liveModuleSeq));
      setView("question");
      setNavOpen(false);
      return "done";
    } catch {
      // A dropped connection on submit used to leave the button looking
      // pressable with nothing telling the student it had not gone through -
      // on the slow mobile connections this app targets that is a real way to
      // submit, see nothing happen, and give up. Say so and let them press
      // Submit again, not fail silently.
      setSubmitProblem({ kind: "failed", unsent });
      return "failed";
    } finally {
      setBusy(false);
      setSubmitting(false);
    }
  }, [busy, terminated, flush, state.sessionId, liveModuleSeq]);
  // THE HAND-IN AT 0:00 KEEPS TRYING BY ITSELF. When it fails (a dropped
  // connection at the worst moment), it is tried again after a pause that grows
  // (handInRetryDelayMs), and the question screen says so meanwhile instead of
  // looking as if the module were still running. A countdown that mounts again
  // at zero while a retry is waiting does not start a second one.
  // finishModule changes with every render; the retry loop below outlives
  // renders, so it calls the newest one.
  const finishModuleRef = useRef(finishModule);
  useEffect(() => {
    finishModuleRef.current = finishModule;
  }, [finishModule]);
  const handInLoopRef = useRef(false);
  // Ends a pause between tries early: called when the module changes (handed
  // in by a press, by another device, or closed by the server) and on unmount.
  const stopHandInRetryRef = useRef<(() => void) | null>(null);
  const [handInFailing, setHandInFailing] = useState(false);
  const handInAtZero = useCallback(() => {
    if (handInLoopRef.current) return;
    handInLoopRef.current = true;
    void (async () => {
      try {
        for (let failures = 1; ; failures++) {
          const outcome = await finishModuleRef.current(true);
          if (outcome !== "failed") {
            if (outcome === "done") setHandInFailing(false);
            return;
          }
          setHandInFailing(true);
          const stopped = await new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => resolve(false), handInRetryDelayMs(failures));
            stopHandInRetryRef.current = () => {
              clearTimeout(timer);
              resolve(true);
            };
          });
          stopHandInRetryRef.current = null;
          if (stopped) return;
        }
      } finally {
        handInLoopRef.current = false;
      }
    })();
  }, []);
  useEffect(() => () => stopHandInRetryRef.current?.(), []);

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
  //
  // The flush wait is CAPPED, at LEAVE_FLUSH_CAP_MS - see that constant for
  // why giving up on the wait loses nothing. `leaving` keeps the dialog on
  // screen, disabled and saying what it is doing, for the whole of it: the
  // dialog used to vanish on the tap and leave the student looking at an
  // unchanged exam until the page jumped away on its own.
  //
  // IT NO LONGER LEAVES WITHOUT A WORD WHEN ANSWERS ARE STILL WAITING. The
  // dialog used to promise "every answer is already saved" and leave after the
  // wait whatever the wait found. Answers left in this phone's storage are only
  // sent if this exam is opened again here before the module's time runs out,
  // so a student who leaves has to know that first. `anyway` is the second
  // press, after the dialog has said how many are waiting.
  const leaveExam = useCallback(
    async (destination: string, anyway: boolean) => {
      // A second press in the same frame, before the disabled buttons render.
      if (leavingRef.current) return;
      leavingRef.current = true;
      setLeaving(true);
      await Promise.race([
        sendWaitingAnswers(flush, { budgetMs: LEAVE_FLUSH_CAP_MS, pauseMs: SEND_RETRY_PAUSE_MS }),
        new Promise<void>((resolve) => window.setTimeout(resolve, LEAVE_FLUSH_CAP_MS)),
      ]);
      const unsent = unsentAnswers();
      if (unsent > 0 && !anyway) {
        leavingRef.current = false;
        setLeaving(false);
        setUnsentOnLeave(unsent);
        return;
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen?.().catch(() => {});
      }
      router.push(destination);
    },
    [flush, router, unsentAnswers]
  );

  // Opening either leave dialog starts fetching the page it leads to, while
  // the student reads the warning. Most of the silence after "Leave" was never
  // the save queue - that is almost always empty - it was this navigation
  // starting from nothing, with the exam still covering the screen.
  const openLeavePrompt = useCallback(
    (kind: "later" | "close") => {
      router.prefetch(leaveDestination(kind));
      setLeavePrompt(kind);
    },
    [router]
  );

  // A new module means a fresh set of questions, answers and eliminations.
  //
  // AND A MODULE THAT GOES LIVE IS SEEDED TOO, not only a new one. Pressing
  // Start on a module already running elsewhere (another device, or an old
  // start card) returns its saved answers, but this used to key on the module
  // number alone, which the start card already carried, so every answer showed
  // as blank. The key is the module and its phase.
  const seedKey = `${moduleSeq}:${state.phase}`;
  const seededKeyRef = useRef(seedKey);
  useEffect(() => {
    if (seededKeyRef.current === seedKey) return;
    seededKeyRef.current = seedKey;
    // A hand-in that was still being retried belonged to the module just
    // closed, however it was closed.
    stopHandInRetryRef.current?.();
    setHandInFailing(false);
    const shown = overlayQueuedAnswers(toAnswerMap(state.answers), queuedWrites());
    setAnswers(shown);
    setEliminated(new Map());
    setIndex(firstUnansweredIndex(liveQuestionIds, shown));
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
    // A notice about a highlight in the module just closed means nothing on
    // the next one, and that module's pictures will not be shown again. (A
    // refusal that lands AFTER this is held off the new module by its seq -
    // see shownSaveNotice.)
    setSaveNotice(null);
    warmedFiguresRef.current.clear();
    // A NEW MODULE IS A NEW STRIKE BUDGET. The server keeps violation_count on
    // each module row, so a fresh module starts at 0 there - and the screen has
    // to agree. Before 2026-09-30 nothing needed to reset this, because a third
    // strike ended the attempt; now the exam carries on after one, and a
    // tracker left holding the old departure would never arm on the next
    // module's first real one.
    focusWatchRef.current = createFocusWatch();
    setFullscreenPrompt(false);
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
  }, [seedKey, state.answers, state.strikeCount, state.finished, resetError, queuedWrites, liveQuestionIds]);

  // THE MODULE'S HIGHLIGHTS, IN ONE READ, WHEN IT GOES LIVE.
  //
  // Still loaded separately from the question, so a slow read never delays the
  // question appearing - but once per module now, not once per question; see
  // annotationsByQuestion for what the per-question read cost. The ref is the
  // "once": a module that has its read (or is waiting on it) returns before
  // asking again, so pressing Next can never become a server action again.
  //
  // currentQuestionId is in the dependencies for one reason: a read that FAILED
  // (offline as the module started) clears the ref, and the next question the
  // student moves to tries again. A student resuming a module must not lose
  // sight of their highlights for its whole length over one dropped request -
  // but only MAX_ANNOTATION_READ_ATTEMPTS times a module, so a read that can
  // never succeed does not ride along with every Next.
  //
  // Nothing cancels the read when the student moves on. It is the whole
  // sitting's highlights, true whichever question is on screen, and it is
  // merged rather than swapped in - see mergeLoadedAnnotations, which also
  // keeps it from drawing back a mark the student removed while it was out.
  useEffect(() => {
    if (state.phase !== "live" || moduleSeq === null || !currentQuestionId) return;
    if (annotationsLoadRef.current === moduleSeq) return;
    annotationsLoadRef.current = moduleSeq;
    const seq = moduleSeq;
    getMockSessionAnnotations(state.sessionId)
      .then((loaded) => {
        // A copy, taken as the answer lands: the merge runs inside a state
        // update, and an update must not depend on a set that changes under it.
        const removed = new Set(removedAnnotationIdsRef.current);
        setAnnotationsByQuestion((prev) => mergeLoadedAnnotations(prev, loaded, removed));
      })
      .catch(() => {
        // Highlights are an aid, not the question. Failing to load them leaves
        // the passage perfectly usable, and the next question change retries
        // while this module has attempts left.
        const failures = (annotationReadFailuresRef.current.get(seq) ?? 0) + 1;
        annotationReadFailuresRef.current.set(seq, failures);
        if (failures < MAX_ANNOTATION_READ_ATTEMPTS && annotationsLoadRef.current === seq) annotationsLoadRef.current = null;
      });
  }, [state.phase, state.sessionId, moduleSeq, currentQuestionId]);

  // The highlight notice takes itself away - see SAVE_NOTICE_MS. Keyed on the
  // notice object, so a second failure restarts the time instead of being cut
  // short by the first one's timer.
  useEffect(() => {
    if (!saveNotice) return;
    const timer = window.setTimeout(() => setSaveNotice(null), SAVE_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [saveNotice]);

  // THE CALCULATOR, WARMED BEFORE IT IS TAPPED.
  //
  // Practice has done this since the calculator first felt slow; the mock did
  // not, so the mock's Calculator tap started a ~1 MB download from nothing -
  // DNS, TLS, a redirect, the script - measured at 3.4s cold on a desktop and
  // several times that on 3G, all of it inside a Math module whose clock does
  // not stop. warmDesmos decides for itself what this connection can afford:
  // it always pays the few hundred bytes of a preconnect, and downloads the
  // script only on 4g without Data Saver (see canAffordPrefetch in
  // DesmosCalculator.tsx), so a metered student who never opens the calculator
  // is not charged for it.
  //
  // The instructions card counts. It is the best moment of all - no clock is
  // running - and a student reading "Math, Module 1" is about to need it.
  // Warming only DOWNLOADS: warmDesmos puts the file in the HTTP cache with a
  // <link rel="prefetch"> and runs none of it, because running 4 MB of
  // calculator in the middle of a question froze taps. Nothing executes until
  // a finger lands on the Calculator button (prefetchDesmosNow, below) or the
  // panel mounts on the first tap (calculatorMounted). The module reset above
  // still tears the calculator down between modules; the script, once run,
  // stays loaded for the rest of the sitting.
  const mathAhead =
    activeModule?.section === "math" && (state.phase === "awaiting_start" || state.phase === "live");
  useEffect(() => {
    if (!mathAhead) return;
    return whenIdle(warmDesmos, 3000, 2000);
  }, [mathAhead]);

  // THE NEXT QUESTION'S PICTURES, FETCHED WHILE THIS ONE IS READ.
  //
  // The whole module is already on the phone from the moment it starts, but
  // only the question on screen is rendered, so its formula images and figures
  // were requested only after Next. 474 formula PNGs across 255 questions carry
  // no size, so they arrive as a 0x0 box and push the words beside them
  // sideways; figure plates wait blank until their picture lands (globals.css
  // and QuestionBody.tsx record both). One round trip of that, after every
  // Next onto a picture question, in a timed module.
  //
  // So once the current question has painted and the phone is idle, the NEXT
  // question's pictures are asked for: one ahead, never the module, because
  // the student is almost certain to reach it and these are metered phones.
  // A detached Image is the same no-cors request the real <img> makes - same
  // URL, same cache entry - so when Next is pressed QuestionBody finds it
  // already complete and paints it in place, with nothing moving. Kept in
  // warmedFiguresRef until then so the browser cannot drop it. The root layout
  // already preconnects to Storage, so nothing is preconnected here.
  useEffect(() => {
    if (state.phase !== "live" || !nextQuestion) return;
    return whenIdle(
      () => {
        if (!mayWarmFigures()) return;
        for (const url of figureSources(nextQuestion)) {
          if (warmedFiguresRef.current.has(url)) continue;
          const img = new Image();
          img.decoding = "async";
          // Behind the pictures of the question actually on screen.
          img.fetchPriority = "low";
          img.src = url;
          warmedFiguresRef.current.set(url, img);
        }
      },
      2000,
      900
    );
  }, [state.phase, nextQuestion]);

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
  // `onRefused` hears a request the browser turned down, for the one caller
  // that has to know: the way back after full screen was lost.
  const requestMockFullscreen = useCallback((onRefused?: () => void) => {
    const el = document.documentElement;
    if (!el.requestFullscreen) {
      onRefused?.();
      return;
    }
    if (document.fullscreenElement || fsPendingRef.current) return;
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
      onRefused?.();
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
            // SHOWN WHEN THE REPLY LANDS, if the student is looking. The flag
            // used to be set here and read only at the next return, but the
            // return that charged the strike had already read it - before this
            // reply could arrive - so the warning came one absence late, after
            // some harmless glance. Owed only while the page is hidden: a
            // warning painted on a screen nobody is looking at is a warning
            // nobody reads, and acknowledgeReturn pays it on the way back.
            if (document.visibilityState === "visible") {
              pendingWarningRef.current = false;
              setStrikeWarningVisible(true);
            } else {
              pendingWarningRef.current = true;
            }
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
    applyStrikeOutcome(focusWatchRef.current.due(Date.now()));
  }, [applyStrikeOutcome]);

  // After every event: the grace timer runs exactly while an absence is open,
  // and the way back into full screen is offered while it is lost and the page
  // is on screen.
  const settleFocusEvent = useCallback(() => {
    const watch = focusWatchRef.current;
    setFullscreenPrompt(watch.needsFullscreen && document.visibilityState === "visible");
    if (!watch.isAway) {
      if (strikeTimerRef.current !== null) {
        clearTimeout(strikeTimerRef.current);
        strikeTimerRef.current = null;
      }
      return;
    }
    // Only the FIRST event of an absence arms the timer. Re-arming on the
    // blur that follows a visibilitychange would push the deadline out on
    // every event and a real departure could avoid being counted by firing
    // events.
    if (strikeTimerRef.current !== null) return;
    strikeTimerRef.current = setTimeout(() => {
      strikeTimerRef.current = null;
      commitDeparture();
      // If that was the third strike the screen has already swapped. If not,
      // the warning is shown when the charge's reply lands, or on the return.
    }, INTERRUPTION_GRACE_MS);
  }, [commitDeparture]);

  // The one button on FullscreenReturnOverlay. If the browser refuses to go
  // back into full screen, the student cannot do what is asked, so they are
  // not held to it: the absence ends as if full screen had come back.
  const returnToFullscreen = useCallback(() => {
    requestMockFullscreen(() => {
      applyStrikeOutcome(focusWatchRef.current.fullscreenBack(Date.now()));
      setFullscreenPrompt(false);
    });
  }, [requestMockFullscreen, applyStrikeOutcome]);

  // Pays a warning owed from while the student was away.
  const payOwedWarning = useCallback(() => {
    if (pendingWarningRef.current) {
      pendingWarningRef.current = false;
      setStrikeWarningVisible(true);
    }
  }, []);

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

    focusWatchRef.current.leave(now);
    settleFocusEvent();
  }, [settleFocusEvent]);

  // Reveals the warning overlay on the way back - a warning shown while the
  // student is away from the tab is a warning nobody reads, same reasoning as
  // useFocusMode's own bannerVisible. Does nothing once terminated: the
  // render below already swapped to the academic-integrity screen by the time
  // this could possibly fire again.
  const acknowledgeReturn = useCallback(() => {
    const watch = focusWatchRef.current;
    if (!watch.isAway) {
      settleFocusEvent();
      return;
    }
    // The watch decides, from how long they were actually gone - not from
    // whether the timer happened to fire. A phone that froze our timer while
    // the student was on a call still charges the strike here, and a student
    // back inside the grace window is charged nothing even if the timer was
    // late. An absence opened by leaving full screen is not ended by this:
    // only full screen coming back ends it (createFocusWatch).
    applyStrikeOutcome(watch.back(Date.now()));
    settleFocusEvent();
    // Pay whatever warning is owed from while they were away. A brief
    // interruption owes nothing and passes in silence, which is the whole
    // point of the owner's decision: a student who declined a call should not
    // come back to a red screen telling them they are one step from losing
    // the module.
    payOwedWarning();
  }, [applyStrikeOutcome, settleFocusEvent, payOwedWarning]);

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
      const now = Date.now();
      const watch = focusWatchRef.current;
      if (document.fullscreenElement) {
        // Back in full screen: this ends an absence that leaving full screen
        // opened, within the grace at no cost. Before 2026-12-23 nothing did,
        // so an Esc always cost a strike five seconds later.
        applyStrikeOutcome(watch.fullscreenBack(now));
        settleFocusEvent();
        payOwedWarning();
        return;
      }
      // Our own exit (Leave) and the module's own start are not departures.
      if (leavingRef.current || now - guardArmedAtRef.current < START_GRACE_MS) return;
      // On Android this event can arrive just after the return from another
      // app; the watch counts it as part of that absence, not a new one.
      watch.fullscreenLost(now, document.visibilityState === "visible");
      settleFocusEvent();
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
  }, [state.phase, terminated, registerDeparture, acknowledgeReturn, applyStrikeOutcome, settleFocusEvent, payOwedWarning]);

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

  // ------------------------------------------------------------- highlights
  //
  // EVERY MARK IS DRAWN THE MOMENT IT IS MADE, AND EVERY WRITE GOES OUT AT ONCE.
  //
  // A highlight used to wait for its server action before anything was drawn.
  // AnnotatableHtml clears the student's selection on the colour tap, so for a
  // queued round trip on slow mobile data the words they had just selected
  // were neither selected nor highlighted - and if the save was refused or the
  // request dropped, the mark simply never came, with nothing said. Students
  // selected again and got duplicates. PastPaperRunner fixed the same thing
  // with a pending id; this is that pattern, with one addition below.
  //
  // THE WRITE QUEUE. Every annotation write - save, recolour, note, delete -
  // goes out through queueAnnotationWrite, one after another in the order the
  // student made them. Not deferred: with nothing ahead of it a write leaves
  // in the same tick as the tap, and with one ahead it leaves the moment that
  // one answers - which is when it would have run anyway, because Next sends
  // server actions one at a time. What the queue buys is that a write aimed at
  // a mark still waiting for its row runs AFTER the save that mints that row,
  // so realAnnotationId can hand it the real id. Without it, a recolour or note
  // made on a fresh mark was either dropped or posted with an invented id, and
  // a delete of one had to be remembered and replayed by hand.
  //
  // Answers do not go through here. They go through exam-autosave, untouched.

  // The tail of the queue. Each write catches its own failures and says so;
  // the catch here only guarantees one unexpected throw can never stall every
  // write behind it.
  function queueAnnotationWrite(write: () => Promise<void>) {
    annotationWritesRef.current = annotationWritesRef.current.then(write).catch(() => {});
  }

  // The id the SERVER knows a mark by, or null for a mark that never reached
  // it. Only ever called from inside the queue, where every save queued ahead
  // has already answered - so a pending id is always resolved by then.
  function realAnnotationId(id: string): string | null {
    if (!isPendingAnnotationId(id)) return id;
    return resolvedIdsRef.current.get(id) ?? null;
  }

  // The row a press was aimed at. A press carries the id the mark had when it
  // was drawn, and a save can answer in the same frame as a tap, before React
  // has redrawn the mark under its stored id - so a press on a pending mark
  // matches either.
  function rowMatcher(annotationId: string): (a: Annotation) => boolean {
    const stored = isPendingAnnotationId(annotationId) ? resolvedIdsRef.current.get(annotationId) : null;
    return (a) => a.id === annotationId || (stored != null && a.id === stored);
  }

  // The student has just taken this mark off the screen. Remembered under
  // every id it is known by so far, so the module's highlight read cannot draw
  // it back while its delete is still queued (see mergeLoadedAnnotations). A
  // mark still waiting for its row has no stored id yet; its save passes the
  // removal on to the stored id when it answers (see handleSaveHighlight).
  function rememberRemoved(id: string) {
    removedAnnotationIdsRef.current.add(id);
    const stored = isPendingAnnotationId(id) ? resolvedIdsRef.current.get(id) : null;
    if (stored) removedAnnotationIdsRef.current.add(stored);
  }

  function handleSaveHighlight(target: AnnotationTarget, request: HighlightRequest, openNote: boolean) {
    if (!current) return;
    // Captured now: the student can move on before the save answers, and the
    // mark belongs to the question it was drawn on, not the one on screen when
    // the server replies. Every write below names this question - there is no
    // "is it still the current question" guard any more, because that guard
    // dropped a highlight on the floor whenever the student had moved on. The
    // module is pinned for the same reason: a refusal is news only on it.
    const questionId = current.id;
    const seq = moduleSeq;
    pendingIdRef.current += 1;
    const pendingId = `${PENDING_PREFIX}${pendingIdRef.current}`;
    // A row this mark swallows: one of the ids the selection toolbar handed
    // over, or the stored row one of them has since become. The Map itself,
    // not a copy, so the check below sees a save that answers between this tap
    // and the moment React applies the paint - in that frame the swallowed
    // mark is already on screen under its stored id, and a filter on the
    // pending id alone would leave it drawn although this save deletes it.
    const resolvedIds = resolvedIdsRef.current;
    const swallows = (a: Annotation) =>
      request.replaceIds.some((id) => id === a.id || resolvedIds.get(id) === a.id);
    // The marks this one swallows on screen, kept so a failed save can put
    // them back: the delete that would have removed them is part of the write
    // that failed, so they are still on the server.
    const swallowed = (annotationsByQuestion.get(questionId) ?? NO_ANNOTATIONS).filter(swallows);
    for (const id of request.replaceIds) rememberRemoved(id);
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
    setAnnotationsByQuestion((prev) =>
      withQuestionRows(prev, questionId, (rows) => [...rows.filter((a) => !swallows(a)), optimistic])
    );

    queueAnnotationWrite(async () => {
      // Null is the server refusing (a module that has just closed, a
      // malformed span); the catch is a dropped request. Both end the same way.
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
        // A swallowed mark may itself have been pending when this one was
        // drawn. Its real id, or nothing if it never saved - an invented id
        // posted as a real one is a uuid error and a failed save.
        replaceIds: request.replaceIds
          .map(realAnnotationId)
          .filter((id): id is string => id !== null),
      }).catch(() => null);

      if (!created) {
        resolvedIdsRef.current.set(pendingId, null);
        // Put back only marks that really exist: one that was itself pending
        // and never saved must not come back as a highlight that is not there.
        const restore = swallowed.flatMap((a) => {
          const id = realAnnotationId(a.id);
          return id ? [{ ...a, id }] : [];
        });
        // Still on the server after all, so the read may draw them again.
        for (const a of restore) removedAnnotationIdsRef.current.delete(a.id);
        setAnnotationsByQuestion((prev) =>
          withQuestionRows(prev, questionId, (rows) => {
            const without = rows.filter((a) => a.id !== pendingId);
            const back = restore.filter((a) => !without.some((kept) => kept.id === a.id));
            return without.length === rows.length && back.length === 0 ? rows : [...without, ...back];
          })
        );
        setSaveNotice({ seq, text: "That highlight did not save - check your connection and try again." });
        return;
      }

      const storedId = created.id;
      resolvedIdsRef.current.set(pendingId, storedId);
      // Removed while its save was in flight - deleted, or swallowed by a later
      // mark - so the stored row is on its way out through a write queued
      // behind this one, and the read must not draw it in the meantime.
      // Otherwise the row is alive, and that includes a row a removal had
      // held out: a merge whose span matched a mark it absorbed is handed
      // that mark's own row back by the upsert.
      const removedMeanwhile = removedAnnotationIdsRef.current.has(pendingId);
      if (removedMeanwhile) removedAnnotationIdsRef.current.add(storedId);
      else removedAnnotationIdsRef.current.delete(storedId);
      // Swapped in place, keeping what is on screen - a recolour or note made
      // while it was pending is already queued behind this and will be sent
      // under the stored id. The filter drops a second copy of the same id:
      // the save is an upsert on the span, so two quick taps on one selection
      // hand back the same row. A pending row that is gone was removed by the
      // student; it is not brought back, nor is a stored copy a read drew in
      // the meantime, and the write queued behind this removes the row itself.
      setAnnotationsByQuestion((prev) =>
        withQuestionRows(prev, questionId, (rows) => {
          if (!rows.some((a) => a.id === pendingId)) {
            return removedMeanwhile && rows.some((a) => a.id === storedId)
              ? rows.filter((a) => a.id !== storedId)
              : rows;
          }
          return rows
            .filter((a) => a.id !== storedId)
            .map((a) => (a.id === pendingId ? { ...a, id: storedId } : a));
        })
      );
      // NotesPanel keys a card by the id it was opened under, so a note being
      // typed into this mark's card keeps its text and its caret.
      setRenamedAnnotationIds((prev) => new Map(prev).set(pendingId, storedId));
      // A note card the student opened on the mark while it was pending moves
      // with it, rather than vanishing under the id that no longer exists.
      setNoteFocus((prev) => (prev?.id === pendingId ? { ...prev, id: storedId } : prev));
      // A new mark's own note card opens only once its save has answered, so
      // a mark whose save fails - and is taken back off the screen - never
      // shows a card for a note that has nowhere to go.
      if (openNote) focusNote(storedId);
    });
  }

  function handleRestyleAnnotation(annotationId: string, colour: AnnotationColour, underline: AnnotationUnderline) {
    const seq = moduleSeq;
    const match = rowMatcher(annotationId);
    setAnnotationsByQuestion((prev) =>
      withEveryQuestionRows(prev, (rows) =>
        rows.some(match) ? rows.map((a) => (match(a) ? { ...a, colour, underline } : a)) : rows
      )
    );
    queueAnnotationWrite(async () => {
      const id = realAnnotationId(annotationId);
      // A mark whose save failed is already off the screen, with a notice.
      if (!id) return;
      try {
        await setMockAnnotationStyle(id, colour, underline);
      } catch {
        setSaveNotice({ seq, text: "That change to your highlight did not save - check your connection." });
      }
    });
  }

  function handleSaveNote(annotationId: string, note: string) {
    const seq = moduleSeq;
    const trimmed = note.trim();
    const match = rowMatcher(annotationId);
    setAnnotationsByQuestion((prev) =>
      withEveryQuestionRows(prev, (rows) =>
        rows.some(match) ? rows.map((a) => (match(a) ? { ...a, note: trimmed || null } : a)) : rows
      )
    );
    queueAnnotationWrite(async () => {
      const id = realAnnotationId(annotationId);
      if (!id) return;
      try {
        await setMockAnnotationNote(id, trimmed);
      } catch {
        setSaveNotice({ seq, text: "That note did not save - check your connection and write it again." });
      }
    });
  }

  function handleRemoveAnnotation(annotationId: string) {
    const seq = moduleSeq;
    const match = rowMatcher(annotationId);
    // Where it was, so a delete that fails can put it back where the student
    // can see it is still there - a mark that vanished and then quietly
    // returned on the next module would be the worse surprise.
    const removed = findRow(annotationsByQuestion, match);
    // Now, not when the delete is sent: it may wait in the queue behind a save
    // while a retried highlight read goes past it.
    rememberRemoved(annotationId);
    setAnnotationsByQuestion((prev) =>
      withEveryQuestionRows(prev, (rows) => (rows.some(match) ? rows.filter((a) => !match(a)) : rows))
    );
    queueAnnotationWrite(async () => {
      const id = realAnnotationId(annotationId);
      // Never saved, so there is nothing on the server to delete.
      if (!id) return;
      try {
        await removeMockAnnotation(id);
      } catch {
        // The server still has the mark, so the read no longer holds it out;
        // the lines below put it back on screen.
        removedAnnotationIdsRef.current.delete(id);
        if (removed) {
          const { questionId, row } = removed;
          setAnnotationsByQuestion((prev) =>
            withQuestionRows(prev, questionId, (rows) =>
              rows.some((a) => a.id === id) ? rows : [...rows, { ...row, id }]
            )
          );
        }
        setSaveNotice({ seq, text: "That highlight was not removed - check your connection and try again." });
      }
    });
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
      // A focused button owns its own keys, except an answer: after a click on B
      // the letters still pick and the arrows still move.
      if ((tag === "BUTTON" || tag === "A" || tag === "SELECT") && !target?.closest(".exam-choice-region")) return;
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
      ? t("{section} Module {n}", { section: t(SECTION_LABEL[voided.section].full), n: voided.moduleNo })
      : t("This module");
    const lastModule = voidNoticeSeq >= 4;
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="font-heading text-3xl font-semibold text-red" aria-hidden="true">
            !!!
          </p>
          <h1 className="font-heading text-2xl font-semibold text-text">{t("Module ended - focus mode")}</h1>
          <p className="mt-1 max-w-sm text-base text-text-2">
            {t(
              "We detected three separate interruptions - leaving the exam window, switching tabs, or exiting fullscreen - so {module} was ended the moment the third one happened. It scores zero.",
              { module: moduleName }
            )}
          </p>
          {/* "Every answer you gave was saved" would be a promise this screen
              cannot keep: an answer still queued offline at the third strike
              is refused once the module closes. What reached the server is
              kept and shown in the review, and that is what it says. */}
          <p className="mt-1 max-w-sm text-base text-text-2">
            {t("The answers that reached us are kept, and you can go through them in your review.")}{" "}
            {lastModule ? t("That was the last module.") : t("The rest of your exam carries on as normal.")}
          </p>
          {voidContinueError && (
            <p role="alert" className="mt-1 max-w-sm text-base text-red">
              {t("Could not reach the server. Check your connection and try again.")}
            </p>
          )}
          <button
            type="button"
            onClick={() => void continueAfterVoid()}
            disabled={voidContinuing}
            className={`mt-4 ${MAIN_BUTTON} px-6`}
          >
            {voidContinuing ? t("One moment…") : lastModule ? t("See your results") : t("Continue to the next module")}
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
  if (refreshing) {
    return (
      <Shell>
        <div className="finish-wait flex flex-1 flex-col items-center justify-center gap-4 text-text-2">
          <WaitMountain />
          <p role="status">{t("Loading…")}</p>
        </div>
      </Shell>
    );
  }

  if (submitting) {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
          {/* THE BIG MOUNTAIN (Dec 26, the owner: "instead of that wait ... our
              mountain doing something, and that mountain should be big").
              Colour rises up the ridge to the flag while the module is closed
              and scored. Indeterminate on purpose: we do not know how long the
              server will take, and a fake progress bar that stalls at 90% is
              worse than an honest loop. */}
          <div aria-hidden="true" className="rounded-[2rem] bg-bar p-8 sm:p-10">
            <RisingMountain className="h-36 w-44 sm:h-48 sm:w-60" />
          </div>
          <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
            <h1 className="font-heading text-xl font-semibold text-text">{t("Submitting your answers")}</h1>
            <p className="max-w-xs text-base text-text-2">
              {t("This can take a moment on a slow connection. Do not close this window.")}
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
    const estimate = state.scoreEstimate;
    const correct = state.finished.reduce((sum, m) => sum + m.rawScore, 0);
    const asked = state.finished.reduce((sum, m) => sum + m.questionCount, 0);
    return (
      <Shell>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* "You finished" is a claim, and for 36 of 71 finished attempts on the
              live database it was false. The marker stands at the score: 400 is
              the edge of the forest, 1600 the summit. */}
          <ResultHeader
            title={endedEarly ? t("Attempt ended early") : t("Exam complete")}
            line={
              endedEarly
                ? t("{title} stopped before the end. Your answers were saved.", { title: state.mockTitle })
                : state.status === "expired"
                  ? t("You finished {title}. Time ran out on the final module.", { title: state.mockTitle })
                  : t("You finished {title}.", { title: state.mockTitle })
            }
            value={estimate ? String(estimate.totalMid) : t("{correct} of {total}", { correct, total: asked })}
            note={
              estimate
                ? estimate.totalLow === estimate.totalHigh
                  ? t("Estimated score")
                  : t("Estimated score, between {low} and {high}", { low: estimate.totalLow, high: estimate.totalHigh })
                : t("questions correct")
            }
            climb={
              estimate
                ? { height: (estimate.totalMid - 400) / 1200, flag: "1600" }
                : { height: state.finished.length / 4, flag: t("Finish") }
            }
          >
            {estimate && <TierChip score={estimate.totalMid} scale="total" className="mt-3" />}
          </ResultHeader>
          {/* Reaching these results must not quietly drop the fact of the
              ejection - that would be the opposite mistake. Said once, plainly,
              above the per-module rows that each carry their own label. */}
          {voidedCount > 0 && (
            <div className="mx-auto w-full max-w-5xl px-5 pt-6 sm:px-8">
              <p className="rounded-control bg-red/12 px-4 py-3 text-base text-text">
                {endedEarly
                  ? t(
                      "This attempt ended early on academic integrity. The module it ended on scores zero; the modules you finished are scored as normal."
                    )
                  : voidedCount === 1
                    ? t("One module was ended by focus mode and scores zero. Every other module is scored as normal.")
                    : t(
                        "{n} modules were ended by focus mode and score zero. Every other module is scored as normal.",
                        { n: voidedCount }
                      )}
              </p>
            </div>
          )}
          <ExamResults sessionId={state.sessionId} finished={state.finished} estimate={estimate} />
        </div>

        {/* THE BUTTON THE OWNER ASKED FOR: "once mock ends, there should
            explicitly be a button ... to be able to view their mistakes". The
            review is its own route in the normal app, not in this locked exam
            screen, and the same page Performance links to. */}
        <BottomBar className="sm:max-w-md">
          <Link
            href="/app/mocks"
            className="flex min-h-12 shrink-0 items-center rounded-control px-3 text-base text-text-2 hover:text-text"
          >
            {t("Back to mocks")}
          </Link>
          <Link href={`/app/mocks/${state.sessionId}/review`} className={`${MAIN_BUTTON} flex-1 px-4`}>
            {t("Review your answers")}
          </Link>
        </BottomBar>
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
          <h1 className="font-heading text-2xl font-semibold text-text">{t("This mock is being updated")}</h1>
          <p className="mt-1 max-w-sm text-base text-text-2">
            {t(
              "{title} was taken down for changes while you were between modules, so the next module can't start yet.",
              { title: state.mockTitle }
            )}
          </p>
          {/* The reassurance is the point. A student who has just sat a
              70-minute module needs to know instantly that it still counts -
              nothing here is lost, and the attempt resumes on republish. */}
          <p className="mt-1 max-w-sm text-base text-text-3">
            {t(
              "Nothing is lost. Every module you have already finished is saved and scored, and this attempt carries on from here as soon as the mock is back."
            )}
          </p>
          <Link href="/app/mocks" className={`mt-4 ${MAIN_BUTTON} px-6`}>
            {t("Back to mocks")}
          </Link>
        </div>
      </Shell>
    );
  }

  if (state.phase === "awaiting_start" && activeModule) {
    const label = t(SECTION_LABEL[activeModule.section].full);
    const minutes = Math.round(activeModule.timeLimitSec / 60);
    const isMathAfterBreak = activeModule.seq === 3 && activeModule.section === "math";
    return (
      <Shell>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* Four modules, one climb: the marker stands where the finished ones
              have brought the student. A short phone gets the words alone. */}
          <header className="relative isolate overflow-hidden bg-sky px-5 pt-8 pb-[18.5rem] text-center text-sky-ink [@media(max-height:46rem)]:pb-6">
            <Mountain
              climb={{ height: (activeModule.seq - 1) / 4, flag: t("Finish") }}
              className="[@media(max-height:46rem)]:hidden"
            />
            <p className="text-base font-medium text-sky-ink-2">{t("Module {n} of 4", { n: activeModule.seq })}</p>
            <h1 className="mt-1 font-heading text-2xl font-semibold">{label}</h1>
            <p className="mt-1 text-base">
              {t("{n} questions · {minutes} minutes", { n: activeModule.questionCount, minutes })}
            </p>
          </header>

          <div className="mx-auto flex max-w-md flex-col gap-3 px-5 py-6">
            {/* THE EXPLANATION THAT SURVIVES A RELOAD. The "module ended" notice
                lives in this tab's memory; this line is derived from what the
                server holds, so a student who reloads - or comes back tomorrow -
                after a voided module still learns why the last one scores 0
                before they start the next. */}
            {state.finished.at(-1)?.endedBy === "violation" && (
              <p className="rounded-control bg-red/12 px-4 py-3 text-base text-text">
                {t(
                  "Your last module was ended by focus mode and scores zero. This one starts fresh, with no interruptions counted."
                )}
              </p>
            )}
            {isMathAfterBreak && <BreakCard sessionId={state.sessionId} />}
            <p className="text-base text-text-2">
              {t("The clock starts when you press Start and does not pause. Take your break before you press it.")}
            </p>
            {/* Says the grace out loud on purpose. A student who does not know
                a quick interruption is forgiven will sit through a ringing
                phone rather than risk the module - and a rule nobody is told
                about cannot deter anything, which is the only thing this rule
                is for. */}
            <p className="text-base text-text-2">
              {t(
                "Focus mode is mandatory for this module. Leaving the exam window - another tab, another app, or exiting fullscreen - counts as an interruption, and three of them end this module at a score of zero; the rest of the exam carries on. A quick interruption is fine: if you are back within a few seconds, nothing is counted."
              )}
            </p>
            {startError && (
              <p role="alert" className="rounded-control bg-red/12 px-4 py-3 text-base text-red">
                {t(startError)}
              </p>
            )}
          </div>
        </div>

        <BottomBar className="sm:max-w-md">
          <Link
            href="/app/mocks"
            className="flex min-h-12 shrink-0 items-center rounded-control px-3 text-base text-text-2 hover:text-text"
          >
            {t("Leave for now")}
          </Link>
          <button
            type="button"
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
            className={`${MAIN_BUTTON} flex-1 px-4`}
          >
            {busy ? t("Starting…") : isMathAfterBreak ? t("Start Math") : t("Start module")}
          </button>
        </BottomBar>
      </Shell>
    );
  }

  if (!activeModule || !current) {
    return (
      <Shell>
        <div className="finish-wait flex flex-1 flex-col items-center justify-center gap-4 text-text-2">
          <WaitMountain />
          <p role="status">{t("Loading…")}</p>
        </div>
      </Shell>
    );
  }

  const answered = answers.get(current.id);
  const answeredCount = questions.filter((q) => answers.get(q.id)?.choice).length;
  const section = SECTION_LABEL[activeModule.section];
  const mathTools = activeModule.section === "math";
  const isLast = index === questions.length - 1;
  const placesWhere = (test: (answer: AnswerState | undefined) => boolean) =>
    new Set(questions.flatMap((q, i) => (test(answers.get(q.id)) ? [i] : [])));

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
      data-paper="page"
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
        {view === "review"
          ? t("Check your work")
          : t("Question {n} of {total}", { n: index + 1, total: questions.length })}
      </h1>
      {/* THE STRIP: which module, how long is left, and the Math tools. The same
          one practice stands on. On a phone the two lines of the label give way,
          never the tools and never the clock - see QuestionBar for why. */}
      <QuestionBar
        start={
          <div className="min-w-0 pl-2 max-[359px]:pl-1 sm:pl-0">
            <p className="truncate text-base text-text">
              <span className="sm:hidden">{t(section.short)}</span>
              <span className="hidden sm:inline">{t(section.full)}</span>
            </p>
            <p className="truncate text-note text-text-2">{t("Module {n} of 4", { n: activeModule.seq })}</p>
          </div>
        }
        clock={
          // ALWAYS MOUNTED, even when the student has hidden the timer. Countdown
          // owns the only watch in the browser for the end of the module, so
          // swapping it for the button that shows the time meant that hiding the
          // clock stopped the module from being handed in at zero. A student who
          // finds the countdown stressful is the one least likely to be watching it.
          //
          // The server closes the module either way, but the screen would only
          // hear of it at the next 60-second check.
          //
          // Remounted whenever the server hands back a new expiry, which is how
          // the countdown re-anchors after a refresh, a resync or a new module.
          <Countdown
            key={state.expiresAtMs ?? "none"}
            anchorKey={`${state.sessionId}:${state.module?.seq ?? ""}:${state.expiresAtMs}:${state.serverNowMs}`}
            remainingAtLoadMs={remainingAtLoadMs}
            visible={timerVisible}
            onHide={() => setTimerVisible(false)}
            onShow={() => setTimerVisible(true)}
            onExpire={handInAtZero}
            onLastMinutes={() => setFiveMinuteAlert(true)}
          />
        }
        end={
          <>
            {mathTools && (
              <>
                <BarButton
                  active={calculatorOpen}
                  onClick={() => {
                    setCalculatorOpen((v) => !v);
                    // Unconditional, and safe to be: the only way to reach this
                    // handler while the calculator is unmounted is to be opening it.
                    setCalculatorMounted(true);
                  }}
                  // A finger on the button is a student who wants the
                  // calculator, so this skips the slow-connection check the
                  // idle warm-up makes.
                  onIntent={prefetchDesmosNow}
                  label={t("Calculator")}
                  shortLabel={t("Calc")}
                  icon={<CalculatorIcon className="h-5 w-5" />}
                />
                <BarButton
                  active={referenceOpen}
                  onClick={() => setReferenceOpen((v) => !v)}
                  label={t("Reference")}
                  icon={<ReferenceIcon className="h-5 w-5" />}
                />
              </>
            )}
            <div className="flex shrink-0 flex-col items-center">
              {/* Always, where practice shows it only in focus mode: this screen
                  is only ever reached while a module is running, and focus mode
                  has no off in here. */}
              <BatteryIndicator />
              <MoreMenu
                hideFocusModeToggle
                onDirections={() => setDirectionsOpen(true)}
                lineReader={{ on: lineReaderOn, onToggle: () => setLineReaderOn((v) => !v) }}
                onBugReport={() => setBugOpen(true)}
                onContinueLater={() => openLeavePrompt("later")}
                onCloseMock={() => openLeavePrompt("close")}
              />
            </div>
          </>
        }
      >
        {/* Checking the work stands at the flag. */}
        <RidgeLine done={view === "review" ? questions.length : index} total={questions.length} />
      </QuestionBar>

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
          this wrapper a height. z-20 puts it over the question and under every
          dialog on this screen.
          The highlight notice shares the slot, stacked under the save bar in
          one absolutely positioned column so the two can never cover each
          other - they tend to arrive together, because the dropped
          connection that fails a highlight also queues the answers. Not a
          toast at the foot of the screen, the way past papers show it: down
          there it would sit on Back and Next for as long as it stayed up.
          Up here it lies over the top of the question column - on a Math
          question, the header with Mark for Review - which is why it clears
          itself after SAVE_NOTICE_MS instead of waiting to be dismissed. */}
      <div className="relative z-20 h-0 shrink-0">
        <div className="absolute inset-x-0 top-0 flex flex-col">
          <SaveIndicator
            handInFailing={handInFailing}
            pendingCount={status.pendingCount}
            online={status.online}
            lastError={status.lastError}
          />
          {fiveMinuteAlert && (
            <div role="alert" className="flex items-center gap-2 border-b border-divider bg-surface py-0.5 pl-4 pr-1">
              <p className="min-w-0 flex-1 text-sm font-medium text-red">{t("5 minutes left in this module.")}</p>
              <button
                type="button"
                onClick={() => setFiveMinuteAlert(false)}
                aria-label={t("Close the time alert")}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control px-3 text-sm font-medium text-text-2 hover:text-text"
              >
                {t("Close")}
              </button>
            </div>
          )}
          {shownSaveNotice && (
            <div
              role="alert"
              className="flex items-center gap-2 border-b border-divider bg-surface py-0.5 pl-4 pr-1"
            >
              <p className="min-w-0 flex-1 text-sm text-red">{t(shownSaveNotice)}</p>
              {/* Named for what it closes, like this screen's other close
                  buttons ("Close the question navigator", the calculator's
                  and reference sheet's panels): a bare "Close" in a screen
                  reader's list of buttons does not say which. The visible
                  word starts the name, so voice control still finds it. */}
              <button
                type="button"
                onClick={() => setSaveNotice(null)}
                aria-label={t("Close the highlight notice")}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control px-3 text-sm font-medium text-text-2 hover:text-text"
              >
                {t("Close")}
              </button>
            </div>
          )}
        </div>
      </div>

      {lineReaderOn && <LineReader onClose={() => setLineReaderOn(false)} />}
      {directionsOpen && (
        <DirectionsDialog section={activeModule.section} onClose={() => setDirectionsOpen(false)} />
      )}

      {/* THE PAGE. The calculator and the reference sheet live inside it, so
          neither can cover the clock or the buttons. question-page is what the
          watermark stands on. */}
      <div ref={pageRef} className="question-page relative flex min-h-0 flex-1">
        <div
          className={`flex min-h-0 min-w-0 flex-1 flex-col ${
            mathTools && calculatorOpen && calculatorDocked ? CALCULATOR_ROOM : ""
          }`}
        >
          {view === "review" ? (
            <CheckYourWork
              questions={questions}
              answers={answers}
              answeredCount={answeredCount}
              onGoTo={goTo}
            />
          ) : (
            // The shared renderer. revealAnswer is null: in an exam the browser
            // is never told which choice is correct. renderHtml and notesPanel
            // add highlighting and notes on top without touching that.
            <QuestionBody
              question={current}
              selectedChoice={current.questionType === "mcq" ? (answered?.choice ?? null) : null}
              sprValue={current.questionType === "spr" ? (answered?.choice ?? "") : ""}
              sprNumbersOnly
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
                  crossOutAvailable={current.questionType !== "spr"}
                  onReport={() => setBugOpen(true)}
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
                  onSave={(request, openNote) => handleSaveHighlight(block, request, openNote)}
                  onRestyle={(id, colour, underline) => handleRestyleAnnotation(id, colour, underline)}
                  onRemove={(id) => handleRemoveAnnotation(id)}
                  onOpenNote={(id) => focusNote(id)}
                />
              )}
              notesPanel={
                <NotesPanel
                  annotations={annotations}
                  focusId={noteFocus?.id ?? null}
                  focusKey={noteFocus?.nonce ?? 0}
                  onChangeNote={(id, note) => handleSaveNote(id, note)}
                  onRemoveNote={(id) => {
                    handleSaveNote(id, "");
                    setNoteFocus((prev) => (prev?.id === id ? null : prev));
                  }}
                  renamedIds={renamedAnnotationIds}
                />
              }
            />
          )}
        </div>
        {/* Rendered inside the surface, never through a portal to <body>: in
            focus mode the surface is the fullscreen element, and anything
            outside it would simply not be painted. */}
        {/* Closed is hidden, not removed, and `invisible` rather than `hidden`.
            Under display:none the panel's box collapses to 0x0, Desmos tears
            its drawing down, and reopening shows an EMPTY calculator until it
            is rebuilt. Under visibility:hidden the box keeps its size and the
            graph is there the instant it is shown, while a closed calculator
            still cannot be seen, tapped or focused. `contents` keeps the
            wrapper from being a box of its own in the row above. */}
        {mathTools && calculatorMounted && (
          <div className={calculatorOpen ? "contents" : "contents invisible"}>
            <DesmosCalculator
              onClose={() => setCalculatorOpen(false)}
              boundsRef={pageRef}
              docked={calculatorDocked}
              onDockedChange={setCalculatorDocked}
            />
          </div>
        )}
        {mathTools && referenceOpen && (
          <ReferenceSheet onClose={() => setReferenceOpen(false)} boundsRef={pageRef} />
        )}
      </div>

      {view === "review" ? (
        <BottomBar
          notice={
            submitProblem && (
              <p role="alert" className="mx-auto max-w-[47rem] px-4 pt-3 text-base text-red">
                {submitProblem.kind === "held"
                  ? `${t(unsentAnswersLine(submitProblem.unsent))} ${t("Check your connection and press Submit module again.")}`
                  : submitProblem.unsent > 0
                    ? `${t("Couldn't submit.")} ${t(unsentAnswersLine(submitProblem.unsent))} ${t("Check your connection and press Submit module again.")}`
                    : t("Couldn't submit. Your answers are saved. Check your connection and press Submit module again.")}
              </p>
            )
          }
        >
          <button
            type="button"
            onClick={() => setView("question")}
            className={`${BACK_BUTTON} px-4`}
          >
            {t("Back to questions")}
          </button>
          <button type="button" onClick={() => void finishModule(false)} disabled={busy} className={`${MAIN_BUTTON} px-6`}>
            {busy ? t("Submitting…") : t("Submit module")}
          </button>
        </BottomBar>
      ) : (
        <ExamActionBar
          onPrevious={() => goTo(index - 1)}
          previousDisabled={index === 0}
          onNext={() => (isLast ? setView("review") : goTo(index + 1))}
          nextLabel={isLast ? "Review" : "Next"}
          positionLabel={t("{n} of {total}", { n: index + 1, total: questions.length })}
          // A TOGGLE, not an opener: aria-expanded on this button is a promise
          // that the same press closes what it opened.
          onOpenNavigator={() => setNavOpen((open) => !open)}
          navigatorOpen={navOpen}
        />
      )}

      {navOpen && (
        <QuestionNavigator
          total={questions.length}
          currentIndex={index}
          answeredIndexes={placesWhere((answer) => Boolean(answer?.choice))}
          markedIndexes={placesWhere((answer) => answer?.marked === true)}
          // Picking a question closes this and changes the index in one step,
          // and the effect above then moves the focus to the new question.
          onPick={goTo}
          onClose={() => setNavOpen(false)}
        >
          <button
            type="button"
            onClick={() => {
              setNavOpen(false);
              setView("review");
            }}
            className="mt-4 min-h-12 w-full rounded-control border border-input-border text-base text-text hover:bg-lift"
          >
            {t("Review and submit")}
          </button>
        </QuestionNavigator>
      )}

      {/* No file picker while a module is live - see allowAttachment. Between
          modules and on the results screen nothing is being timed, so a
          screenshot can be attached as normal. */}
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} allowAttachment={state.phase !== "live"} />

      {/* Sits below the strike overlay's z-[70] on purpose: if a third
          interruption lands while this dialog is open, the module is over and
          that message has to be the one on screen.
          It stays up after Leave is pressed, disabled and saying what it is
          waiting for, until the next page replaces this screen - see
          `leaving`. Cancel (and Escape, which useDialog maps to it) does
          nothing by then: the student is already on the way out, and the
          strike detector is already off for it. */}
      {leavePrompt && (
        <LeaveExamDialog
          kind={leavePrompt}
          leaving={leaving}
          saving={status.pendingCount > 0}
          unsent={unsentOnLeave}
          onCancel={() => {
            if (leaving) return;
            setLeavePrompt(null);
            setUnsentOnLeave(0);
          }}
          onConfirm={() => {
            void leaveExam(leaveDestination(leavePrompt), unsentOnLeave > 0);
          }}
        />
      )}

      {/* Last child on purpose: within this container's own stacking context
          (fixed + z-50), later DOM order plus a higher z-index wins over
          every sibling above - the calculator/reference panels (z-30), the
          navigator (z-10) and the bug report modal (z-50, but earlier) all
          end up underneath this. Strikes 1 and 2 only; the 3rd swaps the
          entire screen to the academic-integrity return above instead. */}
      {/* Under the strike warning (z-70), over everything else: the exam is not
          worked outside full screen, and this is the one button that goes back.
          Never shown where full screen was not lost, so a device without the
          Fullscreen API never sees it. */}
      {fullscreenPrompt && state.phase === "live" && !terminated && (
        <FullscreenReturnOverlay onReturn={returnToFullscreen} />
      )}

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
//
// After Leave is pressed it stays on screen with both buttons disabled, until
// the next page replaces it. It used to close on the tap and leave the student
// looking at an unchanged exam while the save queue drained and the next page
// loaded - a button that seemed not to have worked. The label says which wait
// it is: answers still on their way, or only the page.
function LeaveExamDialog({
  kind,
  leaving,
  saving,
  unsent,
  onCancel,
  onConfirm,
}: {
  kind: "later" | "close";
  leaving: boolean;
  saving: boolean;
  // Answers still waiting after Leave tried to send them. Above 0, the dialog
  // says so and its first button leaves anyway.
  unsent: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const later = kind === "later";
  const pendingLabel = saving ? t("Saving your answers…") : t("Leaving…");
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
      data-theme="dark"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-canvas px-6 text-center text-text"
    >
      {/* The button's own label changes too, but a disabled button loses
          focus and a screen reader would hear nothing; this says it. */}
      <p className="sr-only" role="status">
        {leaving ? pendingLabel : ""}
      </p>
      <p id="leave-exam-heading" className="font-heading text-xl font-semibold text-text">
        {later ? t("Continue later?") : t("Close the mock?")}
      </p>
      <p id="leave-exam-detail" className="max-w-sm text-base text-text-2">
        {unsent > 0
          ? `${t(unsentAnswersLine(unsent))} ${
              unsent === 1
                ? t("It is sent only if you open this exam again on this phone before the module's time runs out.")
                : t("They are sent only if you open this exam again on this phone before the module's time runs out.")
            }`
          : saving
            ? t("Your last answers are still being sent. Leave sends them first.")
            : t("Your answers are saved.")}{" "}
        {t(
          "This attempt stays open - it will say Resume on the mock list and reopen on your first unanswered question."
        )}
      </p>
      <p id="leave-exam-warning" className="max-w-sm text-base text-red">
        {t(
          "This module's clock keeps running while you are away. It does not pause. If it runs out before you come back, the module is closed and scored as it stands."
        )}
      </p>
      {/* Stacked, not side by side: at 375px two buttons in a row leave no room
          for labels this long. Staying is the yellow one, because the other
          costs exam time. */}
      <div className="mt-2 flex w-full max-w-xs flex-col gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={leaving}
          className="flex min-h-12 items-center justify-center rounded-control border border-input-border px-6 text-base text-text hover:bg-surface disabled:opacity-60"
        >
          {leaving
            ? pendingLabel
            : unsent > 0
              ? t("Leave anyway")
              : later
                ? t("Leave and continue later")
                : t("Close the mock")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={leaving}
          // Focus opens here, not on the button above it. The dialog reads
          // top-down as it looks, but a student who opened this by accident
          // and hits Enter stays in the exam instead of leaving it.
          data-dialog-autofocus
          className={`${MAIN_BUTTON} px-6`}
        >
          {t("Stay in the exam")}
        </button>
      </div>
    </div>
  );
}

// Shown the moment full screen is dropped while the exam is on screen (Esc, a
// Back gesture, or a phone dropping it on the way back from another app). The
// start card promises that coming back within a few seconds counts for
// nothing; this is the way back that promise needs. One big button.
function FullscreenReturnOverlay({ onReturn }: { onReturn: () => void }) {
  const t = useT();
  const { ref, dialogProps } = useDialog({
    open: true,
    onClose: onReturn,
    labelledBy: "fullscreen-return-heading",
    describedBy: "fullscreen-return-detail",
    role: "alertdialog",
  });
  return (
    <div
      ref={ref}
      {...dialogProps}
      data-theme="dark"
      className="fixed inset-0 z-[65] flex flex-col items-center justify-center gap-3 bg-bar px-6 text-center text-text"
    >
      <p id="fullscreen-return-heading" className="font-heading text-xl font-semibold text-text">
        {t("You left full screen.")}
      </p>
      <p id="fullscreen-return-detail" className="max-w-sm text-base text-text-2">
        {t(
          "Go back within a few seconds and nothing is counted. Your answers are as you left them, and the clock keeps running."
        )}
      </p>
      <button type="button" onClick={onReturn} data-dialog-autofocus className={`mt-2 ${MAIN_BUTTON} min-h-14 px-8`}>
        {t("Go back to full screen")}
      </button>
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
  const t = useT();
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
      data-theme="dark"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-bar px-6 text-center text-text"
    >
      <p className="font-heading text-3xl font-semibold text-red" aria-hidden="true">
        !!!
      </p>
      <p id="strike-warning-heading" className="font-heading text-xl font-semibold text-text">
        {t("Please stay focused until your time ends.")}
      </p>
      <p id="strike-warning-detail" className="max-w-sm text-base text-text-2">
        {t(
          "You left the exam. This is warning {n} of 2 - one more interruption ends this module immediately, and it will score zero.",
          { n: strikeCount }
        )}
      </p>
      <button
        type="button"
        onClick={onContinue}
        className={`mt-2 ${MAIN_BUTTON} px-6`}
      >
        {t("Continue")}
      </button>
    </div>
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
// countdown), and takes even that back for the last five minutes.
function Countdown({
  anchorKey,
  remainingAtLoadMs,
  visible,
  onHide,
  onShow,
  onExpire,
  onLastMinutes,
}: {
  // Names the server read remainingAtLoadMs comes from. Time is measured from
  // the first moment this page saw that read (examClockAnchors), so mounting
  // the countdown again does not give back time that has passed.
  anchorKey: string;
  remainingAtLoadMs: number | null;
  // Whether the student wants the clock DRAWN. Never whether to RUN it: the
  // expiry watch below runs either way, which is the whole point of this prop
  // existing rather than the caller swapping this component out for a button.
  // In the last five minutes the clock is drawn whatever this says.
  visible: boolean;
  onHide: () => void;
  onShow: () => void;
  onExpire: () => void;
  /** Bluebook's alert: called once, when the last five minutes start while the module is open. */
  onLastMinutes?: () => void;
}) {
  const t = useT();
  const [elapsedMs, setElapsedMs] = useState(() => examClockAnchors.elapsedSince(anchorKey));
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
  // THE LAST FIVE MINUTES, ONCE THEY HAVE STARTED, STAY STARTED. The server
  // check runs once a minute from the start of the module, so it lands on this
  // very mark, and its answer is as old as the connection is slow: 5:00 is
  // often followed by 5:01. Read off the number alone, a hidden clock would
  // come, go and come again, and the words below would be said twice. The next
  // module mounts a new Countdown.
  const [lastMinutes, setLastMinutes] = useState(
    remainingAtLoadMs !== null && !clockMayBeHidden(remainingAtLoadMs / 1000)
  );
  const firedRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  // Only a crossing is announced: a module opened with under five minutes
  // left already shows the red clock, and Bluebook says nothing then either.
  const startedInLastMinutes = useRef(lastMinutes);
  const onLastMinutesRef = useRef(onLastMinutes);
  useEffect(() => {
    onLastMinutesRef.current = onLastMinutes;
  }, [onLastMinutes]);
  useEffect(() => {
    if (lastMinutes && !startedInLastMinutes.current) onLastMinutesRef.current?.();
  }, [lastMinutes]);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (remainingAtLoadMs === null) return;
    const startedAt = examClockAnchors.firstSeenAt(anchorKey);
    // Four ticks a second so the displayed second never visibly stutters. A
    // background tab throttles this, but each tick recomputes from true elapsed
    // time rather than incrementing, so it snaps straight to the right value
    // on return instead of resuming from where it froze.
    const timer = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      setElapsedMs(elapsed);
      if (!clockMayBeHidden((remainingAtLoadMs - elapsed) / 1000)) setLastMinutes(true);
      if (!firedRef.current && remainingAtLoadMs - elapsed <= 0) {
        firedRef.current = true;
        onExpireRef.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [remainingAtLoadMs, anchorKey]);

  if (remainingAtLoadMs === null) return null;
  const time = formatClock(Math.max(0, remainingAtLoadMs - elapsedMs));

  return (
    <>
      {/* Said once. The region is here, empty, from the start of the module:
          one that arrives together with its words is mostly not read out. The
          words are true until the end, so nobody finds an old number in it. */}
      <p role="status" className="sr-only">
        {lastMinutes ? t("The last five minutes of this module have started.") : ""}
      </p>
      {lastMinutes ? (
        <LastMinutesClock time={time} label={t("{time} remaining", { time })} />
      ) : visible ? (
        <ClockButton
          time={time}
          note={t("Hide")}
          // The name says what a press does, and the time after it. The control
          // was once announced as a timer, which gave no hint it could be pressed.
          label={t("Hide the timer, {time} remaining", { time })}
          onClick={onHide}
        />
      ) : (
        // Hidden: draw the way back, but the interval above keeps running and
        // will still fire onExpire at zero.
        <ShowClockButton onClick={onShow} />
      )}
    </>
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
// Ten seconds, not 1.5 (Dec 26 audit, F-076): on a slow connection the strip
// came and went over the first line of the passage while the student read.
// A save that is still going after ten seconds is worth a word.
const SAVE_GRACE_MS = 10_000;

// Silent while everything is saved, which is almost always. It only speaks up
// when there is something the student needs to know.
//
// ABSOLUTELY POSITIONED - by its call site, which puts it at the top of an
// absolute column inside a zero-height slot (the highlight notice stacks under
// it there). Nothing in here may ever occupy a row of the exam column again -
// that is what made picking an answer shove the whole question down and pull
// it back up. So it renders plain blocks, and never takes itself out of that
// column: a bar that was absolute on its own would sit on top of the notice.
function SaveIndicator({
  handInFailing,
  pendingCount,
  online,
  lastError,
}: {
  // Time is up and the hand-in has not reached the server yet; it is being
  // tried again by itself. Said here so it shows on the question screen too.
  handInFailing: boolean;
  pendingCount: number;
  online: boolean;
  lastError: "network" | "module_closed" | null;
}) {
  const t = useT();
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

  if (handInFailing) {
    return (
      <div className="border-b border-divider bg-surface px-4 py-2 text-sm text-red" role="alert">
        {t("Time is up. This module has not reached us yet, and we keep trying. Stay on this page.")}
      </div>
    );
  }
  if (lastError === "module_closed") {
    return (
      <div className="border-b border-divider bg-surface px-4 py-2 text-sm text-red" role="status">
        {t("An answer reached us after this module had closed, so it was not counted.")}
      </div>
    );
  }
  if (!pending) return null;
  // A save that is online and still inside its grace period is not news.
  if (online && !stuck) return null;
  return (
    <div className="border-b border-divider bg-surface px-4 py-2 text-sm text-text-2" role="status">
      {online
        ? pendingCount === 1
          ? t("Still saving 1 answer. You can keep working.")
          : t("Still saving {n} answers. You can keep working.", { n: pendingCount })
        : pendingCount === 1
          ? t("Offline. 1 answer saved on this device and will be sent when you reconnect.")
          : t("Offline. {n} answers saved on this device and will be sent when you reconnect.", { n: pendingCount })}
    </div>
  );
}

// The last look before a module is handed in: every question, in the tiles of
// the question list. No tile is the current one, because this page is not on a
// question. Its buttons are in the strip under it.
function CheckYourWork({
  questions,
  answers,
  answeredCount,
  onGoTo,
}: {
  questions: { id: string }[];
  answers: Map<string, AnswerState>;
  answeredCount: number;
  onGoTo: (index: number) => void;
}) {
  const t = useT();
  const unanswered = questions.length - answeredCount;
  const markedCount = questions.filter((q) => answers.get(q.id)?.marked).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-[45rem] px-5 py-7">
        <p className="font-heading text-xl font-semibold text-text">{t("Check your work")}</p>
        <p className="mt-1 text-base text-text-2">
          {t("{n} of {total} answered", { n: answeredCount, total: questions.length })}
          {unanswered > 0 && ` · ${t("{n} left blank", { n: unanswered })}`}
          {markedCount > 0 && ` · ${t("{n} marked for review", { n: markedCount })}`}
        </p>

        <div className="mt-6 grid grid-cols-5 gap-2 min-[360px]:grid-cols-6 sm:grid-cols-9">
          {questions.map((q, i) => {
            const answer = answers.get(q.id);
            return (
              <QuestionTile
                key={q.id}
                number={i + 1}
                answered={Boolean(answer?.choice)}
                marked={answer?.marked}
                onPick={() => onGoTo(i)}
              />
            );
          })}
        </div>
        <div className="mt-6">
          <TileKey />
        </div>

        <p className="mt-7 text-base text-text-2">
          {t("Submitting ends this module. You cannot come back to it.")}
        </p>
        {/* Bluebook's own note on its practice tests, said the same way. */}
        <p className="mt-2 text-base text-text-2">
          {t("On test day, you cannot move on to the next module until its time is up. Here you can submit when you are ready.")}
        </p>
      </div>
    </div>
  );
}

// A SHORT WAIT INSIDE THE EXAM (Jan 2 2027). It was the bare word "Loading..."
// in the middle of the screen. Now the small rising mountain over the same
// word, and only after a quarter of a second (.finish-wait on the box around
// it, off for reduced motion): a quick load shows nothing at all, a slow one
// shows something calm and clearly SAT TOP's, never a word alone.
function WaitMountain() {
  return (
    <div aria-hidden="true" className="rounded-[1.5rem] bg-bar p-5">
      <RisingMountain className="h-16 w-20" />
    </div>
  );
}

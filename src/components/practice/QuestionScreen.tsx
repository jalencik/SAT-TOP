"use client";

import { FinishingOverlay } from "@/components/practice/FinishingOverlay";
import { FinishCheck } from "@/components/practice/FinishCheck";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  getQuestionBundle,
  submitAnswer,
  savePick,
  setMarkedForReview,
  setSaved,
  getCommunityStats,
  advanceSessionIndex,
  toggleSessionEliminated,
  finishSession,
  getMarkedQuestionIds,
  type QuestionData,
  type AttemptState,
  type CommunityChoiceStat,
  type QuestionBundle,
} from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { isAnswerCorrect } from "@/lib/answer-check";
import type { DrawnSolution } from "@/lib/book-text";
import { recordCheckpoint } from "@/lib/performance";
import { ExamTopBar } from "@/components/practice/ExamTopBar";
import { RidgeLine } from "@/components/climb/RidgeLine";
import { lockAppChrome } from "@/components/app/AppShellClient";
import { DesmosCalculator, CALCULATOR_ROOM } from "@/components/practice/DesmosCalculator";
import { ReferenceSheet } from "@/components/practice/ReferenceSheet";
import { useFocusMode } from "@/components/practice/useFocusMode";
import { QuestionNavigator } from "@/components/practice/QuestionNavigator";
import { BugReportModal } from "@/components/app/BugReportModal";
import { AddVocabWordModal } from "@/components/practice/AddVocabWordModal";
import { QuestionBody, CHOICE_KEYS } from "@/components/practice/QuestionBody";
import { QuestionHeaderBar } from "@/components/practice/QuestionHeaderBar";
import { ExamActionBar } from "@/components/practice/ExamActionBar";
import { ClimberFigure } from "@/components/climb/ClimberFigure";
import { SessionSummary, type SessionResult } from "@/components/practice/SessionSummary";
import { QuestionMetaLine, TimingChip } from "@/components/practice/QuestionChips";
import {
  type PracticeClock,
  usePracticeClock,
  useQuestionSeconds,
} from "@/components/practice/practice-clock";
import { allotmentSeconds, TIMING_MODES, type TimingMode } from "@/lib/practice-timing";
import { AnnotatableHtml, type HighlightRequest } from "@/components/practice/AnnotatableHtml";
import { NotesPanel } from "@/components/practice/NotesPanel";
import { useT } from "@/lib/i18n/client";
import { ExplanationPanel } from "@/components/practice/ExplanationPanel";
import {
  saveHighlight,
  setAnnotationStyle,
  setAnnotationNote,
  removeAnnotation,
  type Annotation,
  type AnnotationTarget,
  type AnnotationColour,
  type AnnotationUnderline,
} from "@/lib/annotations";

// One shared frozen empty array, so "this question has no highlights yet" is
// the same identity on every render. A fresh [] would be a new identity each
// time and would repaint AnnotatableHtml's DOM on every timer tick.
const NO_ANNOTATIONS: Annotation[] = [];

// The empty starting point of the pending -> stored highlight id pairs
// NotesPanel is handed, shared for the same reason: the prop keeps one
// identity until a mark is first saved, and resetting it on a question that
// saved none changes nothing.
const NO_RENAMES: ReadonlyMap<string, string> = new Map();

// How long one question fetch may hang before this screen calls it dead.
// A server action carries no timeout of its own, so a request that never
// settles - a connection dropped mid-flight on a phone changing cell tower -
// left this screen on "Loading…" with nothing on it but that word, forever.
// 15s is far longer than a real question read on a slow mobile connection and
// short enough to catch a stuck one while the student is still looking at it.
const QUESTION_LOAD_TIMEOUT_MS = 15_000;

// How close together two moves have to be to count as one tap made twice.
//
// Cheap touch screens register a double tap on Next all the time. While every
// move unmounted the whole screen, the second tap landed on a bare "Loading…"
// with no buttons on it and did nothing. Now the surface stays put - Previous
// and Next are still under the thumb - so the second tap would land on Next
// again and silently skip a question the student never saw. 250ms is well
// inside a double tap and well outside a deliberate second press: nobody reads
// a question and decides to move on again in a quarter of a second.
const DOUBLE_TAP_MS = 250;

// A highlight that has been DRAWN but whose row the server has not stored yet
// carries an id this screen made up. The prefix is what keeps such an id from
// ever being sent back as though it were a real one: Postgres rejects
// "pending-3" in a uuid column, and in saveHighlight's replaceIds it would do
// so AFTER the new row was written - so the screen would roll back a
// highlight that had actually saved. See handleSaveHighlight and storedIdOf.
// Same prefix as PastPaperRunner's, for the same reason.
const PENDING_PREFIX = "pending-";
function isPendingAnnotationId(id: string): boolean {
  return id.startsWith(PENDING_PREFIX);
}

// A question held back because it is on the mock exam the student is sitting.
// loadBundle turns the server's { locked: true } into this, so everything that
// waits for a question goes on treating "no question came" one way, and only
// the card on screen says which reason it was.
class HeldForMock extends Error {}

// Opening questions this browser tab has already started a screen from.
//
// The practice pages read the run's first question on the server and hand it
// in as initialBundle, so the question is in the HTML instead of one more
// round trip after hydration (see the seed at the top of QuestionScreen). That
// bundle is a snapshot of the attempt AS IT WAS WHEN THE PAGE RENDERED - and
// Next 16 keeps the page's payload for the browser's Back and Forward buttons
// (segment-cache/bfcache.js) and restores it with no staleness check at all.
// So a student who answered the opening question, left for the dashboard and
// pressed Back would get a fresh mount handed the very same object, and see
// their answered question as unanswered.
//
// Recorded by identity: a restore hands back the same decoded object, while
// every real render - Start, Continue, Resume, a refresh - delivers a new one.
// A seed already used is refused, and that mount asks the server instead, the
// way every mount did before seeding existed. A WeakSet, so a finished run's
// bundle is not held in memory for the life of the tab. Module-level because
// the whole point is to outlive the component; on the server it is never
// written (effects do not run there), so it cannot leak between requests.
const usedOpeningBundles = new WeakSet<QuestionBundle>();

// EVERY PICTURE FOUND IN A QUESTION'S HTML.
//
// The bank holds exactly two <img> shapes and nothing else - counted
// 2026-09-10 over questions/questions.db, across stimulus, stem, choices and
// rationale:
//
//   4,053  <img align= role= class="math-img" src= alt=>   formula glyphs
//     110  <img src= alt= width= height=>                  real figures
//
// `src` is the FOURTH attribute in the first shape, which is why this cannot
// be anchored on `<img src=`: doing that would find the 110 graphs and miss
// all 4,053 formulas. `\bsrc` rather than `src` so a <source> or the word in
// a sentence is not mistaken for one, and `[^>]*?` so a match can never run
// past the end of its own tag. tests/next-question-figures.test.ts lifts this
// literal out of the file and runs it against both shapes.
const FIGURE_SRC = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi;

// The most pictures this screen will warm for one question.
//
// The worst question in the bank carries 10 <img>s (median 1, p90 3), so this
// ceiling never bites today. It is here so that a bad import - one question
// that somehow acquires fifty formula glyphs - cannot turn a single Next press
// into fifty speculative requests on a phone paying for every byte.
const MAX_WARMED_FIGURES = 12;

// The URLs QuestionBody will paint the moment the next question arrives.
//
// Stimulus, stem and answer choices - the three fields that are on screen at
// the top of a question. rationaleHtml is deliberately absent: the explanation
// panel loads collapsed (setExplanationExpanded(false) on every load), so a
// rationale figure is bytes for something the student has not opened and may
// never open.
//
// A data: URI is skipped because it is not a network resource at all -
// scripts/import-questions.ts leaves the original data-URI in place whenever a
// storage upload failed, and those bytes are already sitting in the payload we
// are reading them out of.
function figureSources(question: QuestionData): string[] {
  const html = [
    question.stimulusHtml ?? "",
    question.stemHtml,
    ...(question.choices ?? []).map((choice) => choice.html),
  ].join("");
  const urls: string[] = [];
  for (const match of html.matchAll(FIGURE_SRC)) {
    const src = match[1].replace(/&amp;/g, "&");
    if (!/^https?:/i.test(src)) continue;
    // The same picture can appear in the stem and in an answer choice, and
    // the import gives each copy its own object only when it is a separate
    // upload - one request per distinct URL either way.
    if (urls.includes(src)) continue;
    urls.push(src);
    if (urls.length === MAX_WARMED_FIGURES) break;
  }
  return urls;
}

// Whether this connection is one we may spend speculative bytes on.
//
// These students are on cheap Android phones on Uzbek mobile data that they
// pay for by the megabyte, and a warmed figure for a question they never reach
// is money taken from them for nothing. Two signals say plainly that they do
// not want that trade, and both are honoured:
//
//   saveData        the student turned Data Saver on. An explicit instruction.
//   effectiveType   'slow-2g' or '2g'. On a link that slow the prefetch stops
//                   being free - it competes with the question in front of
//                   them for the only bandwidth there is.
//
// FEATURE-DETECTED, AND ABSENCE MEANS GO AHEAD. navigator.connection is a
// Chromium API; Safari and Firefox do not ship it. Reading "no connection
// object" as "assume the worst" would switch this off for every iPhone in
// Tashkent because of an API their browser never had.
//
// This gate covers the PICTURES only. The bundle prefetch below it is
// untouched and still runs: it is a few kilobytes of text for the question the
// student is about to open, it is what makes Next paint instantly, and turning
// it off on 2g would make Next slowest for exactly the students on the worst
// connections.
function mayWarmFigures(): boolean {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  if (!connection) return true;
  if (connection.saveData) return false;
  return connection.effectiveType !== "slow-2g" && connection.effectiveType !== "2g";
}

// Describes the student's place in a run of practice sessions. Optional: the
// Saved and Mistakes lists render this same screen over a fixed set of
// questions, where "the next session" means nothing, and they simply omit it.
export type PracticeSessionMeta = {
  // Identifies the practice_sessions row this run is backed by, so position,
  // cross-outs and the clock get written back to the same place they were
  // read from. Only meaningful together with `section` below - both are
  // absent exactly when the rest of this type is, for the same reason.
  id: string;
  section: Section;
  number: number;
  continueHref: string | null;
  // True for Endless sessions. Endless used to skip the summary screen
  // entirely and roll straight into the next batch - the owner asked to
  // reverse that: every batch of ENDLESS_BATCH questions now stops at the
  // same SessionSummary a 10/25/50 session shows (see handleAdvance below),
  // and, unlike those, also writes the batch to practice_checkpoints first
  // so it is still there later on the Performance page.
  isEndless: boolean;
  reusingAnswered: boolean;
  remainingUnseen: number;
  // Whether what remains in the pool is genuinely unseen, or just "more that
  // match this filter" - a status filter's pool is entirely answered questions.
  poolIsUnseen: boolean;
  // Whole-run elapsed time in seconds, computed server-side from the row's
  // started_at at the moment this page was rendered - the seed for the
  // header clock below, so a refresh continues counting rather than
  // restarting at zero.
  elapsedSeconds: number;
  // This run's cross-outs, keyed by question id, as read from the row.
  eliminatedMap: Record<string, string[]>;
  // The per-question clock this run was started under, read off the row so it
  // survives a refresh. "without" means untimed and renders no clock at all.
  timingMode: TimingMode;
};

// A sitting out of one of SAT TOP's own books (src/app/app/materials). Like Saved
// and Mistakes it is a fixed list of questions with no session row behind it;
// this is what only a book has.
export type BookRun = {
  // What the header says instead of "Practice — Reading & Writing".
  label: string;
  // The number the book prints on each question of this sitting. A teacher says
  // "number 27" in class, so 27 is what the screen has to say as well. The math
  // books leave some numbers out, so they do not always follow one another.
  numbers: number[];
  // The book's Uzbek solutions to the bank questions in it, by question id.
  solutions: Record<string, DrawnSolution>;
  next: { href: string; note: string } | null;
};

// The per-question countdown, subscribed rather than passed down.
//
// The remaining time is derived here, inside the only component that displays
// it, so the subtraction re-runs on this component alone. Computing it in
// QuestionScreen would put a value that changes every second back into that
// component's render and undo the whole point of practice-clock.ts.
//
// Clamped at zero: running out of time reports that and nothing more. It does
// NOT move on or submit: that would throw away an answer a student was in the
// middle of typing, which is worse than a clock that has run over.
// HOW MANY STUDENTS PICKED EACH ANSWER, kept for a few minutes per question.
// The count moves slowly - one more student among thirty or three hundred -
// so going back to a question, or opening it again from Mistakes, shows the
// bars at once instead of asking the server again. A failed read is not kept.
const COMMUNITY_STATS_TTL_MS = 5 * 60 * 1000;
const communityStatsCache = new Map<string, { at: number; value: Promise<CommunityChoiceStat[] | null> }>();
function cachedCommunityStats(questionId: string): Promise<CommunityChoiceStat[] | null> {
  const hit = communityStatsCache.get(questionId);
  if (hit && Date.now() - hit.at < COMMUNITY_STATS_TTL_MS) return hit.value;
  const value = getCommunityStats(questionId);
  communityStatsCache.set(questionId, { at: Date.now(), value });
  value.catch(() => communityStatsCache.delete(questionId));
  return value;
}

function LiveTimingChip({
  clock,
  allottedSeconds,
  modeLabel,
}: {
  clock: PracticeClock;
  allottedSeconds: number;
  modeLabel: string;
}) {
  const elapsed = useQuestionSeconds(clock);
  return (
    <TimingChip
      remainingSeconds={Math.max(0, allottedSeconds - elapsed)}
      allottedSeconds={allottedSeconds}
      modeLabel={modeLabel}
    />
  );
}

export function QuestionScreen({
  questionIds,
  initialIndex = 0,
  initialResults = [],
  initialBundle = null,
  returnHref = "/app/question-bank",
  // Where the exam surface's "Go back" control leads (spec item 8): the screen
  // the student chose Math or Reading & Writing on, which is
  // /app/question-bank. Separate from returnHref, which is "the list this
  // session came from" and is also what the end-of-session summary uses -
  // Saved and Mistakes need those to stay different things.
  backHref,
  session,
  book,
}: {
  questionIds: string[];
  initialIndex?: number;
  // Seeds the summary for a session resumed mid-run: without this, refreshing
  // on question 15 of 25 would reach the summary scored on only the answers
  // given after the refresh. Empty for a fresh start and for Saved/Mistakes,
  // which have no "resume into" case.
  initialResults?: SessionResult[];
  // The opening question - questionIds[initialIndex] - read by the page on the
  // server, or null when that read failed, was refused, or did not answer
  // within the page's short wait (readOpeningQuestion). Practice only: the
  // mock exam never seeds its screen this way, because a mock module's answer
  // keys must not reach the client before it is finished.
  initialBundle?: QuestionBundle | null;
  returnHref?: string;
  backHref?: string;
  session?: PracticeSessionMeta;
  book?: BookRun;
}) {
  const t = useT();
  // What a question is CALLED: its place in the sitting, or the book's own
  // number. How far through the sitting it is stays 1 of 25 in a book too -
  // "36 of 60" read as if the chapter had sixty questions.
  const numberOf = (at: number) => book?.numbers[at] ?? at + 1;

  // THE FIRST RENDER IS THE QUESTION, NOT "LOADING…".
  //
  // Every field below that describes the question on screen starts from this
  // seed, set to exactly what showBundle would set - so the server renders the
  // question into the HTML, the browser hydrates the same thing, and the
  // student starts reading before the JavaScript has finished arriving. It
  // used to be one more round trip after hydration, the longest wait in the
  // practice flow on a slow phone.
  //
  // Only the question the run opens on, and only once per payload - see
  // usedOpeningBundles above for the Back-button case that rule exists for.
  // Nothing here reads the clock, the viewport or storage: the server runs
  // this same initialiser, and a first render that differs in the browser is
  // a hydration mismatch. With no seed every field starts empty and the load
  // effect fetches the question, the way it always did.
  const [seed] = useState<QuestionBundle | null>(() =>
    initialBundle &&
    initialBundle.question.id === questionIds[initialIndex] &&
    !usedOpeningBundles.has(initialBundle)
      ? initialBundle
      : null
  );
  const [index, setIndex] = useState(initialIndex);
  const [question, setQuestion] = useState<QuestionData | null>(() => seed?.question ?? null);
  const [attempt, setAttempt] = useState<AttemptState | null>(() => seed?.attempt ?? null);
  // The section of the last question this screen SHOWED, kept while the next
  // one loads. The top bar's label and the Math tools (calculator, reference
  // sheet) are chosen by section, and reading it off `question` alone made them
  // vanish for the length of every fetch, because `question` is null then -
  // and unmounting the calculator destroys the student's graph. Seeded from
  // the opening question when the page sent one, else from the session for a
  // question-bank run; Saved and Mistakes pass no session and otherwise learn
  // it from their first question.
  const [shownSection, setShownSection] = useState<Section | null>(
    () => seed?.question.section ?? session?.section ?? null
  );
  // Which question is on screen right now, readable from callbacks that
  // outlive a render: the load effect skips a question goTo already showed,
  // and a late reply (an answer save, community stats, a highlight save, a
  // bookmark revert) checks it before it paints. A ref, not state, because
  // nothing renders from it. The seed is on
  // screen from the first render, so it starts as the seed's id - see the
  // mount effect beside the load effect for why it is not shown a second time.
  const shownIdRef = useRef<string | null>(seed?.question.id ?? null);
  // Which question's load failed, and on which attempt. Tagged rather than a
  // bare boolean for the same reason loadedAnnotations below is tagged: the
  // flag then cannot outlive the thing it describes, so no effect has to
  // synchronously clear it and no failure from question N can paint an error
  // over question N+1. Before this existed the fetch had no .catch at all -
  // a rejected getQuestionBundle (exactly what a deploy landing mid-session
  // produces: "Server Action was not found on the server") went unhandled,
  // no state ever changed, and the student sat on "Loading…" until they
  // thought to reload the whole page.
  // `locked` is a question the server holds back while its mock exam is being
  // sat. Not a failure at all, so it gets a card of its own.
  const [loadFailure, setLoadFailure] = useState<{
    questionId: string;
    attempt: number;
    locked: boolean;
  } | null>(null);
  // Bumped by the Try again button, and by nothing else. It is a dependency of
  // the loading effect below, so incrementing it re-runs the fetch for the
  // SAME question. Deliberately manual: an automatic retry loop against a
  // server that has genuinely moved on would hammer it, never succeed, and
  // give the student no way to stop it.
  const [loadAttempt, setLoadAttempt] = useState(0);
  // The next four start from the seed by showBundle's own rules, written out
  // there with the reasons: the stored pick, a grid-in's stored text, and
  // settled only when the stored answer was CORRECT - a missed grid-in must
  // load open, or the wrong-answer trap described in showBundle comes back
  // through the first render.
  // A MISSED QUESTION OPENS CLEAN (Dec 26 audit, F-056): a retry from
  // Mistakes used to open with the old wrong pick already chosen, one tap from
  // repeating it. Only a miss from an earlier visit is left out; a pick made
  // on this screen comes back as it was (keptPick in showBundle).
  const [pendingChoice, setPendingChoice] = useState<string | null>(() =>
    seed?.attempt.isCorrect === false ? null : (seed?.attempt.selectedChoice ?? null)
  );
  const [sprValue, setSprValue] = useState(() =>
    seed?.question.questionType === "spr" && seed.attempt.isCorrect !== false ? (seed.attempt.selectedChoice ?? "") : ""
  );
  const [checked, setChecked] = useState(() => seed?.attempt.isCorrect === true);
  // "CHECKED" WAS CARRYING TWO MEANINGS, AND A MISSED GRID-IN NEEDED THEM APART.
  //
  // `checked` above means SETTLED: the question is done with, the input locks
  // and the correct value may be shown. It deliberately does NOT latch on a
  // missed grid-in - that is what keeps the box open and the answer hidden so
  // the student can have another go (see handleCheck).
  //
  // But every piece of feedback was gated on that same flag, so a student who
  // typed a wrong grid-in answer and pressed Check got no verdict, no
  // explanation and no error: a screen that does not move, which reads as a
  // broken button, so they press it again and it does not move again. All 407
  // typed-answer questions behaved that way.
  //
  // This is the second meaning on its own: THERE IS A VERDICT TO SHOW for what
  // is in the box. Set by every check, right or wrong, and it is what the
  // banner and all three routes into the explanation read now. Nothing about
  // locking or disclosure reads it - those stay on `checked`.
  const [attempted, setAttempted] = useState(() => seed?.attempt.isCorrect === true);
  // Cross-outs for the WHOLE run, keyed by question id - not just the
  // current question - so scrolling back to a question already marked up
  // (or refreshing on it) shows the same marks instead of a blank slate.
  // Seeded from the session row; see the comment on PracticeSessionMeta.
  const [eliminatedMap, setEliminatedMap] = useState<Record<string, string[]>>(session?.eliminatedMap ?? {});
  // Marked-for-review status for the WHOLE run, not just whichever question
  // is on screen - keyed by question id so it survives Next/Previous/jump.
  // Feeds QuestionNavigator's marked badge - opening the navigator mid-run
  // used to show no sign of which questions had already been marked, which is
  // the owner's report.
  //
  // It starts with ONE entry, the opening question's, taken from the page's
  // seed: the same entry showBundle would write for it. Nothing re-applies the
  // seed after that (see the mount effect beside the load effect). Unlike
  // eliminatedMap, the session row carries no marks for the rest of the run,
  // so they come from a bulk read on mount (every id this run/list touches,
  // in one request), from showBundle's entry for each question it shows - the
  // freshest read for whichever question is actually being looked at - and
  // from the bookmark itself.
  const [markedMap, setMarkedMap] = useState<Record<string, boolean>>(() =>
    seed ? { [seed.question.id]: seed.attempt.markedForReview } : {}
  );
  // Whether THIS batch's checkpoint write landed - every question-bank
  // session writes one now, not only Endless (see handleAdvance) - read by
  // SessionSummary below to offer a link to the Performance page. Reset per
  // batch by handleAdvance itself (it only ever sets this, never clears it
  // between questions, but a batch that never reaches the summary never
  // reads a stale true from an earlier one either, since finished/results
  // both reset on the next session's own remount - see the key on
  // QuestionScreen in the practice route).
  const [checkpointSaved, setCheckpointSaved] = useState(false);
  // True from the tap on Finish until the summary appears. The tap used to
  // change nothing on screen for two serialised server actions - finishingRef
  // quietly swallowed the repeat taps, so the button looked dead at the most
  // rewarding moment of the session. The Finish button reads "Saving…" while
  // this is true; see handleAdvance.
  const [finishing, setFinishing] = useState(false);
  // The ABC switch over the question. Off to begin with, as in the real exam:
  // the circles take a sixth of an answer's width on a phone. Deliberately NOT
  // reset per question - a student who turned them on wants them for the set.
  const [eliminateVisible, setEliminateVisible] = useState(false);
  // Not useState. See practice-clock.ts: these two numbers changing once a
  // second used to re-render this entire component, and everything under it.
  const clock = usePracticeClock(session?.elapsedSeconds ?? 0);
  // Whole-run clock, seeded from the server rather than 0 - a refresh must
  // not hand the student a fresh stopwatch. `seconds` above is unrelated: it
  // is time spent on THIS question, reset every goTo(), and feeds
  // SessionSummary's per-question stats below. This is the session total, and
  // it is what ExamTopBar's clock actually displays - see its own comment.
  const [timerHidden, setTimerHidden] = useState(false);
  const [timerPaused, setTimerPaused] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  // Latches true on the first open and never goes back. It gates the FIRST
  // mount of the calculator so a student who never taps it pays nothing, while
  // letting the panel stay mounted-but-hidden afterwards so closing it does not
  // destroy their graph. See the render site.
  //
  // State rather than a ref on purpose: this decides what renders, and a ref
  // may not be read during render.
  const [calculatorEverOpened, setCalculatorEverOpened] = useState(false);
  // Docked, it has a side of the page to itself and the question gives way to
  // it. Dragged loose, it floats and the question has the whole page again.
  const [calculatorDocked, setCalculatorDocked] = useState(true);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);
  const [results, setResults] = useState<SessionResult[]>(initialResults);
  // Set while the "N questions are not answered" question is on screen.
  const [finishCheck, setFinishCheck] = useState<{ blank: number; firstBlank: number } | null>(null);
  const [finished, setFinished] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  // Explanation is docked beside the question on desktop the moment it is
  // checked. On a phone it starts collapsed - "View explanation" opens it as
  // a full sheet - and this is what that sheet's open/closed state is.
  const [explanationExpanded, setExplanationExpanded] = useState(false);
  const [communityStats, setCommunityStats] = useState<CommunityChoiceStat[] | null>(null);
  // The question the last read was FOR, so the screen can tell "not enough
  // answers yet" (read, and null) from "not read yet" (also null).
  const [communityReadFor, setCommunityReadFor] = useState<string | null>(null);

  // Highlights are stored WITH the question they were loaded for, rather than
  // in a bare array that an effect clears on every question change. Two
  // reasons: clearing synchronously inside an effect is the cascading render
  // react-hooks/set-state-in-effect rejects, and tagging them makes it
  // structurally impossible to paint one question's highlights onto another's
  // passage during the moment between switching questions and the new read
  // arriving. The opening question's highlights come with the seed, tagged the
  // way showBundle tags them, so they are painted in the first render too.
  const [loadedAnnotations, setLoadedAnnotations] = useState<{
    questionId: string;
    rows: Annotation[];
  }>(() => (seed ? { questionId: seed.question.id, rows: seed.annotations } : { questionId: "", rows: [] }));
  // Which note card the caret should jump to. Carries a counter as well as an
  // id, so pressing the note button twice on the SAME highlight focuses it
  // twice - with the id alone the second press would not change the prop and
  // the panel would have nothing to react to.
  const [noteFocus, setNoteFocus] = useState<{ id: string; nonce: number } | null>(null);
  // Which pending highlight id became which stored one, for NotesPanel: it
  // keys a card by the FIRST id in a pair, so a note card open on a fresh
  // mark keeps its React key, its draft and its pending save when the stored
  // row takes the pending one's place. Filled by handleSaveHighlight when a
  // save answers, whichever question is on screen then, and emptied by
  // showBundle for each new question - so it holds the marks saved since the
  // question on screen was shown, which can include one from a question left
  // while its save was in flight. That one is harmless: a pending id is never
  // reused, so its pair cannot rekey a card here. Same shape as the mock
  // exam's.
  const [renamedAnnotationIds, setRenamedAnnotationIds] = useState<ReadonlyMap<string, string>>(NO_RENAMES);
  // A plain incrementing counter rather than Date.now(): react-hooks/purity
  // flags Date.now() as an impure call reachable from render, and a counter
  // does the actual job - "a value that changes on every press" - without
  // pulling in the wall clock at all.
  const noteFocusNonceRef = useRef(0);
  // Which question's highlight write failed, and what to say about it. Tagged
  // for the reason saveFailure and loadFailure are: a write can fail after the
  // student has moved on, and the notice belongs to the question whose mark
  // went missing, not to whichever question is on screen when the reply lands.
  const [annotationFailure, setAnnotationFailure] = useState<{
    questionId: string;
    message: string;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // The page between the two strips. The calculator and the reference sheet
  // live inside it, so neither can cover the time or the yellow button.
  const pageRef = useRef<HTMLDivElement>(null);

  // Put keyboard focus back on the question when a new one arrives.
  //
  // When the next question is not cached yet, goTo clears the body to a
  // loading outline while it is fetched. The question subtree that held the
  // Next button the student just pressed is replaced, so the browser resets
  // focus to <body>, and when the fetch lands (this screen budgets 15s for it
  // on a slow connection) focus is at the top of the document. A cached
  // question swaps in place and loses nothing, but the move below still runs
  // for it, because it is also what announces the new question.
  //
  // For a keyboard-only student that meant tabbing past the back link, Mark
  // for review, the timer, the tools, the More menu, the ABC toggle and the
  // navigator to reach the answer choices again - on every question of a 25-
  // or 100-question drill.
  //
  // Deliberately skips the FIRST question. Moving focus on initial load would
  // yank the caret before the student has done anything, which is its own
  // accessibility problem.
  const focusedQuestionRef = useRef<string | null>(null);
  // Set the first time the last question is advanced past, and never cleared
  // for this run. Finish is a real server write (recordCheckpoint), and
  // before this guard a second tap or a held Enter on the last question wrote
  // a second, identical checkpoint row that the Performance page then summed
  // - a student saw twice the questions they had answered. State would be
  // too slow here: both taps land before a re-render.
  const finishingRef = useRef(false);
  // Set by "Practice again" on the summary, and never cleared for this mount.
  //
  // A replay walks the SAME session id through the SAME questions a second
  // time, and recordCheckpoint is keyed on that id: it finds the row this run
  // already wrote and updates it. So a student who pressed "Practice again",
  // rushed the set and got half of them wrong did not add a second row to their
  // Performance history - they silently overwrote the first one, and the honest
  // result of the run they actually sat disappeared. (Before recordCheckpoint
  // became idempotent the same replay wrote a SECOND row for one run, which the
  // Performance page then summed - two different wrong answers to the same
  // question.) A replay is practice, not a new run: it records nothing, which
  // is exactly what Saved and Mistakes practice already do (they pass no
  // `session` at all, so they never write a checkpoint). The first run's row
  // stands untouched, and the answers themselves are still saved question by
  // question in question_attempts, as they always are.
  const replayingRef = useRef(false);
  useEffect(() => {
    const id = question?.id;
    if (!id) return;
    if (focusedQuestionRef.current === null) {
      focusedQuestionRef.current = id;
      return;
    }
    if (focusedQuestionRef.current === id) return;
    focusedQuestionRef.current = id;
    // Focuses the surface, whose accessible name is the visually-hidden
    // "Question N of M" heading below - so a screen reader announces the new
    // question instead of saying nothing at all, which is what happened
    // before.
    containerRef.current?.focus();
  }, [question]);
  // Fullscreen is requested on the exam surface itself, not on <html>. Both
  // hide the browser's chrome, but only this one also takes the sidebar, the
  // mobile nav and the rest of the app off the screen - which is the part of
  // focus mode the owner actually cares about. It is also why the floating
  // panels are rendered inside this container: an element outside the
  // fullscreen element is not painted at all.
  const focus = useFocusMode(containerRef);

  // The question covers the whole screen, so the menu under it must be out of
  // reach of a keyboard as well. The summary at the end gives it back.
  useEffect(() => {
    if (finished) return;
    return lockAppChrome();
  }, [finished]);

  function focusNote(id: string) {
    // A mark's popover keeps the mark as it was when it opened, so one opened
    // while the mark was still saving names it by its pending id. Once the
    // stored row has taken its place no card has that id, and the popover's
    // note button focused nothing. Resolved through the same pairs
    // sameAnnotation reads; a mark still saving keeps its pending id, and its
    // save moves the focus on when it answers.
    const stored = isPendingAnnotationId(id) ? storedIdsRef.current.get(id) : null;
    noteFocusNonceRef.current += 1;
    setNoteFocus({ id: stored ?? id, nonce: noteFocusNonceRef.current });
  }

  // Every submitAnswer call queues behind the one before it, rather than
  // firing in parallel. Two concurrent calls (a rapid re-pick, or the same
  // re-pick landing out of order on a slow connection - CLAUDE.md #5's exact
  // "taps again before the first request resolves" case) each read
  // wrong_count before either writes, so without this a re-pick could both
  // lose a wrong_count increment AND leave the saved answer as whichever
  // request's write happened to land last - not necessarily the choice the
  // student picked last. Chaining means the next request is not even sent
  // until the one before it has been written, so the database always ends up
  // agreeing with click order. Mirrors the one-in-flight-at-a-time rule
  // useExamAutosave already enforces for the mock exam - see that file's
  // header comment.
  const submitQueueRef = useRef<Promise<void>>(Promise.resolve());
  // How many submits have been sent and not yet settled. Zero means nothing is
  // ahead of the next one - see the send below.
  const submitsInFlightRef = useRef(0);
  // `pick` is a tap before Check (savePick): saved at once, judged by nobody.
  // Anything else is the verdict, with `count` false for a wrong answer
  // already judged in this visit. Both go through the one queue, so a pick and
  // the verdict after it reach the server in the order they were given.
  function submitSequenced(
    questionId: string,
    choice: string,
    how: { pick?: boolean; count?: boolean } = {}
  ): Promise<{ isCorrect: boolean }> {
    // THE CACHED COPY LEARNS THE ANSWER IN THE SAME TICK THE SERVER IS TOLD.
    //
    // The cached bundle carries the attempt as it was when fetched, so the
    // moment the student answers it is wrong - Back and Next again would
    // restore their OLD selection. This used to delete it, which made every
    // Previous to an answered question a full round trip. It is patched now,
    // before the write leaves, so there is no moment in which a fast Back/Next
    // can find the old pick. Graded by isAnswerCorrect, the one grader -
    // submitAnswer runs the same function on the server over the same two
    // strings, so the cached verdict and the stored one cannot disagree.
    patchCachedAttempt(questionId, (cachedAttempt, cachedQuestion) => ({
      ...cachedAttempt,
      selectedChoice: choice,
      // A pick comes back picked and unchecked, as the server keeps it.
      isCorrect: how.pick
        ? null
        : isAnswerCorrect(cachedQuestion.questionType, choice, cachedQuestion.correctAnswer),
    }));
    const send = (): Promise<{ isCorrect: boolean }> =>
      how.pick
        ? savePick(questionId, choice).then(() => ({ isCorrect: false }))
        : submitAnswer(questionId, choice, how.count !== false);
    // SENT ON THIS LINE WHEN NOTHING IS AHEAD OF IT (CLAUDE.md #5). Chaining
    // onto an already-settled promise still waits a microtask, and goTo now
    // asks for the next question in the same tick as it flushes a typed
    // grid-in - so the answer would have queued behind that read in Next's
    // one-at-a-time action queue. With nothing in flight there is no order to
    // keep, and the answer goes first.
    const run =
      submitsInFlightRef.current === 0
        ? send()
        : submitQueueRef.current.then(send);
    submitsInFlightRef.current += 1;
    // Keep the chain alive even if this call rejects, so a failed request
    // does not wedge every submission after it. The caller still sees the
    // real rejection via the returned promise.
    submitQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    void run.then(
      () => {
        submitsInFlightRef.current -= 1;
      },
      () => {
        submitsInFlightRef.current -= 1;
      }
    );
    // A write that failed leaves the patched copy claiming an answer the
    // server never stored. Dropped, so the next visit re-reads the truth.
    void run.catch(() => {
      bundleCache.current.delete(questionId);
    });
    return run;
  }

  // ONE WRITE PER (QUESTION, VALUE), however many callers ask for it.
  //
  // blur fires BEFORE a button's click - a mousedown moves focus off the
  // still-focused input - so typing a grid-in and tapping Check would submit
  // the same value twice. That is not just a wasted round trip on a slow
  // phone: submitAnswer increments wrong_count on every wrong submission, so
  // one miss would be recorded as two, and wrong_count is the only column
  // that still remembers a miss after the student re-picks correctly.
  //
  // The other half is that two calls can split - the blur's write succeeding
  // and the Check's failing would tell the student their answer did not save
  // while it sat correctly on the server. Sharing one promise means one
  // request and, more importantly, one outcome. Same shape as
  // PastPaperRunner.saveAnswer, for the same reasons.
  const pendingSaveRef = useRef<Record<string, { value: string; run: Promise<{ isCorrect: boolean }> }>>({});

  // Verdicts only, since a blur now saves a pick (saveTypedPick).
  function saveAnswer(questionId: string, value: string, count = true): Promise<{ isCorrect: boolean }> {
    const existing = pendingSaveRef.current[questionId];
    if (existing && existing.value === value) return existing.run;
    const run = submitSequenced(questionId, value, { count });
    pendingSaveRef.current[questionId] = { value, run };
    // A failed write must not be remembered as done, or a retry with the same
    // value would hand back the old rejection instead of trying again.
    void run.catch(() => {
      if (pendingSaveRef.current[questionId]?.run === run) delete pendingSaveRef.current[questionId];
    });
    return run;
  }

  const currentId = questionIds[index];
  const eliminated = useMemo(() => new Set(eliminatedMap[currentId] ?? []), [eliminatedMap, currentId]);
  // Mirrors eliminatedMap so a rapid second click sees the first one's result.
  // toggleEliminate writes it synchronously; this effect re-syncs it whenever
  // the map changes for any OTHER reason - a question change, a reset - so the
  // ref can never drift from the state it shadows. Written in an effect rather
  // than during render, which React forbids.
  const eliminatedMapRef = useRef(eliminatedMap);
  useEffect(() => {
    eliminatedMapRef.current = eliminatedMap;
  }, [eliminatedMap]);
  // Positions, not ids: QuestionNavigator only knows the run by index, the
  // same way it already knows currentIndex/total.
  const markedIndexes = useMemo(() => {
    const set = new Set<number>();
    questionIds.forEach((id, i) => {
      if (markedMap[id]) set.add(i);
    });
    return set;
  }, [questionIds, markedMap]);
  // Which positions the student has already answered, so the navigator can
  // show it. Same index-not-id shape as markedIndexes above, and derived from
  // the run's own results rather than from attempt rows, so a question
  // answered in an EARLIER session does not show as answered in this one.
  const answeredIndexes = useMemo(() => {
    const answered = new Set(results.map((r) => r.questionId));
    const set = new Set<number>();
    questionIds.forEach((id, i) => {
      if (answered.has(id)) set.add(i);
    });
    return set;
  }, [questionIds, results]);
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

  // Bundles already fetched, keyed by question id. Filled ahead of the student
  // by the prefetch effect below, so pressing Next usually costs no round trip
  // at all - goTo shows a cached question in the same frame as the tap.
  //
  // KEPT TRUE RATHER THAN THROWN AWAY. A cached bundle carries the attempt and
  // the highlights as they were when fetched, and showing a stale one would be
  // worse than being slow. Every change the student makes to a question -
  // answering, bookmarking, highlighting, a note - patches its copy here in
  // the same tick (submitSequenced, toggleBookmark, setAnnotationRows), and a
  // write that fails drops the copy so the next visit re-reads the server.
  // Throwing it away on every change instead made Previous to any answered
  // question a full round trip.
  //
  // The opening question the page sent is in it from the start, so the mount
  // sends no request for it, and coming back to it later - Previous, the
  // navigator, Practice again - is answered from here like any other visited
  // question, with every patch the student's changes make.
  const bundleCache = useRef<Map<string, QuestionBundle>>(
    new Map<string, QuestionBundle>(seed ? [[seed.question.id, seed]] : [])
  );
  // Requests still on the wire, keyed the same way. The prefetch and the
  // question load used to know nothing of each other, so a Next tapped while
  // the prefetch for that very question was in flight sent it a second time -
  // and Next 16 runs server actions one at a time, so the copy queued behind
  // the original. Every load now goes through loadBundle, which hands back the
  // request already running.
  const bundleRequests = useRef<Map<string, Promise<QuestionBundle>>>(new Map());

  // The one way this screen asks for a question.
  //
  // The cache is written whoever is still waiting. The prefetch used to check
  // its own `cancelled` flag BEFORE writing, and moving to the next question is
  // exactly what cancels it - so the bundle most likely to be needed next was
  // thrown away the moment it arrived, and fetched again.
  function loadBundle(id: string): Promise<QuestionBundle> {
    const cached = bundleCache.current.get(id);
    if (cached) return Promise.resolve(cached);
    const running = bundleRequests.current.get(id);
    if (running) return running;
    const request = getQuestionBundle(id).then((bundle) => {
      // Not kept: the lock ends when the mock does, so the next visit asks.
      if ("locked" in bundle) throw new HeldForMock();
      // Never over a copy already held. That copy can only have come from a
      // later request (Try again abandons a hung one, which may still land),
      // and it may since have been patched with an answer given on screen -
      // this older read would put the old pick back.
      if (!bundleCache.current.has(id)) bundleCache.current.set(id, bundle);
      return bundleCache.current.get(id) ?? bundle;
    });
    bundleRequests.current.set(id, request);
    // Forgotten once it settles, and a FAILED one above all: left in the map,
    // a rejection would be handed straight back to Try again, which could then
    // never really try again.
    const forget = () => {
      if (bundleRequests.current.get(id) === request) bundleRequests.current.delete(id);
    };
    void request.then(forget, forget);
    return request;
  }

  // Rewrites the cached copy of one question, if there is one. A question that
  // is not cached has nothing stale to correct - its next visit reads the
  // server anyway.
  function patchCachedBundle(questionId: string, patch: (bundle: QuestionBundle) => QuestionBundle) {
    const cached = bundleCache.current.get(questionId);
    if (cached) bundleCache.current.set(questionId, patch(cached));
  }

  function patchCachedAttempt(
    questionId: string,
    patch: (attempt: AttemptState, question: QuestionData) => AttemptState
  ) {
    patchCachedBundle(questionId, (bundle) => ({
      ...bundle,
      attempt: patch(bundle.attempt, bundle.question),
    }));
  }

  // Every figure URL this screen has already handed to the browser. A run is
  // walked forwards and backwards - Previous, the navigator, Review - so
  // without this the same graph would be re-requested every time the student
  // passed the question before it. The browser's own cache would usually
  // absorb that, but "usually" is not a reason to make the request.
  const warmedFigures = useRef<Set<string>>(new Set());

  // EVERY PER-QUESTION FIELD, SET IN ONE STEP.
  //
  // Called from goTo in the same event as the tap when the question is already
  // cached, and from the load effect below when it had to be fetched. Missing
  // any one of these is the stale-banner bug clearQuestionView exists for: the
  // old verdict, pick or explanation surviving under a new question number.
  function showBundle({ question, attempt, annotations }: QuestionBundle) {
    shownIdRef.current = question.id;
    // A reply that lands after the timeout already fired is still a good
    // reply: show the question and drop the failure, rather than making the
    // student press Try again for data already in hand.
    setLoadFailure(null);
    setLoadedAnnotations({ questionId: question.id, rows: annotations });
    setQuestion(question);
    setShownSection(question.section);
    setAttempt(attempt);
    const keptPick =
      attempt.isCorrect === false && !pickedHereRef.current.has(question.id) ? null : attempt.selectedChoice;
    setPendingChoice(keptPick);
    setSprValue(question.questionType === "spr" ? (keptPick ?? "") : "");
    // CHECKED MEANS "SETTLED", NOT "TOUCHED".
    //
    // This used to be `attempt.selectedChoice !== null` - any stored answer
    // at all. For a grid-in the student had got WRONG that is a trap with a
    // false reward: the question loads checked with the wrong value in the
    // box, and answeredCorrectly is computed LIVE from sprValue - so typing
    // the right answer flips the banner to a green "Correct", reveals the
    // answer and locks the input, while nothing whatever is sent to the
    // server. handleCheck returns early on `checked`, so no save ever runs.
    // The student is congratulated, the row stays wrong, and the question
    // stays in Mistakes.
    //
    // Multiple choice escaped it because re-picking resets `checked`; a
    // grid-in has nothing to re-pick. Loading only a CORRECT answer as
    // checked is the same rule handleCheck itself now follows, and it leaves
    // a missed question open to be fixed properly.
    setChecked(attempt.isCorrect === true);
    // The same rule on the way IN, so opening a question shows exactly what
    // it showed before: one re-opened from Mistakes arrives with its wrong
    // answer in the box, no banner and no explanation, until the student
    // presses Check and earns a fresh verdict on what is in front of them.
    setAttempted(attempt.isCorrect === true);
    // No setEliminated here: eliminated is derived from eliminatedMap keyed
    // by currentId (see its own useMemo above), so it already reads correctly
    // for whichever question this just showed.
    setExplanationExpanded(false);
    setCommunityStats(null);
    // Wave 1. Without this, a note card the student opened but never wrote
    // in stays "focused" - see NotesPanel's visibility rule - on a question
    // they have since left, so coming back to it resurrects an empty card.
    setNoteFocus(null);
    // The id pairs belong to the question they were made on. A pending id is
    // never reused, so one left over could not rekey a card here; it would
    // only pile up for the rest of the run.
    setRenamedAnnotationIds(NO_RENAMES);
    // Reopening an already-answered question (from Mistakes, or coming back
    // to it) should show the same community read a fresh check would. The
    // reply is dropped unless this question is still the one on screen - two
    // quick moves must not paint one question's percentages on another's
    // choices.
    if (attempt.selectedChoice !== null && question.questionType === "mcq") {
      cachedCommunityStats(question.id)
        .then((stats) => {
          if (shownIdRef.current === question.id) {
            setCommunityStats(stats);
            setCommunityReadFor(question.id);
          }
        })
        .catch(() => {
          // Below the response threshold this is null anyway; a lost read is
          // the same as no read.
        });
    }
    // The freshest possible read for whichever question this just showed -
    // keeps the navigator's marked badge correct even if the bulk read below
    // has not resolved yet, or raced with a mark made elsewhere.
    setMarkedMap((prev) =>
      prev[question.id] === attempt.markedForReview
        ? prev
        : { ...prev, [question.id]: attempt.markedForReview }
    );
  }

  // THE SEED, ONCE IT IS ON SCREEN.
  //
  // Recorded as used here, after the mount has committed, never during
  // render: a render can be thrown away and retried (and runs twice under
  // StrictMode), and a seed marked there would be refused by its own retry -
  // a hydration mismatch.
  //
  // NOT SHOWN A SECOND TIME. The first render already holds everything
  // showBundle would set, and shownIdRef starts on the seed, so the load
  // effect below leaves it alone. Re-applying it from here - or through the
  // cache on mount - would race the student: a choice tapped while the page
  // hydrates is handled in the same task as this mount, and a re-apply queued
  // behind it would put the seed's old attempt back over the pick they just
  // made. The one thing showBundle does beyond setting state is ask for an
  // answered multiple-choice question's community numbers, so that is done
  // here, under the same rule and the same on-screen guard.
  useEffect(() => {
    if (!seed) return;
    usedOpeningBundles.add(seed);
    const { question: opening, attempt: openingAttempt } = seed;
    if (openingAttempt.selectedChoice !== null && opening.questionType === "mcq") {
      cachedCommunityStats(opening.id)
        .then((stats) => {
          if (shownIdRef.current === opening.id) {
            setCommunityStats(stats);
            setCommunityReadFor(opening.id);
          }
        })
        .catch(() => {
          // Below the response threshold this is null anyway; a lost read is
          // the same as no read.
        });
    }
  }, [seed]);

  useEffect(() => {
    if (!currentId) return;
    // Already on screen: goTo showed it from the cache in the same event as
    // the tap, or it is the seed the first render showed. Re-applying it here
    // would be a second render of the same question for nothing. A ref, not
    // `question`, so reading it does not make the question a dependency of
    // this effect.
    if (shownIdRef.current === currentId) return;
    let cancelled = false;

    // Nothing below runs if the promise never settles, so the timer - not the
    // promise - is what turns a hung request into something the student can
    // see and act on. It is cleared by every other exit from this effect.
    const timeout = setTimeout(() => {
      if (!cancelled) setLoadFailure({ questionId: currentId, attempt: loadAttempt, locked: false });
    }, QUESTION_LOAD_TIMEOUT_MS);

    // goTo has normally asked for this already, ahead of the position write;
    // loadBundle hands back that same request rather than sending another.
    loadBundle(currentId)
      .then((bundle) => {
        clearTimeout(timeout);
        // The race guard. Cleanup flips this the instant currentId changes,
        // so a reply for the question the student has already left cannot
        // paint over the one they are on now - two fast Next presses show
        // N+2, and N+1's late reply is cached but not shown.
        if (cancelled) return;
        showBundle(bundle);
      })
      .catch((error: unknown) => {
        clearTimeout(timeout);
        if (cancelled) return;
        setLoadFailure({
          questionId: currentId,
          attempt: loadAttempt,
          locked: error instanceof HeldForMock,
        });
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // loadAttempt is a dependency on purpose: bumping it is the whole
    // mechanism behind Try again, which has to re-fetch the SAME currentId.
    // loadBundle and showBundle are left out on purpose too: they are
    // re-created every render and read only refs and state setters, so
    // listing them would re-run this load on every render.
  }, [currentId, loadAttempt]);

  // Fetch the NEXT question while the student is still reading this one, so
  // Next lands on data that is already here. Deliberately delayed: Next
  // serialises server actions per router, so firing this immediately would put
  // it in the queue ahead of nothing useful and behind the question the
  // student is actually waiting for. A third of a second is enough for that
  // (it was 900ms until Dec 26: a student who answers fast pressed Next before
  // the next question had been asked for, and waited for it - the owner:
  // "moving between the questions there is a wait").
  //
  // AND THEN THE PICTURES IN IT, which is the half that was missing.
  //
  // The bundle alone made Next paint instantly and then leave a hole where the
  // graph goes, because every figure is a fetch to a DIFFERENT origin
  // (Supabase Storage) that only begins once the <img> is in the document.
  // Measured 2026-09-10 against the live bucket: 0.64-0.74s for a cold figure
  // with 0.44-0.51s of that being the TCP+TLS handshake, 0.41-0.47s once the
  // connection is warm, and 1.11s cold / 0.22s warm on the connection the
  // owner was actually on. It is round trips, not bytes - the whole bank of
  // 4,163 images is 4.5 MB, about a kilobyte a picture.
  //
  // ONE QUESTION AHEAD, NEVER A WINDOW. The student is already reading the
  // question before this one, so the odds they reach it are near certain. Two
  // ahead doubles the speculative bytes and is only reached if they answer the
  // next one too - and these are metered phones.
  //
  // NO EXTRA ROUND TRIP TO LEARN THE URLS. The pictures are read out of a
  // bundle that is already in hand: either the one this effect fetched for its
  // own sake, or one already in bundleCache from an earlier pass. Nothing is
  // fetched early merely to discover what it points at.
  //
  // NOTHING HERE CAN DELAY THE CURRENT QUESTION. It starts 350ms after the
  // student arrives on a question - by which time that question's own request,
  // if it needed one, was sent from goTo and is already ahead of it in the
  // queue. The pictures are skipped entirely on Data Saver and 2g
  // (mayWarmFigures above), and every request goes out at fetchPriority "low"
  // so the figures of the question actually on screen outrank it.
  useEffect(() => {
    const nextId = questionIds[index + 1];
    if (!nextId) return;
    let cancelled = false;

    const warm = (next: QuestionData) => {
      if (cancelled || !mayWarmFigures()) return;
      for (const url of figureSources(next)) {
        if (warmedFigures.current.has(url)) continue;
        warmedFigures.current.add(url);
        // A detached Image is the same no-cors request the <img> in
        // QuestionBody will make - same URL, same mode, same cache entry - so
        // the picture that eventually renders is served from cache instead of
        // the wire. A <link rel="prefetch"> would not be: it is ignored by
        // some engines and lands in a different bucket on others.
        const img = new Image();
        img.fetchPriority = "low";
        img.src = url;
      }
    };

    const timer = setTimeout(() => {
      // Already in hand, it costs no request: loadBundle answers from the
      // cache and only the pictures are warmed. The bundle can be here from an
      // earlier pass over the same run, and its figures may still never have
      // been asked for. Otherwise loadBundle sends the request, and caches the
      // reply even if the student has moved on by the time it lands - only
      // the warming below checks `cancelled`.
      loadBundle(nextId)
        .then((bundle) => warm(bundle.question))
        .catch(() => {
          // A failed prefetch is a non-event: the real load will run normally.
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // loadBundle is re-created every render and reads only refs; see the
    // same note on the load effect above.
  }, [index, questionIds]);

  // One bulk read of every question in this run/list, so the navigator can
  // show marks made before this page load - not only the ones the effect
  // above happens to visit. Runs once: questionIds is this run's fixed set,
  // not something that changes after mount.
  useEffect(() => {
    let cancelled = false;
    getMarkedQuestionIds(questionIds).then((ids) => {
      if (cancelled || ids.length === 0) return;
      setMarkedMap((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = true;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The separate annotations effect that used to live here is gone: it was the
  // second of two serialised server actions per question, and getQuestionBundle
  // now returns highlights alongside the question in one round trip. Its
  // failure guarantee is preserved inside the bundle - a highlight read that
  // fails yields an empty list rather than blocking the question.

  // Two clocks tick together while the run is neither finished nor paused.
  // `seconds` is per-question and feeds SessionSummary's per-question stats;
  // `totalSeconds` is the whole run and is what ExamTopBar actually displays.
  // It is SEEDED from the server's started_at on every page load (see
  // PracticeSessionMeta.elapsedSeconds above), which is what makes a refresh
  // correct rather than a fresh stopwatch - but between loads it is this
  // plain client interval, same as `seconds`. Nothing here is a scored
  // countdown the way the mock exam's timer is; practice has no time limit to
  // enforce, so there is nothing to gain by making the ticking itself
  // server-authoritative - only the resume value needs to be honest, and it
  // is. ExamTimer itself owns no interval of its own.
  useEffect(() => {
    if (finished || timerPaused) return;
    const timer = setInterval(() => clock.tick(), 1000);
    return () => clearInterval(timer);
  }, [finished, timerPaused, clock]);

  // HIGHLIGHTS ARE DRAWN AT ONCE, AND WRITTEN ONE AT A TIME.
  //
  // A new highlight is painted the moment the colour is tapped, under an id
  // this screen makes up (pending-1, pending-2...), and its row is swapped in
  // when the server has stored it. Every highlight write - save, recolour,
  // note, remove - then goes through ONE queue, so a write is not sent until
  // the one before it has settled. That is what makes the invented ids safe:
  // by the time a later write is sent, the save that minted its pending id
  // has finished, and storedIdOf can say what the server called it - or that
  // it never stored it at all. A pending id is never sent anywhere.
  const pendingIdRef = useRef(0);
  // pending id -> the id the server stored that highlight under, or null when
  // its save failed. Kept for the life of the screen: a note typed into a card
  // before its highlight was stored can still arrive under the old id, and a
  // popover opened before then can still press its note button with it
  // (focusNote).
  const storedIdsRef = useRef<Map<string, string | null>>(new Map());
  const annotationQueueRef = useRef<Promise<void>>(Promise.resolve());

  function enqueueAnnotationWrite(write: () => Promise<void>): Promise<void> {
    const run = annotationQueueRef.current.then(write);
    // A write that throws must not wedge every highlight after it.
    annotationQueueRef.current = run.catch(() => undefined);
    return run;
  }

  // The id to send the server for a highlight, or null when there is nothing
  // on the server to address. Only ever asked from inside the queue, where any
  // save that minted a pending id has already settled.
  function storedIdOf(id: string): string | null {
    if (!isPendingAnnotationId(id)) return id;
    return storedIdsRef.current.get(id) ?? null;
  }

  // Whether a row on screen is the highlight a handler was told about. A note
  // card's save can be timed against the pending id while the row it belongs
  // to has since been given its stored one.
  function sameAnnotation(row: Annotation, id: string): boolean {
    return row.id === id || (isPendingAnnotationId(id) && row.id === storedIdsRef.current.get(id));
  }

  // The one way this screen changes a question's highlights: on screen, and in
  // that question's cached copy in the same step. Before this, a highlight or
  // note made after the last answer on a question was missing when the
  // student came back to it, because the cache still held the rows it was
  // fetched with.
  //
  // Guarded against a slower race: on a slow connection the student can reach
  // the next question before a write resolves. If a DIFFERENT question's rows
  // have already loaded by then, applying the write on screen would stamp
  // loadedAnnotations back to the question that saved and bury the visible
  // highlights under it - so only the cached copy is corrected, which is where
  // that question will be read from when the student returns.
  function setAnnotationRows(questionId: string, update: (rows: Annotation[]) => Annotation[]) {
    setLoadedAnnotations((prev) => {
      if (prev.questionId !== questionId && prev.questionId !== "") return prev;
      return { questionId, rows: update(prev.rows) };
    });
    patchCachedBundle(questionId, (bundle) => ({ ...bundle, annotations: update(bundle.annotations) }));
  }

  // A recolour, note or removal the server refused. The screen keeps what the
  // student did, says that it did not save, and drops the cached copy so the
  // next visit to that question shows what is really stored.
  function annotationWriteFailed(questionId: string, message: string) {
    bundleCache.current.delete(questionId);
    setAnnotationFailure({ questionId, message });
  }

  async function handleSaveHighlight(
    target: AnnotationTarget,
    request: HighlightRequest,
    openNote: boolean
  ) {
    if (!question) return;
    // Captured now: the student can move to another question while the save
    // is in flight, and the row must be filed under the question it was
    // actually drawn on.
    const questionId = question.id;
    pendingIdRef.current += 1;
    const pendingId = `${PENDING_PREFIX}${pendingIdRef.current}`;
    // The marks this one is about to swallow, kept so a failed save can put
    // them back: they are still on the server, because the write that would
    // have deleted them is the write that failed.
    const swallowed = annotations.filter((a) => request.replaceIds.includes(a.id));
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
    // PAINT FIRST. applyColour clears the selection and closes the toolbar
    // the instant the colour is tapped, so this used to be one to several
    // seconds of a pen that had done nothing - and, when the request dropped,
    // nothing for ever and not a word about it. The filter is the local half
    // of the merge: the rows this highlight swallows must not be drawn under
    // it while the server catches up.
    setAnnotationFailure((prev) => (prev?.questionId === questionId ? null : prev));
    setAnnotationRows(questionId, (rows) => [
      ...rows.filter((a) => !request.replaceIds.includes(a.id)),
      optimistic,
    ]);
    await enqueueAnnotationWrite(async () => {
      // A pending id in replaceIds is a mark that was itself still on its way
      // to the server when this one swallowed it. Its save has settled by now:
      // send its stored id, or nothing if it never stored. Postgres rejects
      // "pending-3" in a uuid column, and in saveHighlight that happens AFTER
      // the new row is written - the screen would roll back a highlight that
      // had saved.
      const replaceIds = request.replaceIds
        .map(storedIdOf)
        .filter((id): id is string => id !== null);
      let created: Annotation | null = null;
      try {
        created = await saveHighlight({
          questionId,
          target,
          startOffset: request.startOffset,
          endOffset: request.endOffset,
          quotedText: request.quotedText,
          colour: request.colour,
          underline: request.underline,
          note: request.note,
          replaceIds,
        });
      } catch {
        // A dropped server action rejects, and saveHighlight throws on any
        // Supabase error. Both are the same thing to the student.
        created = null;
      }
      if (!created) {
        storedIdsRef.current.set(pendingId, null);
        // Take the mark back off the screen and put back what it swallowed,
        // under the ids the server holds them by.
        setAnnotationRows(questionId, (rows) => {
          const without = rows.filter((a) => a.id !== pendingId);
          const back = swallowed.flatMap((a) => {
            const id = storedIdOf(a.id);
            return id !== null && !without.some((kept) => kept.id === id) ? [{ ...a, id }] : [];
          });
          return [...without, ...back];
        });
        setAnnotationFailure({
          questionId,
          message: "That highlight did not save - check your connection and highlight it again.",
        });
        return;
      }
      const stored = created;
      storedIdsRef.current.set(pendingId, stored.id);
      // Swapped in place, keeping whatever the student has done to the mark
      // since (a recolour is queued behind this and already drawn). If the
      // pending row has gone, the student removed it - the removal is queued
      // behind this save and will delete the stored row - so it is not
      // resurrected. saveHighlight is an upsert on the span, so the stored id
      // can already be on screen; one row per id.
      setAnnotationRows(questionId, (rows) =>
        rows.some((a) => a.id === pendingId)
          ? rows
              .filter((a) => a.id !== stored.id)
              .map((a) => (a.id === pendingId ? { ...a, id: stored.id } : a))
          : rows
      );
      // A NOTE CARD ALREADY OPEN ON THIS MARK KEEPS ITS PLACE AND ITS TEXT.
      //
      // The student can tap the pending mark and open its note before this
      // save answers, and start typing. NotesPanel keys a card by the first
      // id of a pair it is handed, so with this pair the card that was
      // opened under the pending id is the same card - the same textarea,
      // caret, draft and pending save - after the row beneath it becomes the
      // stored one. Without it the card was keyed by its current id and
      // remounted here, and text typed in the moments before the swap could
      // be overwritten by typing on in the new card. Set in the same step as
      // the swap above, so no render shows the stored id without the pair.
      // Recorded whichever question is on screen, and kept until showBundle
      // next empties the map: a pending id is never reused, so the pair
      // cannot rekey a card on another question.
      setRenamedAnnotationIds((prev) => new Map(prev).set(pendingId, stored.id));
      // The focus follows too. NotesPanel keeps a card that has no note yet
      // on screen only while its id is the focused one, so with the focus
      // left on the pending id the card vanished at the swap; and the panel
      // finds the field to put the caret in by its current id.
      //
      // Through the updater, not the noteFocus this handler closed over: that
      // is from before the save started, before the card was opened.
      setNoteFocus((prev) => (prev?.id === pendingId ? { ...prev, id: stored.id } : prev));
      // A new mark's own note card opens only once its save has answered, so
      // a mark whose save fails - and is taken back off the screen - never
      // shows a card for a note that has nowhere to go.
      if (openNote && shownIdRef.current === questionId) focusNote(stored.id);
    });
  }

  async function handleRestyleAnnotation(
    annotationId: string,
    colour: AnnotationColour,
    underline: AnnotationUnderline
  ) {
    if (!question) return;
    const questionId = question.id;
    // Recolouring has no server round trip worth waiting for - the mark
    // repaints from local state immediately and the write catches up.
    setAnnotationRows(questionId, (rows) =>
      rows.map((a) => (sameAnnotation(a, annotationId) ? { ...a, colour, underline } : a))
    );
    await enqueueAnnotationWrite(async () => {
      const storedId = storedIdOf(annotationId);
      // Its save failed, so there is no row to recolour.
      if (storedId === null) return;
      try {
        await setAnnotationStyle(storedId, colour, underline);
      } catch {
        annotationWriteFailed(questionId, "That change to your highlight did not save - check your connection.");
      }
    });
  }

  async function handleSaveNote(annotationId: string, note: string) {
    if (!question) return;
    const questionId = question.id;
    const trimmed = note.trim();
    setAnnotationRows(questionId, (rows) =>
      rows.map((a) => (sameAnnotation(a, annotationId) ? { ...a, note: trimmed || null } : a))
    );
    await enqueueAnnotationWrite(async () => {
      const storedId = storedIdOf(annotationId);
      if (storedId === null) return;
      try {
        await setAnnotationNote(storedId, trimmed);
      } catch {
        annotationWriteFailed(questionId, "That note did not save - check your connection and write it again.");
      }
    });
  }

  async function handleRemoveAnnotation(annotationId: string) {
    if (!question) return;
    const questionId = question.id;
    setAnnotationRows(questionId, (rows) => rows.filter((a) => !sameAnnotation(a, annotationId)));
    await enqueueAnnotationWrite(async () => {
      // A mark whose save failed was never stored, so there is nothing to
      // delete. One whose save succeeded is deleted by the id it was given.
      const storedId = storedIdOf(annotationId);
      if (storedId === null) return;
      try {
        await removeAnnotation(storedId);
      } catch {
        annotationWriteFailed(questionId, "That highlight was not removed - check your connection and try again.");
      }
    });
  }

  // One row per question. Re-answering after "Try again" replaces the earlier
  // row so the summary reflects where the student actually ended up.
  function mergeResult(rows: SessionResult[], row: SessionResult): SessionResult[] {
    const existing = rows.findIndex((r) => r.questionId === row.questionId);
    if (existing === -1) return [...rows, row];
    const next = [...rows];
    next[existing] = row;
    return next;
  }

  function recordResult(q: QuestionData, correct: boolean) {
    setResults((prev) =>
      mergeResult(prev, {
        questionId: q.id,
        skill: q.skill,
        correct,
        seconds: clock.questionSeconds(),
      })
    );
  }

  // LEAVING A QUESTION DOES NOT UN-ANSWER IT.
  //
  // Two ways a student's answer went missing on the way out of a question,
  // both ending at the Next button, which has never been gated on having
  // pressed Check - and should not be, because coming back to a question later
  // is a legitimate thing to do.
  //
  // 1. A GRID-IN ANSWER WAS NEVER SENT AT ALL. handleCheck is the only place
  //    that submits an SPR value, so a student who typed 3/4 and tapped Next
  //    had it wiped by goTo below and no row was ever written to
  //    question_attempts. Meanwhile tapping an MCQ choice saves immediately
  //    (handlePick). So the two question types disagreed about what counts as
  //    answering, and the type that silently lost the answer is the one where
  //    there is no tap to make - a student types the number and moves on.
  //    CLAUDE.md non-negotiable #5 says answers save the moment they are given;
  //    typing a number and navigating away is giving one.
  //
  // 2. AN MCQ ANSWER WAS SAVED BUT NOT COUNTED. handlePick writes the attempt
  //    to the server, but only handleCheck called recordResult - so a student
  //    who picked and moved straight on had the answer in the database and
  //    nowhere in this session's own tally. The summary undercounted, the
  //    navigator drew the question as unanswered, and recordCheckpoint wrote
  //    that undercount to the Performance page permanently. Two screens
  //    disagreeing about the same answers.
  //
  // Returns the row it recorded so a caller that has to act on the tally in
  // the same tick - handleAdvance's checkpoint write - does not have to wait
  // for React state to catch up.
  // `hide`: the page is only being hidden. Nothing is judged then - the pick
  // is already saved, and the student may come back and change it.
  async function flushPendingAnswer(reason: "move" | "hide" = "move"): Promise<SessionResult | null> {
    const q = question;
    // `checked` means handleCheck has already submitted and recorded this
    // exact answer. It used to cover a second case too - a question opened
    // from Mistakes started out checked, so leaving it untouched wrote
    // nothing - but that stopped being true when the bundle effect above was
    // narrowed to `setChecked(attempt.isCorrect === true)`. A question the
    // student MISSED now loads open on purpose, so "nothing has changed since
    // it loaded" is guarded where it actually happens: the grid-in branch.
    if (!q || checked) return null;

    // Read NOW, not after the await. clock.questionSeconds() is a live read of
    // a single shared counter, and goTo deliberately does not wait for this
    // function - it calls clock.resetQuestion() and moves on while the submit
    // is still in flight. Reading it in the .then() would therefore record
    // however long the student has been looking at the NEXT question. The old
    // `seconds` state was frozen per render and got this right by accident;
    // freezing it explicitly gets it right on purpose.
    const elapsed = clock.questionSeconds();

    if (q.questionType === "spr") {
      const value = sprValue.trim();
      if (!value) return null;
      const pickedHere = pickedHereRef.current.has(q.id);
      // NOTHING CHANGED, SO THERE IS NOTHING TO SEND.
      //
      // A grid-in opened from the Mistakes list loads the student's old wrong
      // answer back into the box. Without this line, reading that question and
      // paging on submitted that same wrong answer again - and submitAnswer
      // adds 1 to wrong_count on every wrong submission. So working down a
      // 50-question Mistakes sitting charged a fresh miss on every question
      // the student merely looked at, and the "missed N times" chip on that
      // very list counted up while they worked. Same guard, same reason, as
      // PastPaperRunner.flushDraft.
      // A value typed in this visit is new even when it equals the stored one
      // (its pick may already have reached the server, see saveTypedPick).
      if (value === attempt?.selectedChoice && !pickedHere) return null;
      if (reason === "hide") {
        saveTypedPick();
        return null;
      }
      // The attempt as this screen held it before the write, for a failed
      // write to give back - see the catch below.
      const attemptBefore = attempt;
      try {
        // Leaving with a value typed in this visit: that value is the answer.
        const { isCorrect } = await saveAnswer(q.id, value, !wrongChoices.includes(value));
        const row = {
          questionId: q.id,
          skill: q.skill,
          correct: isCorrect,
          seconds: elapsed,
        };
        setResults((prev) => mergeResult(prev, row));
        return row;
      } catch {
        // Same honesty as handleCheck: say the save failed rather than let the
        // student walk away believing an answer was stored.
        //
        // AND THE SAME TAKE-BACK. A student who typed the value, tapped Next
        // without Check and came back with Previous before the save answered
        // is looking at the copy submitSequenced patched with the value and
        // its verdict before the write left. That attempt claims the server
        // holds the value, and a right one comes back checked and locked
        // green. Left like that, leaving again sends nothing - `checked` stops
        // it, or the box equals the claim - and the answer is never stored.
        // So the verdict goes, and an attempt claiming this value gets back
        // what it held before the write; anything else there was not written
        // by this flush. Only while the question is on screen: after a move
        // this would un-settle the next one. The cached copy was dropped by
        // submitSequenced.
        if (shownIdRef.current === q.id) {
          setChecked(false);
          setAttempted(false);
          setAttempt((prev) =>
            prev && prev.selectedChoice === value
              ? {
                  ...prev,
                  selectedChoice: attemptBefore?.selectedChoice ?? null,
                  isCorrect: attemptBefore?.isCorrect ?? null,
                }
              : prev
          );
        }
        setSaveFailure({ questionId: q.id, number: index + 1 });
        return null;
      }
    }

    // Crossed out by the student themselves, so it was never their answer -
    // mirrors handleCheck's own guard.
    if (!pendingChoice || eliminated.has(pendingChoice)) return null;
    // ONLY LOOKED AT, SO NOT ANSWERED IN THIS SET. A question missed before
    // opens with its old pick in place (Mistakes, Saved, the Mistakes filter,
    // a book chapter done again). Without this, paging past it wrote it into
    // this set as answered and missed: "0 of 25" for questions the student
    // never touched. The grid-in branch above has the same guard. A tap in
    // this set, even on the same option, is an answer.
    if (!pickedHereRef.current.has(q.id) && pendingChoice === attempt?.selectedChoice) return null;
    if (reason === "hide") return null;
    // LEAVING WITH A PICK MADE IN THIS VISIT: that pick is the answer, so its
    // verdict is written now (the tap itself judged nothing - savePick). A
    // wrong answer already judged in this visit is not a second miss.
    const leftChoice = pendingChoice;
    void submitSequenced(q.id, leftChoice, { count: !wrongChoices.includes(leftChoice) }).catch(() => {
      setResults((prev) => prev.filter((r) => r.questionId !== q.id));
      setSaveFailure({ questionId: q.id, number: index + 1 });
    });
    // And this session's record of it. This also covers the case where a
    // student checked, saw "not quite", picked a different choice (which
    // resets `checked`) and moved on - the newer verdict replaces the older row.
    const row = {
      questionId: q.id,
      skill: q.skill,
      correct: isAnswerCorrect("mcq", pendingChoice, q.correctAnswer),
      seconds: elapsed,
    };
    setResults((prev) => mergeResult(prev, row));
    return row;
  }

  // Set when a write to question_attempts fails. CLAUDE.md non-negotiable #5
  // is that a student's answer reaches the server the moment it is given, and
  // the honest failure mode when it does not is to say so - NOT to leave the
  // choice looking selected. Without this, a failed submitAnswer left the
  // option highlighted, Check then reported "Correct" from a purely local
  // comparison, the summary counted it, and question_attempts had no row: the
  // answer was gone from Mistakes, the dashboard and the status filter, and
  // nothing anywhere said so.
  // WHICH question failed to save, not merely that one did.
  //
  // Tagged for exactly the reason loadFailure above is tagged. goTo fires
  // flushPendingAnswer() without waiting for it, so a dropped connection - the
  // normal case on Uzbek mobile data - resolves its catch AFTER the student
  // has moved on. A bare boolean then painted "that answer did not save" over
  // the NEXT question, which had saved fine; and because handlePick clears the
  // flag when it starts, a late failure from question N could even overwrite a
  // successful save on question N+1 with a false alarm.
  //
  // Tagging means the warning cannot outlive the thing it describes: it shows
  // on the question it is about, and if the student has already moved on it
  // waits there for them instead of lying about where they are now.
  const [saveFailure, setSaveFailure] = useState<{ questionId: string; number: number } | null>(
    null
  );

  // LEAVING IS NOT ALWAYS PRESSING NEXT.
  //
  // flushPendingAnswer used to run from goTo and handleAdvance only, so a
  // typed grid-in survived the navigator and the Next button and nothing
  // else. The exam top bar's back arrow, the sidebar, the phone's bottom bar
  // and backgrounding the app all discarded it, and the question still read
  // unanswered on the dashboard, in Mistakes and in the status filter.
  //
  // Unmount is the wrong hook for this (CLAUDE.md non-negotiable #5 says so in
  // as many words, and a discarded tab never runs one). visibilitychange is
  // something the student actually did, and it fires while the page is still
  // alive and can still make the request.
  //
  // The ref indirection registers the listener once instead of on every
  // render while still calling the CURRENT flush. Written in an effect, which
  // React 19 requires.
  const flushRef = useRef<() => void>(() => {});
  useEffect(() => {
    flushRef.current = () => void flushPendingAnswer("hide");
  });
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);


  // Clears the warning ONLY for the question it is about.
  //
  // It used to be an unconditional setSaveFailure(null) here, which quietly
  // undid the whole point: question 5's grid-in fails on the way out, the
  // banner correctly reads \"Question 5: that answer did not save\", the
  // student does the most natural thing in the world and answers question 6 -
  // and answering 6 wiped the warning about 5. The answer is still missing
  // from the server and nothing on screen says so any more. That is the
  // original silent loss, reintroduced through the clearing logic one line
  // away from the fix for it.
  function clearSaveFailureFor(questionId: string) {
    setSaveFailure((prev) => (prev && prev.questionId !== questionId ? prev : null));
  }

  // How many times this question has been checked and got it wrong. Drives
  // when the correct answer is finally disclosed.
  //
  // The owner called instant disclosure "a big red flag", twice: the first
  // miss lit the right choice green and printed "Correct answer: B", which
  // left the Try again button below it with nothing to try for. But never
  // disclosing is worse - a student stuck on a question would have no way out.
  // So the answer waits until the retry the copy already promises has been
  // spent: "try once more" means exactly one more.

  // Every option tried and failed on the current question. Replaces a plain
  // counter: the owner wants a wrong pick to STAY marked while the student
  // works through the rest, which needs the labels, not a tally.
  const [wrongChoices, setWrongChoices] = useState<string[]>([]);
  const wrongChoiceSet = useMemo(() => new Set(wrongChoices), [wrongChoices]);

  // Questions the student tapped an option on in THIS set. A missed question
  // opened from Mistakes loads its old answer back as the pick, and that alone
  // is not answering it here (see the multiple-choice branch of
  // flushPendingAnswer).
  const pickedHereRef = useRef<Set<string>>(new Set());
  // Every tap gets a number, so a failed save can tell whether Check was
  // pressed on that very tap (checkedPickRef) and not on an earlier one.
  const pickSeqRef = useRef(0);
  const latestPickRef = useRef<{ questionId: string; seq: number } | null>(null);
  const checkedPickRef = useRef<{ questionId: string; seq: number } | null>(null);
  // A checked choice whose save failed. It stays on screen, judged and locked
  // (no guessing), the summary does not count it, and one tap sends it again.
  const [unsentCheck, setUnsentCheck] = useState<{ questionId: string; choice: string } | null>(null);
  const [resending, setResending] = useState(false);

  // A TYPED ANSWER THAT LEAVES THE BOX IS A PICK. It used to be saved with its
  // verdict, so a half-typed "1" left for the calculator was a miss before
  // "1.5" was ever finished. Saved at once, judged by nobody; Check, or
  // leaving the question, judges it.
  function saveTypedPick() {
    const q = question;
    if (!q || checked || q.questionType !== "spr") return;
    const value = sprValue.trim();
    if (!value) return;
    if (value === attempt?.selectedChoice && !pickedHereRef.current.has(q.id)) return;
    pickedHereRef.current.add(q.id);
    void submitSequenced(q.id, value, { pick: true }).catch(() => {
      // Nothing to take back on screen: the value is still in the box, and
      // Check or leaving sends it again with its verdict.
    });
  }

  async function handlePick(choiceLabel: string) {
    // Mouse/touch already can't reach a struck-out option - the button is
    // disabled (see AnswerChoice). The letter-key shortcut below calls this
    // directly and has no such guard of its own, so it belongs here instead:
    // one place enforces "a struck option cannot be picked" for every caller.
    if (!question || eliminated.has(choiceLabel)) return;
    // Captured now, for the reply. A cached Next is instant, so the save is
    // often still in flight when another question is already on screen.
    const questionId = question.id;
    // A WRONG answer no longer locks the board. The student used to be stuck
    // until they found and pressed "Try again" - an extra step between wanting
    // to try B and being allowed to, for no reason other than that the screen
    // had latched. Picking a different option now simply un-checks and lets
    // them check again, which is what pressing Try again did anyway.
    // A CORRECT answer still latches: there is nothing left to pick. Computed
    // here rather than read from attempt.isCorrect for the same reason the
    // badge below is - that field is set by whichever submitAnswer response
    // lands last, which can be the wrong one on a slow connection.
    const alreadyCorrect =
      checked &&
      isAnswerCorrect(
        question.questionType,
        question.questionType === "spr" ? sprValue : (pendingChoice ?? ""),
        question.correctAnswer
      );
    if (alreadyCorrect) return;
    if (checked) {
      setChecked(false);
      // The verdict goes with it. A choice that has just been picked has not
      // been checked, so leaving the banner up would have it judging an option
      // the student has already replaced. This is why multiple choice never had
      // the grid-in's problem: re-picking clears the board, and a grid-in has
      // nothing to re-pick.
      setAttempted(false);
      setCommunityStats(null);
    }
    setPendingChoice(choiceLabel);
    pickedHereRef.current.add(questionId);
    const pickSeq = ++pickSeqRef.current;
    latestPickRef.current = { questionId, seq: pickSeq };
    setUnsentCheck(null);
    clearSaveFailureFor(question.id);
    try {
      await submitSequenced(questionId, choiceLabel, { pick: true });
      const isCorrect = null;
      // THE REPLY PAINTS ONLY THE QUESTION IT IS ABOUT. `attempt` is whatever
      // question is on screen when this lands, and after a move that is
      // another one: this wrote question 1's pick onto question 2. Nothing is
      // lost by skipping it - submitSequenced patched question 1's cached copy
      // before the write left, and Back shows it from there.
      if (shownIdRef.current === questionId) {
        setAttempt((prev) => (prev ? { ...prev, selectedChoice: choiceLabel, isCorrect } : prev));
      }
    } catch {
      // CHECKED ALREADY, ON THIS VERY TAP. The verdict Check sent carries the
      // answer by itself, and its own failure is what "Send again" handles;
      // a lost pick behind it changes nothing on screen.
      if (checkedPickRef.current?.questionId === questionId && checkedPickRef.current.seq === pickSeq) return;
      // Roll the selection back so the screen cannot claim an answer the
      // server never accepted. The student can simply pick again. Only on the
      // question it was picked on - after a move this cleared the pick on the
      // next one. Question 1's cached copy is dropped by submitSequenced
      // either way, so going back to it reads what the server really holds.
      //
      // And only while the pick on screen is still this one. Pick A, then B,
      // and A's request fails: B's write is queued behind A's and may well
      // save, so clearing whatever is picked took B off the screen too.
      if (shownIdRef.current === questionId) setPendingChoice((prev) => (prev === choiceLabel ? null : prev));
      // Tagged with its question, and shown wherever the student is now -
      // see saveFailure. Never guarded: a pick that failed after a move must
      // still say so.
      setSaveFailure({ questionId, number: index + 1 });
    }
  }

  // One tap: the checked choice whose save failed goes to the server again.
  async function resendCheckedPick() {
    const unsent = unsentCheck;
    if (!unsent || !question || question.id !== unsent.questionId || resending) return;
    setResending(true);
    try {
      const { isCorrect } = await submitSequenced(unsent.questionId, unsent.choice);
      if (shownIdRef.current === unsent.questionId) {
        setAttempt((prev) => (prev ? { ...prev, selectedChoice: unsent.choice, isCorrect } : prev));
        recordResult(question, isCorrect);
      }
      setUnsentCheck(null);
      clearSaveFailureFor(unsent.questionId);
    } catch {
      setSaveFailure({ questionId: unsent.questionId, number: index + 1 });
    } finally {
      setResending(false);
    }
  }

  async function handleCheck() {
    if (!question || checked) return;
    if (question.questionType === "spr") {
      // Trimmed once, and used everywhere below. Check used to submit the raw
      // value while flushPendingAnswer submitted the trimmed one, so the same
      // answer typed with a trailing space was two different values to the
      // de-duplicating save - which is exactly the double write it exists to
      // prevent.
      const typed = sprValue.trim();
      if (!typed) return;
      clearSaveFailureFor(question.id);
      // THE PRESS IS ANSWERED NOW. THE SERVER IS TOLD NOW TOO. NEITHER WAITS
      // FOR THE OTHER.
      //
      // This branch used to open by awaiting the save, with no state written
      // at all before it, which is the owner's report: "you cannot
      // actually type check, even if you do so, it is responding like 5
      // seconds afterwards". The measured sequence behind those seconds:
      //
      //   1. mousedown on Check pulls focus off the answer box, so the box's
      //      BLUR fires first and starts submitAnswer - a server action.
      //   2. click runs this function, which awaited the SAME request (that is
      //      what saveAnswer's de-duplication does, and it is right: one write,
      //      one wrong_count increment).
      //   3. Next serialises server actions per router, so that request also
      //      sits behind whatever else this screen has in flight - the next
      //      question's prefetch, advanceSessionIndex, getCommunityStats.
      //   4. Every visible consequence of the press - the verdict banner, the
      //      latch, the explanation, the struck value - was below the await.
      //
      // So the screen was byte-for-byte identical to before the press until
      // the whole queue drained, and the student pressed Check again.
      //
      // GRADED HERE, and that is not a second opinion: isAnswerCorrect is the
      // one function that decides this in the product, and submitAnswer on the
      // server calls it with the same two strings - the typed value and this
      // question's own correct_answer, which getQuestionBundle already sent to
      // this screen (revealCorrect and answeredCorrectly below have always
      // read it). The local verdict and the stored verdict cannot disagree,
      // because there is only one grader. Multiple choice has judged itself
      // this way all along; this is the grid-in catching up.
      const isCorrect = isAnswerCorrect("spr", typed, question.correctAnswer);
      // Read before the list below learns this value: a wrong value already
      // judged in this visit is not a second miss.
      const countThisMiss = !wrongChoices.includes(typed);
      // Kept so a failed write can put this session's tally back exactly as it
      // was, rather than leaving a row for an answer the server never got.
      const rowBefore = results.find((r) => r.questionId === question.id) ?? null;
      recordResult(question, isCorrect);
      if (!isCorrect) setWrongChoices((prev) => (prev.includes(typed) ? prev : [...prev, typed]));
      // RIGHT OR WRONG, an answer was just judged. This one line is what puts
      // the "Not quite" banner and the explanation back on screen after a
      // missed grid-in, and it latches nothing: the box below stays open and
      // the correct value stays hidden, because those read `checked`.
      setAttempted(true);
      // ONLY ON A RIGHT ANSWER. handleCheck opens with `if (checked) return`,
      // so latching this on a miss killed the button for that question for
      // ever: the student erases 3/4, types 0.75, presses Check, and nothing
      // happens again with nothing on screen to say why.
      //
      // A multiple-choice miss was always fine, because picking a different
      // option resets `checked`. A grid-in has no option to re-pick, so
      // nothing ever reset it. PastPaperRunner's grid-in branch already leaves
      // the box open on a miss; this now matches it.
      setChecked(isCorrect);
      // AND THE WRITE LEAVES ON THIS LINE, in the same tick as the press
      // (CLAUDE.md non-negotiable #5 - the answer reaches the server the
      // moment it is given, and "optimistic" must never quietly become "save
      // later"). The await now lives inside its own call so it can only hold
      // up itself: saveAnswer still de-duplicates against the blur above, so
      // this is one request, and it is already on its way before the browser
      // paints the verdict.
      const questionId = question.id;
      const number = index + 1;
      // The attempt as this screen held it before the press, for a failed
      // write to give back - see the catch below.
      const attemptBefore = attempt;
      void (async () => {
        try {
          const stored = await saveAnswer(questionId, typed, countThisMiss);
          // ONLY ONTO THIS QUESTION'S ATTEMPT (CLAUDE.md #5). Check, then a
          // cached Next to another grid-in, and this used to land on the next
          // question - stamping this value as ITS stored answer. Type the same
          // value there and leave without Check, and flushPendingAnswer
          // skipped the save as "nothing changed": an answer given and never
          // sent. The cached copy of this question already holds the value -
          // saveAnswer goes through submitSequenced, which patched it before
          // the write left.
          if (shownIdRef.current === questionId) {
            setAttempt((prev) =>
              prev ? { ...prev, selectedChoice: typed, isCorrect: stored.isCorrect } : prev
            );
          }
        } catch {
          // TAKE THE VERDICT BACK. A lost request is the normal case on Uzbek
          // mobile data, and the screen must not keep a green "Correct" over
          // an answer question_attempts never received - that is the silent
          // loss every other write on this screen already refuses to commit.
          // Everything goes back to how it was a moment before the press, and
          // the tagged banner says which answer needs giving again.
          //
          // The verdict is taken back only while this question is on screen;
          // after a move it would un-settle the next one. The tally row and
          // the banner below are keyed by question, so they are right
          // wherever the student is, and the cached copy was dropped by
          // submitSequenced.
          //
          // THE STORED ANSWER GOES BACK TOO. Check, then Next and Previous
          // through the cache, shows this question from the copy
          // submitSequenced patched with the typed value before the write
          // left - so the attempt on screen claims the server holds it. Left
          // like that, leaving compares the box with that claim, finds them
          // equal and skips the re-send (flushPendingAnswer): an answer given
          // and never stored, with only the red banner to say so. Only an
          // attempt claiming this press's value is put back; anything else
          // there is not this press's to undo. The bookmark and saved flags
          // stay as they are now.
          if (shownIdRef.current === questionId) {
            setChecked(false);
            setAttempted(false);
            setAttempt((prev) =>
              prev && prev.selectedChoice === typed
                ? {
                    ...prev,
                    selectedChoice: attemptBefore?.selectedChoice ?? null,
                    isCorrect: attemptBefore?.isCorrect ?? null,
                  }
                : prev
            );
          }
          setResults((prev) =>
            rowBefore ? mergeResult(prev, rowBefore) : prev.filter((r) => r.questionId !== questionId)
          );
          setSaveFailure({ questionId, number });
        }
      })();
      return;
    } else {
      // The same rule as answerWaiting below: an answer the student crossed out
      // after picking it is not their answer.
      if (!pendingChoice || eliminated.has(pendingChoice)) return;
      // Which tap this Check judges - see unsentCheck.
      checkedPickRef.current =
        latestPickRef.current?.questionId === question.id ? latestPickRef.current : null;
      const mcqCorrect = isAnswerCorrect("mcq", pendingChoice, question.correctAnswer);
      recordResult(question, mcqCorrect);
      // THE VERDICT IS WRITTEN HERE NOW - the tap saved only a pick. A choice
      // already judged wrong in this visit is not a second miss.
      //
      // WHEN IT FAILS, the pick and its verdict stay on screen (unlocking would
      // let the student guess), the row leaves the tally until the server has
      // it, and one tap sends it again. It used to turn a green "Correct" into
      // a red "Not quite" and keep counting an answer never stored.
      {
        const checkedId = question.id;
        const checkedChoice = pendingChoice;
        const number = index + 1;
        void submitSequenced(checkedId, checkedChoice, { count: !wrongChoices.includes(checkedChoice) })
          .then(({ isCorrect }) => {
            if (shownIdRef.current === checkedId) {
              setAttempt((prev) => (prev ? { ...prev, selectedChoice: checkedChoice, isCorrect } : prev));
            }
          })
          .catch(() => {
            setResults((prev) => prev.filter((r) => r.questionId !== checkedId));
            if (shownIdRef.current === checkedId) setUnsentCheck({ questionId: checkedId, choice: checkedChoice });
            setSaveFailure({ questionId: checkedId, number });
          });
      }
      if (!mcqCorrect) {
        setWrongChoices((prev) => (prev.includes(pendingChoice) ? prev : [...prev, pendingChoice]));
      }
      // Fire and forget: below the 30-response threshold this is just null and
      // nothing renders, so there is nothing to wait on before revealing. The
      // reply is dropped if the student has moved on - a cached Next is now
      // instant, so Check-then-Next would otherwise paint this question's
      // percentages on the next question's choices.
      const checkedId = question.id;
      void cachedCommunityStats(checkedId)
        .then((stats) => {
          if (shownIdRef.current === checkedId) {
            setCommunityStats(stats);
            setCommunityReadFor(checkedId);
          }
        })
        .catch(() => {});
    }
    setChecked(true);
    // Multiple choice only - the grid-in branch above has already returned.
    // Both flags together here, because a checked multiple-choice answer both
    // settles the question and produces a verdict.
    setAttempted(true);
  }

  // Everything the body of the screen is showing about the CURRENT question,
  // dropped in one synchronous step.
  //
  // Extracted because goTo had it and handleRestart did not, which is the
  // whole bug: "Practice this set again" set the index back to 0 and left the
  // last question rendered - stem, pick, revealed answer and green banner -
  // underneath a header that already read "Question 1 of N", for as long as
  // question 1's refetch took. Copying the six lines into the second caller
  // would have been the same mistake waiting to happen a third time.
  function clearQuestionView() {
    // Nothing is on screen now, so the load effect must fetch and show
    // whatever question it is asked for next.
    shownIdRef.current = null;
    setQuestion(null);
    setAttempt(null);
    setPendingChoice(null);
    setSprValue("");
    setChecked(false);
    // Or the previous question's banner and explanation would still be up
    // under the next question's number for as long as its fetch takes.
    setAttempted(false);
    setCommunityStats(null);
  }

  // Set by a move and released DOUBLE_TAP_MS later. A lock that expires
  // rather than a timestamp: nothing here reads the clock.
  const moveLockRef = useRef(false);
  function movedTooRecently(): boolean {
    if (moveLockRef.current) return true;
    moveLockRef.current = true;
    window.setTimeout(() => {
      moveLockRef.current = false;
    }, DOUBLE_TAP_MS);
    return false;
  }

  // MOVING TO ANOTHER QUESTION NEVER TEARS THE SCREEN DOWN.
  //
  // Every move used to null the question, and the screen answered a null
  // question with a bare "Loading…" in place of everything - the top bar, the
  // progress strip, Previous and Next, and an open calculator, whose unmount
  // destroyed the student's graph. Even a question already in the cache paid
  // for that: it was only applied after the teardown had been painted.
  //
  // Now a cached question is shown in this same event, in one render, and
  // nothing unmounts. One that is not cached clears only the body to a loading
  // outline (never the old stem under the new number) and is asked for right
  // here, BEFORE the position write: Next 16 runs server actions one at a
  // time, so whatever is sent first is answered first, and the question is
  // what the student is waiting for.
  function goTo(newIndex: number) {
    if (newIndex < 0 || newIndex >= questionIds.length) return;
    // ALREADY HERE. The navigator lists the question on screen too, and a tap
    // on it is not a move. Followed through, it reset this question's clock,
    // its struck wrong picks and a wrong pick's verdict - and when its cached
    // copy had been dropped (a failed write does that), it cleared the body to
    // the loading outline for good, because neither currentId nor
    // loadAttempt changes and the load effect never runs again.
    if (newIndex === index) return;
    // The second tap of a double tap, not a second decision - see
    // DOUBLE_TAP_MS. Checked before anything happens.
    if (movedTooRecently()) return;
    // FIRST, and deliberately not awaited: navigation must not sit behind a
    // round trip on a phone, and the answer leaves on this line (CLAUDE.md
    // #5). submitSequenced still orders it behind any earlier write, so the
    // database ends up agreeing with the order the student answered in.
    void flushPendingAnswer();
    const targetId = questionIds[newIndex];
    setIndex(newIndex);
    clock.resetQuestion();
    setWrongChoices([]);
    // A new question's explanation must open collapsed on a phone, never
    // inherit the last question's sheet sitting open over the new stem.
    setExplanationExpanded(false);
    const cached = bundleCache.current.get(targetId);
    if (cached) {
      showBundle(cached);
    } else {
      // Left alone, the header number, the progress dashes and the action
      // bar's "N of total" would move to the new question at once while the
      // old stem, pick and even a "Correct" banner stayed under them until
      // the fetch landed. The load effect shows the question when it does.
      clearQuestionView();
      void loadBundle(targetId).catch(() => {
        // The load effect is waiting on this same request and owns failure:
        // it puts up the did-not-load card.
      });
    }
    // Best-effort position sync - see advanceSessionIndex's own comment for
    // why this does not block navigation on the round trip. Sent after the
    // question, never ahead of it.
    if (session?.id) void advanceSessionIndex(session.id, session.section, newIndex);
  }

  // Async: a question-bank run waits on recordCheckpoint - a real server
  // write, not the fire-and-forget sync calls elsewhere on this screen -
  // before the summary appears, so by the time a student sees "Session N
  // complete" the row is (or, on a failed write, honestly is not) already on
  // the Performance page. The Finish button says "Saving…" while it waits.
  async function handleAdvance(force = false) {
    if (isLast) {
      // The second tap of a double tap on the second-to-last question's Next
      // arrives here, on Finish, and must not end the set.
      if (movedTooRecently()) return;
      if (finishingRef.current) return;
      // Questions left blank are asked about first (F-012).
      if (!force) {
        const answered = new Set(results.map((r) => r.questionId));
        const firstBlank = questionIds.findIndex((id) => !answered.has(id));
        const blank = questionIds.filter((id) => !answered.has(id)).length;
        if (blank > 0 && firstBlank !== -1) {
          setFinishCheck({ blank, firstBlank });
          return;
        }
      }
      finishingRef.current = true;
      // THE TAP IS ANSWERED BEFORE ANYTHING IS AWAITED. It used to change
      // nothing on screen for two serialised server actions; finishingRef
      // swallowed the repeat taps without a sign, so the button looked dead
      // at the most rewarding moment of the session.
      setFinishing(true);
      // AWAITED here, unlike in goTo. The checkpoint written below is the
      // permanent record on the Performance page, so the last question's
      // answer has to be in the tally before it is written - and `results` in
      // this closure is the state as it was when this handler was created, so
      // the row comes back from the flush rather than being read back out of
      // state that has not re-rendered yet.
      const flushed = await flushPendingAnswer();
      const finalResults = flushed ? mergeResult(results, flushed) : results;
      // AND EVERY SAVE STILL QUEUED HERE HAS LANDED. A pick waiting behind a
      // slow one sits in this page's own queue, not in Next's, so the
      // checkpoint below used to overtake it: the Performance row, built from
      // the server's rows, was written one answer short and never corrected.
      // The queue never rejects (see submitSequenced), and "Saving" is
      // already on the button.
      await submitQueueRef.current;
      // Endless used to skip the summary screen entirely and roll straight
      // into the next batch - see isEndless's own comment on
      // PracticeSessionMeta for why that is reversed now. The owner then
      // asked to widen checkpoint-saving itself past Endless: "why it has to
      // be endless session, it does not have to be... student should be able
      // to see his performance here" even off a 10-question set. So every
      // real practice session (session?.id is only set for the question-bank
      // route - Saved/Mistakes never pass `session` at all, so they still
      // never write one) records a checkpoint when it reaches its own last
      // question, fixed-length or Endless alike, sized to however many
      // questions were actually answered in this batch. A failed checkpoint
      // write must never block the student from seeing their summary or
      // continuing to practice, so it is caught here rather than thrown;
      // checkpointSaved just tells SessionSummary whether to offer the
      // Performance link.
      //
      // ...unless this is a replay of a run that already finished once, in
      // which case there is nothing new to record and the row already written
      // must not be rewritten - see replayingRef above. checkpointSaved goes
      // false rather than staying true, so the summary makes no "saved" claim
      // about numbers that were never saved (SessionSummary renders the
      // Performance link only for true).
      //
      // finishSession closes the row out so the next Start or Continue does
      // not have to wait for it to be retired. Revisiting this run's own URL
      // afterwards (the browser's Back button, a reload) lands on the
      // section's filter screen with a "that session is finished" notice -
      // see the practice route - rather than silently drawing a fresh set.
      if (session?.id && replayingRef.current) {
        setCheckpointSaved(false);
        void finishSession(session.id, session.section);
      } else if (session?.id) {
        const { id: sessionId, section } = session;
        // THE CHECKPOINT GOES FIRST, AND THE ROW IS CLOSED AFTER IT SETTLES.
        // Server actions run one at a time, and finishSession used to be
        // sent first - so the summary the student was waiting for queued
        // behind a status flip nobody was looking at. Now they wait for one
        // action, not two, and the row is still always closed.
        //
        // THE SUMMARY STILL WAITS FOR IT. handleRestart decides from
        // checkpointSaved whether a replay may write, so showing the summary
        // before this settles would let a fast "Practice again" overwrite
        // the honest row (tests/flows.test.ts).
        const checkpoint = recordCheckpoint(
          section,
          sessionId,
          finalResults.map((r) => ({ questionId: r.questionId, correct: r.correct }))
        );
        void checkpoint
          .catch(() => false)
          .finally(() => {
            void finishSession(sessionId, section);
          });
        try {
          setCheckpointSaved(await checkpoint);
        } catch {
          setCheckpointSaved(false);
        }
      }
      setFinishing(false);
      setFinished(true);
      return;
    }
    goTo(index + 1);
  }

  function handleRestart() {
    finishingRef.current = false;
    // Everything after this point in this mount is a replay of a run that has
    // already been recorded once - see replayingRef's own comment.
    //
    // Conditional on the record having actually been written. If the first
    // finish's checkpoint write failed (a dropped request on a phone changing
    // cell tower), there is no row for this run and nothing to protect, so the
    // replay is allowed to write the one the student is owed. The flag only
    // ever stops a SECOND write over a good first one.
    replayingRef.current = checkpointSaved === true;
    setResults([]);
    setFinished(false);
    setIndex(0);
    clock.resetQuestion();
    setWrongChoices([]);
    // Deliberately no flush here: the run is finished and already recorded.
    // Question 1 is normally still cached, and is then shown at once, the
    // same way goTo shows a cached question.
    const first = bundleCache.current.get(questionIds[0]);
    if (first) showBundle(first);
    else clearQuestionView();
    setExplanationExpanded(false);
    // AND RE-TRIGGER THE FETCH THIS JUST INVALIDATED, when it was not cached.
    //
    // clearQuestionView drops the rendered question so the last one does not
    // sit under "Question 1 of N". But the loading effect is keyed on
    // [currentId, loadAttempt], and when Saved or Mistakes holds exactly ONE
    // question, index is already 0 - currentId does not change, nothing
    // re-fetches, and the screen shows "Loading..." for ever.
    //
    // loadAttempt exists precisely to re-fetch the SAME currentId (it is what
    // "Try again" bumps), so this is the mechanism that already fits.
    setLoadAttempt((n) => n + 1);
  }

  // ONE bookmark, not two.
  //
  // The question surface used to carry two of them: "Mark for review" in the
  // top bar, writing marked_for_review, and a second bookmark icon beside the
  // stem, writing saved. Same gesture, same meaning to a student, two controls
  // and two lists that could disagree - which is the duplicate the owner
  // reported.
  //
  // Both flags are kept because both feed real screens: marked_for_review backs
  // the question bank's "Marked for review" filter, saved backs /app/saved, the
  // sidebar entry and the home card. Collapsing the UI without collapsing the
  // data would have silently emptied whichever list lost its writer, so the one
  // remaining control writes both and they can no longer drift apart.
  const bookmarked = attempt !== null && (attempt.markedForReview || attempt.saved);

  async function toggleBookmark() {
    if (!question || !attempt) return;
    const questionId = question.id;
    const next = !bookmarked;
    setAttempt({ ...attempt, markedForReview: next, saved: next });
    setMarkedMap((prev) => ({ ...prev, [questionId]: next }));
    // The cached copy learns it in the same tick, so coming back to this
    // question shows the star the student just set - without the round trip
    // that deleting the copy used to cost.
    patchCachedAttempt(questionId, (cached) => ({ ...cached, markedForReview: next, saved: next }));
    // Saved the moment it is given, never on unmount (CLAUDE.md #5).
    try {
      await Promise.all([setMarkedForReview(questionId, next), setSaved(questionId, next)]);
    } catch {
      // ROLLED BACK AND SAID OUT LOUD, the same as every other write on this
      // screen. This used to be a bare await behind `void toggleBookmark()`,
      // so on a dropped request the star filled in, the student moved on
      // believing the question was bookmarked, and it was not in /app/saved -
      // no message, no revert, no retry. setSaved throws on error, so the
      // failure was there to be caught; nothing was catching it.
      //
      // The screen's own star is put back only if this question is still the
      // one on it - a cached Next is instant now, so the failure can land on
      // the next question, whose star it would otherwise flip. The cached
      // copy is put back either way.
      if (shownIdRef.current === questionId) {
        setAttempt((prev) => (prev ? { ...prev, markedForReview: !next, saved: !next } : prev));
      }
      setMarkedMap((prev) => ({ ...prev, [questionId]: !next }));
      patchCachedAttempt(questionId, (cached) => ({ ...cached, markedForReview: !next, saved: !next }));
      setSaveFailure({ questionId, number: index + 1 });
    }
  }

  // Try again on the did-not-load card asks the server again. A request that
  // hung - the case the 15s timeout exists for - is still sitting in
  // bundleRequests, and loadBundle would hand that same dead request back, so
  // it is forgotten first.
  function retryLoad() {
    bundleRequests.current.delete(currentId);
    setLoadAttempt((n) => n + 1);
  }

  function toggleEliminate(label: string) {
    // Reads the REF, not the state variable. eliminatedMap in this closure is
    // whatever it was at the last render, so two crosses in quick succession
    // both computed from the same starting point and the second silently undid
    // or repeated the first - the "I crossed it once and it crossed, uncrossed
    // and crossed again" behaviour. The ref is updated synchronously below, so
    // every click builds on the click before it however fast they come.
    //
    // Still computed outside the state updater: updater functions must stay
    // pure (React may invoke one more than once), and a network call is not
    // something to risk firing twice from inside one.
    const current = new Set(eliminatedMapRef.current[currentId] ?? []);
    if (current.has(label)) {
      current.delete(label);
    } else {
      current.add(label);
    }
    const forQuestion = [...current];
    eliminatedMapRef.current = { ...eliminatedMapRef.current, [currentId]: forQuestion };
    setEliminatedMap(eliminatedMapRef.current);
    // Best-effort sync - see toggleSessionEliminated's own comment.
    if (session?.id) void toggleSessionEliminated(session.id, session.section, currentId, forQuestion);
  }

  // AN ANSWER THAT IS GIVEN AND NOT JUDGED YET. The yellow button is Check then.
  // After a verdict, and when there is nothing to check, it moves on.
  const answerWaiting =
    question !== null &&
    !checked &&
    !attempted &&
    (question.questionType === "mcq"
      ? pendingChoice !== null && !eliminated.has(pendingChoice)
      : sprValue.trim() !== "");

  function handleNext() {
    if (!answerWaiting) {
      void handleAdvance();
      return;
    }
    // Check takes the same short lock a move does. The second tap of a double
    // tap lands when the button already says Next, and would skip the very
    // result it asked for.
    if (movedTooRecently()) return;
    void handleCheck();
  }

  // Students drilling a 100-question set work far faster on the keyboard than
  // with a mouse, and the real Bluebook app supports the same muscle memory.
  useEffect(() => {
    if (finished) return;
    // An open dialog owns its keystrokes: Enter in the bug-report box used to
    // move the question on behind it, and a, b, c, d answered it.
    if (bugOpen || vocabOpen || navOpen) return;
    function onKey(event: KeyboardEvent) {
      // The explanation covers the question on a phone. On a computer it stands
      // beside it, and there Enter still means Next.
      if (explanationExpanded && !window.matchMedia("(min-width: 64rem)").matches) return;
      const target = event.target as HTMLElement | null;
      // A keystroke typed into the calculator or the reference sheet belongs
      // to that panel. Desmos types into a hidden <textarea>, and without this
      // guard pressing Enter to evaluate an expression advanced the question
      // behind the panel instead. [Agent 1 - exam chrome]
      if (target?.closest("[data-exam-panel]")) return;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) {
        // The answer box and nothing else: Enter in a note is a new line, and
        // in the box for a question to the AI it sends that question.
        if (target?.id === "spr-answer" && event.key === "Enter" && !event.repeat) {
          event.preventDefault();
          // A phone's keyboard covers the half of the screen the result is on.
          if (window.matchMedia("(pointer: coarse)").matches) target.blur();
          if (answerWaiting || attempted) handleNext();
        }
        return;
      }
      // A focused button or link owns its own Enter and Space. An answer is the
      // exception. After a click on B the letters still pick and the arrows
      // still move, and Enter on the answer that is already picked checks it.
      if (tag === "BUTTON" || tag === "A" || tag === "SELECT") {
        if (!target?.closest(".exam-choice-region")) return;
        const look = target.dataset.choice;
        if (event.key === "Enter" && (!look || look === "neutral")) return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Enter") {
        event.preventDefault();
        // Not while the key is held down: it would check, move on, and check
        // again.
        if (!event.repeat && (answerWaiting || attempted)) handleNext();
        return;
      }
      if (event.repeat) return;
      if (event.key === "ArrowRight" && !isLast) {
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
      // A wrong answer leaves the others open, to the keys as to a finger.
      // handlePick itself refuses once the right one is found.
      if (keyIndex !== -1 && question?.questionType === "mcq" && question.choices) {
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
        continueHref={session?.continueHref ?? book?.next?.href ?? null}
        continueNote={book?.next?.note}
        reusingAnswered={session?.reusingAnswered ?? false}
        remainingUnseen={session?.remainingUnseen ?? 0}
        poolIsUnseen={session?.poolIsUnseen ?? true}
        checkpointSaved={session?.id ? checkpointSaved : undefined}
        // One time for the set, the same the clock counted (F-055).
        totalSeconds={clock.totalSeconds()}
      />
    );
  }

  // NO EARLY RETURN WHILE A QUESTION LOADS. There used to be one here, taken
  // whenever the question was null - which every move made it - and it
  // replaced the whole surface with a bare "Loading…": the top bar, the dash
  // strips, Previous and Next, and an open calculator, whose unmount
  // destroyed the student's graph. The surface below always renders now, and
  // only its body row switches to the loading or did-not-load block.
  //
  // Only the CURRENT question's most recent attempt counts as failed. A tag
  // left over from a question the student has since moved past, or from the
  // try that Try again already superseded, must never sit over a load that
  // is still honestly in progress.
  const loadFailed =
    !question &&
    loadFailure !== null &&
    loadFailure.questionId === currentId &&
    loadFailure.attempt === loadAttempt;

  // Computed locally, the same way the per-choice Correct/Incorrect badge
  // already is, rather than trusted from attempt.isCorrect: that field is set
  // by whichever submitAnswer() response resolves last, and on a slow
  // connection a rapid re-pick before Check can resolve out of order. Reading
  // it here could show "Not quite" over a choice the badge marks Correct.
  const answeredCorrectly =
    checked &&
    question !== null &&
    isAnswerCorrect(
      question.questionType,
      question.questionType === "spr" ? sprValue : (pendingChoice ?? ""),
      question.correctAnswer
    );
  // Per-question allotment for this run's timing mode, derived from THIS
  // question's section, difficulty and type rather than a flat number - a hard
  // grid-in is not worth the same as an easy multiple-choice. Null whenever the
  // run is untimed, or whenever this screen is being used by Saved/Mistakes,
  // which pass no session at all.
  const allotment =
    session && question
      ? allotmentSeconds(session.timingMode, question.section, question.difficulty, question.questionType)
      : null;
  // The mode's own name travels with the number. "1:12 left" is meaningless on
  // its own - the whole premise of the modes is that this same question is
  // worth a different allowance in each of them.
  const timingModeLabel = session
    ? (TIMING_MODES.find((m) => m.value === session.timingMode)?.label ?? "Timed")
    : "Timed";

  // ONLY when the student finds it themselves. It used to also fire after two
  // wrong attempts, which is why the answer was still being handed over in the
  // question bank - two misses on a four-option question is most of the way to
  // guessing, and printing "Correct answer: D" at that point ends the thinking.
  // Wrong picks stay struck instead, so the board narrows as they work.
  const revealCorrect = answeredCorrectly;

  // The section the surface is dressed for: the question on screen, or - while
  // the next one loads and `question` is null - the last one shown. Reading
  // it off `question` alone made the label and the Math tools vanish for the
  // length of every fetch. Null only before the very first question of a
  // Saved or Mistakes list, which pass no session to learn it from.
  const surfaceSection = question?.section ?? shownSection;
  const sectionName =
    surfaceSection === "math" ? "Math" : surfaceSection === "rw" ? "Reading & Writing" : null;
  // One whole line with slots, never glued from parts: Uzbek puts the number
  // first ("3-mashg'ulot").
  const moduleLabel = book
    ? book.label
    : session
      ? t("{section}, session {n}", { section: sectionName ?? t("Practice"), n: session.number })
      : (sectionName ?? t("Practice"));
  // The calculator and the reference sheet belong to the Math modules, exactly
  // as they do in Bluebook. On a 375px Reading & Writing screen the passage
  // and the question need every pixel the strip is not already using.
  const mathTools = surfaceSection === "math";

  // Where the question stands on the page. The calculator, docked, takes the
  // left of a wide screen or the lower part of a phone, and this gives way.
  const column = `flex min-h-0 min-w-0 flex-1 flex-col ${
    calculatorOpen && mathTools && calculatorDocked ? CALCULATOR_ROOM : ""
  }`;

  return (
    // The question has the whole screen, over the menu: the strip with the time,
    // the page, and the strip with the yellow button. Only the page scrolls, so
    // both strips are always where the thumb left them.
    //
    // exam-surface sets the arrow as the cursor for all of it. It has to be here
    // and not on QuestionBody alone, or the time keeps the browser's I-beam and
    // the I-beam stops meaning "this text can be marked".
    <div
      ref={containerRef}
      // tabIndex -1 makes this focusable by script but keeps it out of the
      // Tab order. It is the landing point the effect above moves focus to
      // when a new question arrives - see that comment for why focus was
      // being lost in the first place.
      tabIndex={-1}
      // The white page. A question out of a book stands on the book's own paper,
      // which the book's route has already set around this.
      data-paper={book ? undefined : "page"}
      className="exam-surface fixed inset-0 z-50 flex flex-col bg-canvas outline-none"
    >
      {finishing && <FinishingOverlay label={t("Saving your results")} />}
      {finishCheck && (
        <FinishCheck
          blank={finishCheck.blank}
          firstBlankNumber={numberOf(finishCheck.firstBlank)}
          onGoTo={() => {
            const to = finishCheck.firstBlank;
            setFinishCheck(null);
            goTo(to);
          }}
          onFinish={() => {
            setFinishCheck(null);
            void handleAdvance(true);
          }}
        />
      )}
      {/* Screen reader users move by heading before anything else, and this is
          the core screen of the product. Hidden, because the question itself is
          the heading on screen. It is also the name read out by the focus move
          above, so Next is heard as "Question 4 of 25". */}
      <h1 className="sr-only">
        {book
          ? t("Question {n}, {position} of {total} in this set", {
              n: numberOf(index),
              position: index + 1,
              total: questionIds.length,
            })
          : t("Question {n} of {total}", { n: numberOf(index), total: questionIds.length })}
      </h1>
      <ExamTopBar
        backHref={backHref ?? returnHref}
        moduleLabel={moduleLabel}
        // The clock of the whole set, not of one question - see totalSeconds.
        clock={clock}
        // A Question Bank set has its own rule: untimed shows no clock, timed
        // shows only the countdown beside the question. Saved, Mistakes and
        // the books keep the clock of the whole set.
        showClock={!session}
        timerPaused={timerPaused}
        onToggleTimerPause={() => setTimerPaused((v) => !v)}
        timerHidden={timerHidden}
        onToggleTimerHidden={() => setTimerHidden((v) => !v)}
        tools={
          mathTools
            ? {
                calculatorOpen,
                onToggleCalculator: () => {
                  setCalculatorEverOpened(true);
                  setCalculatorOpen((v) => !v);
                },
                referenceOpen,
                onToggleReference: () => setReferenceOpen((v) => !v),
              }
            : null
        }
        onAddVocab={surfaceSection === "rw" ? () => setVocabOpen(true) : undefined}
        focusActive={focus.active}
        onToggleFocusMode={() => (focus.active ? focus.exit() : focus.enter())}
        onBugReport={() => setBugOpen(true)}
        interruptions={focus.interruptions}
        bannerVisible={focus.bannerVisible}
        onDismissBanner={focus.dismissBanner}
        // A book has one colour of paper, and its printed strip has no ridge.
        pageSwitch={!book}
      >
        {!book && <RidgeLine done={index} total={questionIds.length} />}
      </ExamTopBar>

      {/* ONLY THIS ROW CHANGES WHILE A QUESTION LOADS. The two strips, the
          calculator and the reference sheet all stay mounted and where they
          were - see goTo. question-page is what the watermark stands on. */}
      <div ref={pageRef} className="question-page relative flex min-h-0 flex-1">
        {question && attempt ? (
          <>
            <div className={column}>
              <QuestionBody
                question={question}
                selectedChoice={pendingChoice}
                sprValue={sprValue}
                sprVerdict={checked ? (answeredCorrectly ? "correct" : "incorrect") : null}
                eliminated={eliminated}
                // Locked only once they have it right. See handlePick.
                locked={checked && answeredCorrectly}
                revealAnswer={checked && revealCorrect ? question.correctAnswer : null}
                // Every wrong pick so far stays struck, not just the latest one.
                wrongChoices={wrongChoiceSet}
                onPick={handlePick}
                onSprChange={(next) => {
                  setSprValue(next);
                  // A VERDICT MUST NOT OUTLIVE THE ANSWER IT WAS ABOUT. The same
                  // rule as handlePick's: after a miss, "Not quite" stayed up
                  // over the new answer while the student was typing it.
                  //
                  // `checked` is left alone. It keeps a CORRECT answer settled,
                  // and a settled question never reaches this handler.
                  setAttempted(false);
                }}
                // Blur is the invariant that holds: a draft can only exist if the
                // student focused the box, and every way out of it blurs it first.
                // saveAnswer de-duplicates, so blur-then-Check is still one write.
                onSprBlur={saveTypedPick}
                onToggleEliminate={toggleEliminate}
                eliminateVisible={eliminateVisible}
                headerBar={
                  <QuestionHeaderBar
                    questionNumber={numberOf(index)}
                    marked={bookmarked}
                    onToggleMark={() => void toggleBookmark()}
                    eliminateVisible={eliminateVisible}
                    onToggleEliminateVisible={() => setEliminateVisible((v) => !v)}
                    crossOutAvailable={question.questionType !== "spr" && !checked}
                    onReport={() => setBugOpen(true)}
                    countdown={
                      allotment !== null ? (
                        <LiveTimingChip clock={clock} allottedSeconds={allotment} modeLabel={timingModeLabel} />
                      ) : undefined
                    }
                  />
                }
                splitResizable
                sprHint={question.own?.hint}
                sprTakesList={question.own?.takesList === true}
                sprNumbersOnly={!question.own}
                // How many students picked each answer - only once this student
                // has found the right one (the owner, Jan 2), so the numbers
                // never point the way while they work.
                choicePercents={
                  answeredCorrectly && question.questionType === "mcq" && communityStats && communityReadFor === question.id
                    ? Object.fromEntries(communityStats.map((stat) => [stat.choice, stat.percent]))
                    : null
                }
                // Highlights and notes are kept by bank question, so a question
                // that stands only in a book is drawn without them.
                renderHtml={question.own ? undefined : ({ html, block, className }) => (
                  <AnnotatableHtml
                    // New question, new offset space - remount rather than repaint.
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
                // and from the stem together - a student looking for what they
                // wrote does not care which half of the screen it came from.
                notesPanel={
                  question.own ? null : <NotesPanel
                    annotations={annotations}
                    focusId={noteFocus?.id ?? null}
                    focusKey={noteFocus?.nonce ?? 0}
                    // A card opened on a mark that was still saving keeps its
                    // key, draft and pending save when the mark's stored id
                    // arrives - see handleSaveHighlight.
                    renamedIds={renamedAnnotationIds}
                    onChangeNote={(id, note) => void handleSaveNote(id, note)}
                    onRemoveNote={(id) => {
                      void handleSaveNote(id, "");
                      // Deleting the note this card is focused on has to release
                      // that focus too, or the empty card it leaves behind keeps
                      // matching NotesPanel's "id === focusId" test and never
                      // clears.
                      setNoteFocus((prev) => (prev?.id === id ? null : prev));
                    }}
                  />
                }
                // The question's details, one quiet line over it, where
                // oneprep.com puts them (the owner, Jan 2). It opens only once
                // the student has found the right answer - the same moment
                // the right choice turns green - so the topic and "Hard" never
                // steer them while they work (the owner: "it should not
                // manipulate the students"). A student who never finds it can
                // still read it all in the explanation's Question info tab.
                // For a book question, where it is printed follows, for a
                // student with the book open too.
                beforeStem={
                  <>
                    <QuestionMetaLine
                      section={question.section}
                      domain={question.domain}
                      skill={question.skill}
                      difficulty={question.difficulty}
                      id={question.own ? undefined : question.id}
                      source={question.own ? undefined : t("College Board")}
                      shown={answeredCorrectly}
                    />
                    {question.own && <p className="-mt-2 mb-2 text-sm text-text-3">{question.own.place}</p>}
                  </>
                }
              >
                {/* A highlight, note or removal the server did not take. Shown on
                    the question it is about: the mark has already been taken back
                    (or, for a recolour or note, kept on screen but not stored), so
                    this is the only thing that says why. It clears the next time
                    the student highlights on this question. */}
                {/* Read, and too few answers to show honestly (under 30 - see
                    getCommunityStats). Said once, quietly, instead of bars
                    built on two or three students. */}
                {answeredCorrectly &&
                  question.questionType === "mcq" &&
                  !question.own &&
                  communityReadFor === question.id &&
                  communityStats === null && (
                    <p className="animate-rise mt-4 text-sm text-text-3">
                      {t("How many students picked each answer shows here once 30 students have answered it.")}
                    </p>
                  )}
                {annotationFailure?.questionId === currentId && (
                  <p
                    role="alert"
                    className="mt-6 rounded-card border border-red/40 bg-red/10 px-4 py-3 text-base text-red"
                  >
                    {t(annotationFailure.message)}
                  </p>
                )}
              </QuestionBody>
            </div>

            {/* Mounted once an answer has been JUDGED, not once the question has
                settled: a student who got a grid-in wrong is the one who most
                needs the official explanation. Keyed by question, because which
                answer is open inside it has to start again on a new one. */}
            {attempted && (
              <ExplanationPanel
                key={question.id}
                question={question}
                solution={question.own?.solution ?? book?.solutions[question.id]}
                selectedChoice={pendingChoice}
                communityStats={communityStats}
                expanded={explanationExpanded}
                onClose={() => setExplanationExpanded(false)}
                onReport={() => setBugOpen(true)}
              />
            )}
          </>
        ) : (
          // THE QUESTION IS ON ITS WAY, OR DID NOT COME.
          <div className={`${column} overflow-y-auto overscroll-contain`}>
            {loadFailed && loadFailure.locked ? (
              // ON THE MOCK EXAM THEY ARE SITTING. Practice sends the answer
              // with the question, so it stays closed until the mock is over -
              // see src/lib/exam-containment.ts. No Try again: it would be
              // refused the same way every time.
              <div
                className="flex flex-1 flex-col items-center justify-center gap-5 px-5 py-12 text-center"
                role="status"
              >
                <div className="max-w-sm">
                  <p className="text-lg font-medium text-text">{t("This question is on your mock exam")}</p>
                  <p className="mt-2 text-base text-text-2">
                    {t(
                      "You have a mock exam open with this question in it, so practice keeps it closed for now. It opens again when you finish the mock, or a day after you last worked on it. Every answer you have already given is saved."
                    )}
                  </p>
                </div>
                {index < questionIds.length - 1 && (
                  <button
                    type="button"
                    onClick={() => goTo(index + 1)}
                    className="flex min-h-11 w-full max-w-sm items-center justify-center rounded-control bg-blue-button px-5 text-base font-medium text-on-accent hover:brightness-110 sm:w-auto"
                  >
                    {t("Skip to the next question")}
                  </button>
                )}
              </div>
            ) : loadFailed ? (
              <div
                className="flex flex-1 flex-col items-center justify-center gap-5 px-5 py-12 text-center"
                role="alert"
              >
                <div className="max-w-sm">
                  <p className="text-lg font-medium text-text">{t("This question did not load")}</p>
                  <p className="mt-2 text-base text-text-2">
                    {t("This is usually the connection. Every answer you have already given is saved; none of them are lost.")}
                  </p>
                </div>
                {/* Column-first: two 44px targets side by side on a 375px phone
                    leave neither room for its label. */}
                <div className="flex w-full max-w-sm flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    onClick={retryLoad}
                    className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 text-base font-medium text-on-accent hover:brightness-110"
                  >
                    {t("Try again")}
                  </button>
                  {/* NEVER A DEAD END. Try again re-calls the same action, so
                      anything that fails the same way every time would leave the
                      student stuck on this screen with no way forward. Moving on
                      costs nothing and works whatever the cause. */}
                  {index < questionIds.length - 1 && (
                    <button
                      type="button"
                      onClick={() => goTo(index + 1)}
                      className="flex min-h-11 items-center justify-center rounded-control border border-input-border px-5 text-base text-text-2 hover:text-text"
                    >
                      {t("Skip to the next question")}
                    </button>
                  )}
                  {/* A second, harder escape, and not redundant with Try again. When
                      the cause is a deploy landing while this page was open, the
                      server action id compiled into the loaded bundle no longer
                      exists on the server ("Server Action was not found on the
                      server"), so re-calling that same action fails identically no
                      matter how many times it is pressed. Only fetching the page
                      again gets fresh action ids. Try again is still first because
                      a dropped connection - which it does fix - is the far more
                      common cause on a phone. */}
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="flex min-h-11 items-center justify-center rounded-control px-5 text-base text-text-2 hover:text-text"
                  >
                    {t("Reload the page")}
                  </button>
                </div>
              </div>
            ) : (
              // An outline of the question where it will be. Static rather than
              // pulsing, so reduced motion has nothing to switch off, and nothing
              // in it is pressable.
              //
              // No aria-busy. Some screen readers hold back announcements from
              // inside a busy region until it stops being busy, and this block
              // is removed when the question arrives, never un-busied - so the
              // "Loading question N" status in it could go unspoken.
              <div className="mx-auto w-full max-w-[45rem] px-5 pt-16 pb-10 sm:px-6">
                <p role="status" className="sr-only">
                  {t("Loading question {n}", { n: numberOf(index) })}
                </p>
                <div aria-hidden="true">
                  <div className="flex flex-col gap-3">
                    <span className="h-4 w-full rounded-chip bg-lift" />
                    <span className="h-4 w-full rounded-chip bg-lift" />
                    <span className="h-4 w-3/4 rounded-chip bg-lift" />
                  </div>
                  <div className="mt-7 flex flex-col gap-2.5">
                    {CHOICE_KEYS.slice(0, 4).map((key) => (
                      <div key={key} className="flex h-[3.875rem] items-center gap-4 rounded-choice bg-choice px-4">
                        <span className="h-8 w-8 shrink-0 rounded-full bg-canvas" />
                        <span className="h-3 w-1/2 rounded-chip bg-lift" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mounted from the first time it is opened and kept mounted after that,
            hidden rather than removed: removing it runs DesmosCalculator's
            cleanup, which throws away everything the student has graphed. The
            only gate is that first open, so a student who never taps it never
            downloads it. On a Reading & Writing question in a mixed Saved or
            Mistakes list it is hidden, not removed, so the graph is still there
            on the next Math question.

            `contents` so the wrapper makes no box of its own, and `invisible`
            (visibility:hidden), NOT `hidden` (display:none): ExamScreen
            measured that under display:none Desmos tears its canvas down and a
            reopened calculator shows blank. */}
        {calculatorEverOpened && (
          <div className={calculatorOpen && mathTools ? "contents" : "contents invisible"}>
            <DesmosCalculator
              onClose={() => setCalculatorOpen(false)}
              boundsRef={pageRef}
              docked={calculatorDocked}
              onDockedChange={setCalculatorDocked}
              onPaper={Boolean(book)}
            />
          </div>
        )}
        {mathTools && referenceOpen && (
          <ReferenceSheet onClose={() => setReferenceOpen(false)} boundsRef={pageRef} />
        )}
      </div>

      <ExamActionBar
        onPrevious={() => goTo(index - 1)}
        previousDisabled={index === 0}
        onNext={handleNext}
        // "Saving…" from the tap on Finish until the summary appears - see
        // handleAdvance. Without it that tap changed nothing on screen for as
        // long as the checkpoint took.
        nextLabel={finishing ? "Saving…" : answerWaiting ? "Check" : isLast ? "Finish" : "Next"}
        nextDisabled={finishing}
        positionLabel={t("{position} of {total}", { position: index + 1, total: questionIds.length })}
        // A toggle, not an opener: pressing the same button twice has to undo
        // the first press.
        onOpenNavigator={() => setNavOpen((v) => !v)}
        navigatorOpen={navOpen}
      >
        {/* The result, said out loud. Always here and usually empty: a screen
            reader only speaks about a region it already knew. */}
        <p role="status" className="sr-only">
          {attempted
            ? answeredCorrectly
              ? t("Correct")
              : question?.questionType === "spr"
                ? // A grid-in has nothing to PICK.
                  t("Not quite. Try another answer and check again.")
                : t("Not quite. Pick another answer and check again.")
            : ""}
        </p>
        {/* `attempted`, not `checked`: a missed grid-in never sets `checked` (that
            is what leaves the box open), so on that flag a student with a wrong
            typed answer pressed Check and the screen did not move. */}
        {attempted && (
          <div className="animate-rise order-first flex w-full items-center gap-1 md:order-none md:w-auto md:gap-2">
            <span
              aria-hidden="true"
              className={`mr-auto flex items-center gap-2 text-base font-medium ${
                answeredCorrectly ? "text-green" : "text-red"
              }`}
            >
              {/* The climber reacts (the owner, Jan 2 2027): a step up the
                  trail for a right answer, a hold on the rope for a miss. */}
              <ClimberFigure pose={answeredCorrectly ? "step" : "hold"} className="h-10 w-10 shrink-0" />
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5 shrink-0"
              >
                <path d={answeredCorrectly ? "m5 12.5 4.5 4.5L19 7.5" : "M7 7l10 10M17 7 7 17"} />
              </svg>
              {answeredCorrectly ? t("Correct") : t("Not quite")}
            </span>
            <button
              type="button"
              onClick={() => setExplanationExpanded((v) => !v)}
              aria-expanded={explanationExpanded}
              className="min-h-11 rounded-control bg-surface px-4 text-base text-text hover:bg-lift"
            >
              {t("Explanation")}
            </button>
          </div>
        )}
        {/* Shown wherever the student is now, and NAMING the question it is about
            when that is not the one on screen. Untagged, a late failure from
            question 5 claimed that question 6 had failed. Shown only on question
            5, a dropped answer was silent, because the student had moved on
            before the save could fail. */}
        {saveFailure && (
          <div role="alert" className="order-first flex w-full items-center gap-3 text-base text-red">
            {saveFailure.questionId === currentId &&
            unsentCheck?.questionId === currentId &&
            pendingChoice === unsentCheck.choice ? (
              <>
                <span className="min-w-0 flex-1">{t("That answer did not save. Check your connection and send it again.")}</span>
                <button
                  type="button"
                  onClick={() => void resendCheckedPick()}
                  disabled={resending}
                  className="min-h-11 shrink-0 rounded-control border border-red px-3 text-sm disabled:opacity-60"
                >
                  {resending ? t("Sending…") : t("Send again")}
                </button>
              </>
            ) : saveFailure.questionId === currentId ? (
              <span>{t("That answer did not save. Check your connection and choose again.")}</span>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  {t("Question {n}: that answer did not save.", { n: numberOf(saveFailure.number - 1) })}
                </span>
                {/* One tap to act on it. The answer really is missing, so the
                    message stays for the rest of the set, and without this the
                    only way to clear it was to find that question by hand. */}
                <button
                  type="button"
                  onClick={() => goTo(saveFailure.number - 1)}
                  className="min-h-11 shrink-0 rounded-control border border-red px-3 text-sm"
                >
                  {t("Go to question {n}", { n: numberOf(saveFailure.number - 1) })}
                </button>
              </>
            )}
          </div>
        )}
      </ExamActionBar>

      {navOpen && (
        <QuestionNavigator
          total={questionIds.length}
          numbers={book?.numbers}
          currentIndex={index}
          markedIndexes={markedIndexes}
          answeredIndexes={answeredIndexes}
          onPick={(i) => {
            goTo(i);
            setNavOpen(false);
          }}
          onClose={() => setNavOpen(false)}
        />
      )}

      {/* Inside the surface, never through a portal to <body>: in focus mode the
          surface is the fullscreen element, and anything outside it is simply
          not painted. */}
      <BugReportModal open={bugOpen} onClose={() => setBugOpen(false)} />
      <AddVocabWordModal open={vocabOpen} onClose={() => setVocabOpen(false)} />
    </div>
  );
}

import { notFound, redirect } from "next/navigation";
import { DEFAULT_TIMING_MODE, isTimingMode, type TimingMode } from "@/lib/practice-timing";
import {
  resolveFilteredPool,
  createPracticeSession,
  getResumableSession,
  getSessionAnsweredResults,
  getQuestionBundle,
  type ActiveSession,
} from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

// For difficulty and status only. Their values are fixed tokens the app owns -
// "E"/"M"/"H" and unanswered/correct/incorrect/marked - so a comma can never
// appear inside one and splitting on commas is safe.
function parseList(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const str = Array.isArray(value) ? value[0] : value;
  const list = str.split(",").filter(Boolean);
  return list.length ? list : undefined;
}

// Skills are different, and this is the bug that made Start look dead.
//
// Skill names come from College Board and three of them contain a comma:
// "Lines, angles, and triangles", "Ratios, rates, proportional relationships,
// and units" and "Form, Structure, and Sense". They were written to the URL
// comma-joined and read back with split(","), which shredded those three into
// fragments matching no row in the table - so .in("skill", ...) returned
// nothing and the student got "No questions match this filter" instead of a
// session.
//
// They now travel as one `skills=` parameter each. Next hands back a string for
// a single value and an array for several, so both shapes are accepted, and no
// separator means nothing to collide with.
function parseMulti(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const list = (Array.isArray(value) ? value : [value]).filter(Boolean);
  return list.length ? list : undefined;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// A session is a checkpoint, not a daily limit. It exists to give a student
// frequent feedback and a natural place to stop - like a set in the gym, where
// finishing one earns you the choice of whether to do another. Pressing
// Continue on the summary starts the next session immediately.
//
// Sizes are an allowlist rather than any number the URL happens to carry.
// Before this, the whole filtered pool was sent - 1,697 ids for unfiltered
// Math, which is ~64.6 KB of raw UUID text, a 1,697-button navigator grid, and
// a summary screen no student ever reached. A hand-edited ?len=99999 must not
// be able to bring that back.
const SESSION_SIZES = [10, 25, 50] as const;
const DEFAULT_SIZE = 25;

// "Endless" is not an endless download. It fetches the same batch as a normal
// session and rolls straight into the next one without stopping at a summary,
// so the student experiences uninterrupted practice while the phone never
// holds more than one batch of ids.
const ENDLESS_BATCH = 25;

function parseSession(raw: string | undefined): { size: number; endless: boolean } {
  if (raw === "endless") return { size: ENDLESS_BATCH, endless: true };
  const n = Number(raw);
  if ((SESSION_SIZES as readonly number[]).includes(n)) return { size: n, endless: false };
  return { size: DEFAULT_SIZE, endless: false };
}

// HOW LONG THE PAGE WAITS FOR THE OPENING QUESTION BEFORE IT STOPS WAITING.
//
// The read is part of this page's render, so a read that hung - a stalled
// database connection - held the whole page, top bar and all, until the
// platform's own timeout and then the error page. 4s is many times a normal
// read from the server and far inside the 15s QuestionScreen allows its own
// request (QUESTION_LOAD_TIMEOUT_MS), so past it the page renders with no
// seed and the screen asks for the question itself, with its own timeout and
// its own Try again card - which is exactly what every page did before the
// seed existed. src/app/app/practice/page.tsx waits the same, for the same
// reason.
const OPENING_QUESTION_WAIT_MS = 4_000;

// THE ONE REFUSAL THAT IS NOT A FAULT. assertNotInLiveExam
// (src/lib/exam-containment.ts) refuses a question on the student's live mock
// with exactly this message, and getQuestionBundle passes it on untouched. It
// is expected for as long as a mock is live, so it is logged as information:
// left as an error, every render whose OPENING question sat on the live mock
// wrote one (readOpeningQuestion checks that one id), and a
// real failed read was lost among them. Matched on the whole message, which
// that file owns; tests/fu-practice-late-writes.test.ts reads the message from
// the guard itself, so a change there turns that test red instead of quietly
// logging every lock as an error again.
const LIVE_EXAM_LOCK_MESSAGE = "This question is part of a mock exam you have in progress.";

type QuestionBundle = Awaited<ReturnType<typeof getQuestionBundle>>;

// The run's opening question, or null when it could not be read in time.
//
// NEVER THROWS. getQuestionBundle refuses a question that sits on the
// student's live mock (assertNotInLiveExam), and a refusal here must not put
// "This page did not load" over the whole run: with no seed the screen asks
// for the question itself, and a locked question gets its own Try again /
// Skip card. This is the same server action the screen calls, so it sends
// this student nothing the client read would not - the same user-scoped
// reads, the same guard.
//
// EVERY MISS IS LOGGED. The student sees nothing go wrong - the screen simply
// fetches the question itself - so the Netlify function log is the one place
// a broken server read (a schema change, a permission error) shows up at all.
// A failed read and a hung one are errors; the live-mock lock is information
// (see LIVE_EXAM_LOCK_MESSAGE), so an error line means a read failed or hung.
// The question id only; nothing about the student.
async function readOpeningQuestion(questionId: string): Promise<QuestionBundle | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.error(
        `[practice] opening question ${questionId} took over ${OPENING_QUESTION_WAIT_MS}ms on the server; the page renders without it and the screen asks for it`
      );
      resolve(null);
    }, OPENING_QUESTION_WAIT_MS);
  });
  const read = getQuestionBundle(questionId).catch((error: unknown) => {
    if (error instanceof Error && error.message === LIVE_EXAM_LOCK_MESSAGE) {
      console.info(
        `[practice] opening question ${questionId} is locked by a live mock (expected, not a fault); the page renders without it`
      );
    } else {
      console.error(
        `[practice] opening question ${questionId} was not read on the server; the screen asks for it:`,
        error
      );
    }
    return null;
  });
  try {
    return await Promise.race([read, gaveUp]);
  } finally {
    // Cleared once the race is decided, so a read that answered in time never
    // also logs that it ran out of time.
    if (timer) clearTimeout(timer);
  }
}

export default async function PracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  if (section !== "math" && section !== "rw") notFound();
  const sec = section as Section;
  const sp = await searchParams;

  const skills = parseMulti(sp.skills);
  const difficulty = parseList(sp.difficulty);
  const status = parseList(sp.status);
  const { size, endless } = parseSession(first(sp.len));
  // Allowlisted, not cast. This param is user-editable and ends up driving a
  // countdown that can advance a question on the student's behalf, so anything
  // unrecognised degrades to untimed rather than being trusted.
  const requestedMode = first(sp.mode);
  const timingMode: TimingMode = isTimingMode(requestedMode) ? requestedMode : DEFAULT_TIMING_MODE;
  const sessionNumber = Math.max(1, Math.floor(Number(first(sp.s)) || 1));
  const sid = first(sp.sid);

  // A session id in the URL is the resume path: the exact draw, position,
  // cross-outs and clock this student left, read back from practice_sessions
  // instead of re-derived from the filter params. Re-deriving is what made a
  // plain refresh re-sample a different 25 questions and reset the clock to
  // zero - see that table's own comment. An invalid, finished, or someone
  // else's id resolves to null rather than erroring the page.
  const resumed = sid ? await getResumableSession(sid, sec) : null;

  // A sid that did not resolve is NOT a request for a new run. The only URLs
  // that carry a sid are the ones this route itself redirects to after
  // creating a session (below), and they carry nothing else - no filters, no
  // len, no mode. So when a student reopened a finished run's URL - a
  // bookmark, the Back button after the summary, a tab the browser restored,
  // or a tab whose run was retired because Start was pressed in another one -
  // this used to fall through to the fresh-start branch and silently open a
  // brand-new 25-question, unfiltered, untimed session that nobody chose. It
  // now goes back to the section's filter screen, where Start lives, and
  // FilterTree reads the notice param to say why. The filter screen rather
  // than a summary because there is no route for a finished run's summary:
  // it is client state on QuestionScreen and is gone with the tab.
  //
  // This cannot yank a student off the summary they are reading. finishSession
  // is a server action that revalidates nothing, and Next 16.3 skips the page
  // re-render after an action unless a path was revalidated (action-handler.js,
  // executeActionAndPrepareForRender) - so this route never runs against its
  // own just-finished sid in response to finishing.
  if (sid && !resumed) {
    redirect(`/app/question-bank/${section}?notice=finished`);
  }

  const session: ActiveSession | null = resumed;
  if (!session) {
    // No id at all: this is a fresh start - Start on the filter screen or
    // Continue off a summary. Both draw a new sample and open a new row;
    // retiring whatever else was active in this section is
    // createPracticeSession's job, not this route's.
    const filters = { skills, difficulty, status };
    // The draw is sampled in Postgres now and comes back already the right
    // size, with the pool size alongside it - see question_filter_draw and
    // resolveFilteredPool. Previously this pulled every matching id (up to
    // 1,697) into the function, plus the student's whole attempt history, and
    // sampleSession threw all but `size` of it away.
    const {
      ids: drawn,
      poolSize,
      reusingAnswered: drawReusedAnswered,
    } = await resolveFilteredPool(sec, filters, size);
    if (poolSize === 0) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="text-text">No questions match this filter.</p>
          <p className="text-sm text-text-2">Go back and choose a broader set of topics.</p>
        </div>
      );
    }
    const created = await createPracticeSession(sec, filters, endless ? "endless" : String(size), drawn, {
      // Measured here, once, from the draw that is happening right now - not
      // re-measured on every later render. Migration 20260901120000 has the
      // full reasoning. It now comes from the same single scan that produced
      // the draw, so the count and the questions behind it cannot disagree.
      poolSize,
      reusingAnswered: drawReusedAnswered,
    }, timingMode);

    // Redirect rather than render directly: the URL must carry the session
    // id before anything reaches the browser, or a refresh of THIS response
    // would hit the same no-sid branch again and open a second run.
    const redirectParams = new URLSearchParams();
    redirectParams.set("sid", created.id);
    redirectParams.set("s", String(sessionNumber));
    redirect(`/app/question-bank/${section}/practice?${redirectParams.toString()}`);
  }

  // Every render from here on holds a real, owned, in-progress row - either
  // just resumed, or the one just created above (redirect() never returns,
  // so the fresh-start branch never reaches this line).
  const { endless: effectiveEndless } = parseSession(session.sessionLength);
  // How big the unseen pool was, and whether the draw had to reuse answered
  // questions, are facts about the DRAW - not about this render. They are read
  // off the row rather than recomputed, which is what stops resolveFilteredPool
  // from running on every render of this route: it pages the whole questions
  // table for the section plus the student's entire attempt history. That was
  // the multi-second wait between questions.
  //
  // "Every server action revalidates this route" is what this comment used to
  // say, and on Next 16.3 that is no longer true - which matters, because it is
  // the sentence that makes a reader think each Next/Previous tap re-runs
  // everything on this page. It does not: action-handler.js computes
  // `skipPageRendering = workStore.pathWasRevalidated === undefined ||
  // ActionDidNotRevalidate || actionWasForwarded`, and none of the actions
  // QuestionScreen fires while a student answers - submitAnswer,
  // advanceSessionIndex, toggleSessionEliminated, getQuestionBundle - revalidate
  // a path, so the page component is not re-rendered for them at all. Nor does
  // quickAddWord behind "Add to vocab", which used to be the exception: it
  // does not revalidate - see the note above revalidateVocabPaths in
  // src/lib/vocabulary.ts for why. (An action that revalidates this path
  // would re-run every read below, the opening question's included, inside
  // its own reply - which is why they still have to be cheap.) The renders
  // that do happen are Start, resume, and refresh - see
  // the same reasoning written out where this route decides a stale sid is
  // not a request for a new run.
  //
  // It also fixes the number itself. SessionSummary subtracts the questions
  // answered during the run from this value, because it assumes the value was
  // measured at draw time. Measuring it live meant those answers were already
  // excluded here and then subtracted a second time.
  //
  // Runs drawn before migration 20260901120000 have no snapshot; only those
  // still pay for a live measurement, and they disappear as students finish
  // whatever they had open.
  const drawSnapshot =
    session.poolSize !== null && session.reusingAnswered !== null
      ? { poolSize: session.poolSize, reusingAnswered: session.reusingAnswered }
      : // Size 1, because this branch wants the SIZE and throws the ids away.
        // It used to draw the entire matching pool to call .length on it, and
        // this is the path that runs on EVERY render of a session whose row
        // predates the snapshot - so those students paid the full 2,355ms on
        // each of them (Start, resume and refresh; see the note above on which
        // renders actually happen). Measured on the live database: 19 of 77
        // practice_sessions rows have a null pool_size and 2 of them are still
        // active.
        await resolveFilteredPool(sec, session.filters, 1).then((resolved) => ({
          poolSize: resolved.poolSize,
          reusingAnswered: resolved.reusingAnswered,
        }));

  // Filters and session length now live on the row, not the URL - carried
  // forward here only to build Continue's link to the NEXT run.
  const nextParams = new URLSearchParams();
  if (session.filters.skills?.length) {
    for (const skill of session.filters.skills) nextParams.append("skills", skill);
  }
  if (session.filters.difficulty?.length) nextParams.set("difficulty", session.filters.difficulty.join(","));
  if (session.filters.status?.length) nextParams.set("status", session.filters.status.join(","));
  nextParams.set("len", session.sessionLength);
  // Read off the ROW, not off this request's URL. A resumed run's mode lives
  // in the database; taking it from the URL here would drop the clock the
  // moment a student refreshed, since the redirect above strips every param
  // except sid and s.
  nextParams.set("mode", session.timingMode);
  nextParams.set("s", String(sessionNumber + 1));

  // The summary has to already know about every question answered before this
  // load - otherwise refreshing on question 15 of 25 would score the summary on
  // 10 questions, not 25, even though the student answered all of them honestly.
  //
  // THE WHOLE RUN, not a prefix of it. This used to slice to
  // current_index + 1, on the assumption that current_index is how far the
  // student had got. It is not: advanceSessionIndex writes it on EVERY move,
  // backwards ones included, so it is "the question last looked at" (see its
  // comment). Tap back to question 3 near the end of a 25-question run, and
  // the seed became three questions - the summary and the navigator badges
  // under-reported while the Performance checkpoint, which asks the server,
  // reported all 25. Two screens contradicting each other about one run.
  //
  // Unconditional for the same reason: `currentIndex > 0` was the same
  // assumption in miniature, and a student standing on question 1 after
  // paging back has answered plenty. The read is scoped to this run's ids and
  // costs one round trip on a route that already makes several; a run that
  // genuinely has no answers yet gets an empty array back, which is what the
  // old branch produced anyway.
  //
  // Passing startedAt is what keeps "the whole run" from meaning "everything
  // this student has ever answered". Without it a filter that reuses answered
  // questions would seed the summary with attempts from a month ago and write
  // them into a permanent checkpoint row. Widening the slice and scoping the
  // read are one change, not two.
  //
  // THE OPENING QUESTION RIDES WITH THEM. QuestionScreen used to arrive empty
  // and ask for its first question itself, so the HTML the phone received
  // said only "Loading…", and the question came one more round trip later -
  // a trip that could not even start until the whole route's JavaScript had
  // downloaded and hydrated. On a cheap phone over mobile data that was the
  // longest wait in the practice flow, paid on every Start, Continue, resume
  // and refresh. The page already knows which question the run reopens on, so
  // it reads it here, beside the answers, and the question is in the HTML.
  //
  // Null rather than an error when it cannot be had in time - a question
  // locked by a live mock, a failed read, a hung one - and the screen then
  // asks for it itself. See readOpeningQuestion above.
  const [initialResults, initialBundle] = await Promise.all([
    getSessionAnsweredResults(session.questionIds, session.startedAt),
    readOpeningQuestion(session.questionIds[session.currentIndex]),
  ]);

  return (
    <QuestionScreen
      // Keyed on the session's own id, not a counter derived from the URL -
      // every distinct run gets a clean remount, and the same run (a resume)
      // never spuriously remounts just because the URL's other params moved.
      key={`session-${session.id}`}
      questionIds={session.questionIds}
      initialIndex={session.currentIndex}
      initialResults={initialResults}
      initialBundle={initialBundle}
      returnHref={`/app/question-bank/${section}`}
      // Spec item 8: "Go back" leaves for the screen the student chose Math or
      // Reading & Writing on. Verified: that is /app/question-bank, the two
      // section cards in src/app/app/question-bank/page.tsx.
      // returnHref stays the topic filter for this section, because that is
      // what the end-of-session summary offers, and those are two different
      // destinations.
      backHref="/app/question-bank"
      session={{
        id: session.id,
        section: sec,
        number: sessionNumber,
        continueHref: `/app/question-bank/${section}/practice?${nextParams.toString()}`,
        isEndless: effectiveEndless,
        reusingAnswered: drawSnapshot.reusingAnswered,
        remainingUnseen: drawSnapshot.reusingAnswered ? 0 : drawSnapshot.poolSize,
        // Whether what is left in the pool is genuinely UNSEEN, or just "more
        // that match this filter".
        //
        // remainingUnseen is the pool size, and the pool only excludes
        // answered questions when no status filter is set. Pick "Incorrect" or
        // "Marked" and every question in the pool is one the student has
        // definitely answered - yet reusingAnswered is false, so the summary
        // told them "N you have not seen left" about their own mistakes.
        poolIsUnseen: !drawSnapshot.reusingAnswered && !session.filters.status?.length,
        elapsedSeconds: session.elapsedSeconds,
        eliminatedMap: session.eliminated,
        timingMode: session.timingMode,
      }}
    />
  );
}

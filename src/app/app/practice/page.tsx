import { notFound } from "next/navigation";
import { getSavedQuestionIds, getMistakeQuestionIds, getQuestionBundle } from "@/lib/practice-session";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

// Question ids are 36-char UUIDs, so a student with 100 saved questions would
// blow past every practical URL length limit if we listed them in the query
// string. The list is re-resolved server-side from a short source name instead.

// One sitting's worth. Matches the largest option the Question Bank's own
// practice route offers, so a student who learns the rhythm on one screen
// meets the same one here.
const SESSION_SIZE = 50;

// IDS, NOT ROWS.
//
// This used to call the same loader /app/saved and /app/mistakes call, then
// throw everything away except `.id` on the very next line. That loader also
// selects stem_html so those two screens can print a preview - 2,565 bytes on
// average across the real bank, 47,314 at p99 - and it chunks a second read of
// the questions table 400 ids at a time to get it. So "Practice them all
// (183)" spent an extra round trip and hundreds of KB of question HTML that
// never reached the student and was never rendered.
//
// getSavedQuestionIds/getMistakeQuestionIds are the narrow siblings of those
// loaders in src/lib/practice-session.ts: same predicate, same paging, same
// order, decided in one shared place so the list a student browses and the
// sitting this page builds can never disagree about which questions count.
const SOURCES = {
  saved: { loadIds: getSavedQuestionIds, label: "Saved" },
  mistakes: { loadIds: getMistakeQuestionIds, label: "Mistakes" },
} as const;

type SourceName = keyof typeof SOURCES;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// How long this page waits for the sitting's first question before it stops
// waiting and lets the screen ask for it itself. The same wait, for the same
// reasons, as src/app/app/question-bank/[section]/practice/page.tsx - see the
// longer note there. A page file may export nothing but the page, so the two
// cannot share one copy; tests/practice-core-seed.test.ts holds both to the
// same rules.
const OPENING_QUESTION_WAIT_MS = 4_000;

// The refusal assertNotInLiveExam (src/lib/exam-containment.ts) gives a
// question on the student's live mock, word for word. Expected while a mock is
// live, so it is logged as information rather than as an error - the same
// rule, and the same reasons, as the question bank's practice page.
// tests/fu-practice-late-writes.test.ts reads the message from the guard
// itself, so the two cannot drift apart unnoticed.
const LIVE_EXAM_LOCK_MESSAGE = "This question is part of a mock exam you have in progress.";

type QuestionBundle = Awaited<ReturnType<typeof getQuestionBundle>>;

// The first question, or null when it could not be read in time - a question
// locked by the student's live mock, a failed read, a hung one. Never throws,
// so the screen falls back to asking for it itself with its own Try again /
// Skip card, and every miss is logged: the student sees nothing go wrong, so
// the Netlify function log is the one place a broken server read shows up.
// A failed or hung read is an error; the live-mock lock is information.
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

export default async function SourcePracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const source = first(sp.source);
  if (!source || !(source in SOURCES)) notFound();

  const { loadIds, label } = SOURCES[source as SourceName];
  const ids = await loadIds();

  if (ids.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">Nothing to practice here yet.</p>
        <p className="text-sm text-text-2">Your {label} list is empty.</p>
      </div>
    );
  }

  const requested = Number(first(sp.start)) || 0;
  const start = Math.min(Math.max(requested, 0), ids.length - 1);

  // A SESSION IS A SITTING, NOT A BACKLOG.
  //
  // "Practice them all (183)" handed every id straight to QuestionScreen. The
  // Question Bank's own practice route already refuses to do that - it offers
  // 10, 25 or 50, and its comment names the regression that taught it - but
  // Mistakes and Saved had no cap at all.
  //
  // The cost is not the ids themselves (36 bytes each). It is that
  // ExamProgressDashes renders one span per question in a single flex row, so
  // a student with 200 mistakes gets 400 elements and 398px of gaps inside a
  // 375px phone; and the question navigator renders the same count again.
  //
  // AND IT HAS TO ROTATE, or the cap makes the rest of the backlog
  // unreachable from this button.
  //
  // fetchAttemptRows - the shared read behind both the list screens and the
  // ids above - orders updated_at DESCENDING, most recently touched first,
  // which is the right order for BROWSING the list. It is the
  // worst possible order for a capped sitting: the 50 a student just worked
  // are still at the front, so "Practice them all (183)" would hand back the
  // same 50 for ever and the other 133 could never be reached. A mistake also
  // never leaves the list (wrong_count is never decremented), so the backlog
  // does not shrink its way out of the problem either.
  //
  // Taking the OTHER end fixes it with no cursor and no new state: the tail is
  // the 50 the student has left alone longest, and answering them writes a
  // fresh updated_at that moves them to the front - so the next sitting's tail
  // is a different 50. Four sittings covers 183.
  const leastRecentFirst = [...ids].reverse();

  // A CARD OPENS ITS OWN QUESTION, whatever order this page counts in.
  //
  // "?q=" is the question on the card the student tapped in Saved or Mistakes.
  // It opens first, and Next walks on down the list they tapped it in, newest
  // first. "?start=" cannot do this job: it counts from the end turned round
  // just above, which is right for "Practice them all" and opened the wrong
  // question from every card. A question that has since left the list (saved,
  // then un-saved) still opens, with the list after it.
  const tapped = first(sp.q);
  const at = tapped ? ids.indexOf(tapped) : -1;
  const sitting = tapped
    ? (at >= 0 ? ids.slice(at) : [tapped, ...ids]).slice(0, SESSION_SIZE)
    : leastRecentFirst.slice(start, start + SESSION_SIZE);

  // THE FIRST QUESTION ARRIVES WITH THE PAGE, the same as on the question
  // bank's practice route - see the longer note there. Without it the HTML
  // said only "Loading…", and the question came one more round trip later,
  // after the whole route's JavaScript had hydrated.
  //
  // After the ids rather than beside them, because the ids are what say which
  // question opens the sitting. That is still one server-side read instead of
  // a round trip from the phone. Null when it cannot be had in time - see
  // readOpeningQuestion above - which leaves the screen to ask for it itself
  // and show its own Try again / Skip card, never a dead page.
  const initialBundle = await readOpeningQuestion(sitting[0]);

  return (
    <QuestionScreen
      questionIds={sitting}
      initialIndex={0}
      initialBundle={initialBundle}
      returnHref={`/app/${source}`}
    />
  );
}

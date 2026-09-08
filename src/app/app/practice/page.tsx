import { notFound } from "next/navigation";
import { getSavedQuestions, getMistakeQuestions } from "@/lib/practice-session";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

// Question ids are 36-char UUIDs, so a student with 100 saved questions would
// blow past every practical URL length limit if we listed them in the query
// string. The list is re-resolved server-side from a short source name instead.

// One sitting's worth. Matches the largest option the Question Bank's own
// practice route offers, so a student who learns the rhythm on one screen
// meets the same one here.
const SESSION_SIZE = 50;

const SOURCES = {
  saved: { load: getSavedQuestions, label: "Saved" },
  mistakes: { load: getMistakeQuestions, label: "Mistakes" },
} as const;

type SourceName = keyof typeof SOURCES;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function SourcePracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const source = first(sp.source);
  if (!source || !(source in SOURCES)) notFound();

  const { load, label } = SOURCES[source as SourceName];
  const items = await load();
  const ids = items.map((q) => q.id);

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
  // getAttemptQuestionList returns updated_at DESCENDING - most recently
  // touched first - which is the right order for BROWSING the list. It is the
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
  const sitting = leastRecentFirst.slice(start, start + SESSION_SIZE);

  return (
    <QuestionScreen questionIds={sitting} initialIndex={0} returnHref={`/app/${source}`} />
  );
}

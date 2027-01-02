import { notFound } from "next/navigation";
import { getSavedQuestionIds, getMistakeQuestionIds } from "@/lib/practice-session";
import { notebookSitting } from "@/lib/notebook";
import { getProAccess } from "@/lib/pro";
import { readOpeningQuestion } from "@/lib/opening-question";
import { QuestionScreen } from "@/components/practice/QuestionScreen";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Practice") };
}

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
  // The empty line is one whole sentence for each list, so it can be said in
  // the student's language without gluing a name into the middle of it.
  saved: { loadIds: getSavedQuestionIds, empty: "Your Saved list is empty." },
  mistakes: { loadIds: getMistakeQuestionIds, empty: "Your Mistakes list is empty." },
  // The mistake notebook (Pro): open entries, each followed by a similar
  // question (src/lib/notebook.ts). Handed over newest-last, because the
  // sitting below turns the list round to start from the oldest.
  notebook: { loadIds: loadNotebookIds, empty: "Your mistake notebook is empty." },
} as const;

type SourceName = keyof typeof SOURCES;

async function loadNotebookIds(): Promise<string[]> {
  const { pro, profile } = await getProAccess();
  if (!pro) return [];
  return (await notebookSitting(profile.id)).reverse();
}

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

  const { loadIds, empty } = SOURCES[source as SourceName];
  const allIds = await loadIds();
  // "?only=" is the filtered list a student was looking at (Dec 26 audit,
  // F-057: "Practice them all (63)" ignored the filter). It can only narrow
  // the student's own list, never add to it: an id that is not on it is
  // dropped, and a filter that keeps nothing falls back to the whole list.
  const onlyParam = first(sp.only);
  const only = onlyParam ? new Set(onlyParam.split(",")) : null;
  const narrowed = only ? allIds.filter((id) => only.has(id)) : allIds;
  const ids = narrowed.length > 0 ? narrowed : allIds;

  if (ids.length === 0) {
    const t = await getT();
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">{t("Nothing to practice here yet.")}</p>
        <p className="text-sm text-text-2">{t(empty)}</p>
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
  // The cost is not the ids themselves (36 bytes each). It is a set nobody can
  // finish, and a question list with a tile for each of them.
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
  // src/lib/opening-question.ts - which leaves the screen to ask for it itself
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

// Pure difficulty/status matching math for the question bank filter tree -
// deliberately has ZERO imports of its own, so both the server (src/lib/
// practice.ts, which builds these matrices from Supabase data) and the
// client (src/components/practice/FilterTree.tsx, which uses them to show
// a live "N questions match" count while a student is choosing filters) can
// import it without the client bundle dragging in server-only code. Keeping
// this logic in one file is what makes the two guaranteed to agree - see
// countMatching below.

// THE STATUS RULE, WRITTEN DOWN ONCE.
//
// Three mutually exclusive buckets, evaluated in this order. Every question in
// a section lands in exactly one of them:
//
//   unanswered  selected_choice is null (no attempt row at all counts here)
//   incorrect   answered AND (is_correct is not true OR wrong_count > 0)
//   correct     answered AND is_correct AND wrong_count = 0
//
// WHY "incorrect" IS NOT "the answer standing now is wrong". is_correct only
// ever holds the LATEST answer, so a student who missed a question and then
// re-picked it correctly flipped is_correct to true and the miss disappeared
// from this chip. It did not disappear from the Mistakes screen, which keys on
// wrong_count and means "questions I have got wrong" - so the same question
// was in Mistakes and not under this chip at the same time. wrong_count is the
// only column that survives a re-pick (see submitAnswer), so both screens key
// on it and the disagreement is gone. Measured on the live table: this moves 7
// rows across 3 students into "incorrect", drops none, and the resulting set is
// row-for-row identical to the bank questions of getMistakeQuestions. (That
// list has the books' own questions as well; the bank's filters do not.)
//
// WHY "correct" HAD TO TIGHTEN TO MATCH. It is the consequence of the above,
// not a separate opinion: a question the student got wrong and then right has
// to sit in ONE bucket. SkillMatrix below stores one count per bucket and
// countMatching adds those counts up, so a question belonging to two buckets
// would be counted twice in the chip labels and the domain/skill rows. Keeping
// the buckets a true partition is what keeps the arithmetic honest, and it is
// also the more useful reading: "right, and never wrong" - questions genuinely
// finished with, which is what a student filtering for them is after.
// question_item_stats already scored first attempts this exact way
// (`wrong_count = 0 and is_correct`), so this is the app's existing definition
// of getting something right, applied here too.
//
// THREE PLACES IMPLEMENT THIS, AND THEY MUST NOT DRIFT:
//   * public.question_filter_tree  - buckets the rows that build SkillMatrix,
//     so it decides the instant chip/domain/skill counts on the filter screen
//   * public.question_filter_count - the server-verified "N match" under Start
//   * getFilteredQuestionIds (src/lib/practice-session.ts) - what Start draws
// The last two are a promise and its fulfilment, so a difference between them
// is a lie told to the student. Change one, change all three.
export type Difficulty = "E" | "M" | "H";

// WHAT A STUDENT CALLS EACH COUNT, side by side so that no two are the same.
//
// Home and the filter both said "correct" and gave two numbers, 38 and 24.
// Neither was wrong. They count different things, so they have different names.
// "Correct" and "Incorrect" are left for the verdict on one answer.
export const COUNT_NAMES = {
  // The latest answer is right, also when an earlier one was not. Home, after
  // the percentage: "73% of your answers are right".
  rightNow: "of your answers are right",
  // The "correct" bucket above: answered, and never wrong.
  neverWrong: "Always right",
  // The "incorrect" bucket above: wrong at least once, also when it is right
  // now. The page that lists these has the same name.
  everWrong: "Mistakes",
} as const;

// Which of a student's own rows stand in Saved and which in Mistakes, as the
// database is asked for them: every question ever got wrong, for the reason
// above. Both tables of answers are read through this - question_attempts by
// practice-session.ts and book_attempts by book-own-questions.ts.
export const ATTEMPT_LIST = {
  saved: "saved.eq.true",
  mistakes: "is_correct.eq.false,wrong_count.gt.0",
} as const;
export type AttemptListKind = keyof typeof ATTEMPT_LIST;

export type Status = "unanswered" | "correct" | "incorrect" | "marked";

const DIFFICULTIES: Difficulty[] = ["E", "M", "H"];
// "marked" is not in here on purpose - it is an independent overlay a
// question can carry regardless of whether it is unanswered/correct/
// incorrect, so it is not one of the three mutually-exclusive buckets a
// question's answer state sorts into.
const STATUS_PRIMARIES: readonly Status[] = ["unanswered", "correct", "incorrect"];

type StatusCell = { marked: number; unmarked: number };
// Per difficulty, how many questions fall into each of the three mutually
// exclusive answer states defined at the top of this file, split by whether
// they are also marked for review. Six numbers per difficulty is enough to
// answer any combination of difficulty + status filters without re-querying
// the database - see countMatching below. "Mutually exclusive" is load-bearing
// here rather than descriptive: these counts get added together, so a question
// that qualified for two buckets would inflate every total on the screen.
export type SkillMatrix = Record<Difficulty, Record<"unanswered" | "correct" | "incorrect", StatusCell>>;

export function emptyMatrix(): SkillMatrix {
  const cell = (): StatusCell => ({ marked: 0, unmarked: 0 });
  return {
    E: { unanswered: cell(), correct: cell(), incorrect: cell() },
    M: { unanswered: cell(), correct: cell(), incorrect: cell() },
    H: { unanswered: cell(), correct: cell(), incorrect: cell() },
  };
}

// Sums any number of skill matrices cell-by-cell - used to answer "how many
// questions match these filters across this whole selection of skills"
// without a fresh pass over the raw question list.
export function sumMatrices(matrices: SkillMatrix[]): SkillMatrix {
  const out = emptyMatrix();
  for (const m of matrices) {
    for (const d of DIFFICULTIES) {
      for (const p of STATUS_PRIMARIES) {
        const key = p as "unanswered" | "correct" | "incorrect";
        out[d][key].marked += m[d][key].marked;
        out[d][key].unmarked += m[d][key].unmarked;
      }
    }
  }
  return out;
}

// Counts how many questions in `matrix` match a difficulty filter AND a
// status filter, using the exact same OR-across-selected-statuses logic as
// getFilteredQuestionIds in src/lib/practice-session.ts (empty = no
// restriction on that axis; "marked" is independent of correct/incorrect,
// not exclusive with them). Kept in lock-step with that function so the
// live count a student sees while picking filters always matches what
// pressing Start actually fetches.
//
// This function needed no change when "incorrect" was widened to mean Mistakes,
// and that is the point of the split: WHICH bucket a question belongs to is
// decided once, by question_filter_tree, before the matrix is ever built. All
// that happens here is addition. A future change to the rule belongs in the
// three implementations listed at the top of this file, not in this loop.
export function countMatching(matrix: SkillMatrix, difficulties: string[], statuses: string[]): number {
  const diffs = difficulties.length
    ? difficulties.filter((d): d is Difficulty => (DIFFICULTIES as string[]).includes(d))
    : DIFFICULTIES;
  let sum = 0;
  for (const d of diffs) {
    const row = matrix[d];
    for (const primary of STATUS_PRIMARIES) {
      const cell = row[primary as "unanswered" | "correct" | "incorrect"];
      const primarySelected = statuses.length === 0 || statuses.includes(primary);
      if (primarySelected) sum += cell.marked + cell.unmarked;
      else if (statuses.includes("marked")) sum += cell.marked;
    }
  }
  return sum;
}

// WHAT THE QUESTION SCREEN SHOWS FOR A STORED ATTEMPT.
//
// A tap before Check is a pick, not a verdict (migration 20261223140000): it
// waits in picked_choice, and selected_choice / is_correct keep the last
// verdict, which is all the filters, Mistakes and Home ever read. The screen
// shows the pick when there is one, unjudged, so a question picked and never
// checked never comes back judged.
export function attemptAsShown(
  row: { selected_choice: string | null; is_correct: boolean | null; picked_choice?: string | null } | null
): { selectedChoice: string | null; isCorrect: boolean | null } {
  if (row?.picked_choice != null) return { selectedChoice: row.picked_choice, isCorrect: null };
  return { selectedChoice: row?.selected_choice ?? null, isCorrect: row?.is_correct ?? null };
}

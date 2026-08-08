// Pure difficulty/status matching math for the question bank filter tree -
// deliberately has ZERO imports of its own, so both the server (src/lib/
// practice.ts, which builds these matrices from Supabase data) and the
// client (src/components/practice/FilterTree.tsx, which uses them to show
// a live "N questions match" count while a student is choosing filters) can
// import it without the client bundle dragging in server-only code. Keeping
// this logic in one file is what makes the two guaranteed to agree - see
// countMatching below.

export type Difficulty = "E" | "M" | "H";
export type Status = "unanswered" | "correct" | "incorrect" | "marked";

const DIFFICULTIES: Difficulty[] = ["E", "M", "H"];
// "marked" is not in here on purpose - it is an independent overlay a
// question can carry regardless of whether it is unanswered/correct/
// incorrect, so it is not one of the three mutually-exclusive buckets a
// question's answer state sorts into.
const STATUS_PRIMARIES: readonly Status[] = ["unanswered", "correct", "incorrect"];

type StatusCell = { marked: number; unmarked: number };
// Per difficulty, how many questions fall into each of the three mutually
// exclusive answer states, split by whether they are also marked for
// review. Six numbers per difficulty is enough to answer any combination of
// difficulty + status filters without re-querying the database - see
// countMatching below.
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

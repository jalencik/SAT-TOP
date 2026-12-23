// THE FILE MOCKS ARE LOADED FROM, AND WHAT MAKES ONE FIT TO LOAD.
//
// The file stays out of git, in /questions: which question stands where in an
// exam is nobody's business before they sit it. scripts/load-mocks.ts reads it.
//
// Nothing here reads a file or a database, so a test can run all of it:
// tests/mock-file.test.ts.

import { howToType } from "@/lib/answer-check";
import { MOCK_BLUEPRINT, type MockDifficulty, type MockSection, type MockVariant } from "@/lib/mock-blueprint";

export type MockFile = {
  mocks: {
    title: string;
    modules: {
      section: MockSection;
      module_no: 1 | 2;
      variant: MockVariant;
      time_limit_sec: number;
      questions: string[];
    }[];
  }[];
};

/** What the rules have to know about a question, from the bank or a book. */
export type KnownQuestion = {
  id: string;
  section: MockSection;
  domain: string;
  difficulty: MockDifficulty;
  question_type: "mcq" | "spr";
  answer: string;
};

/**
 * Whether the exam can ask it. Its answer box takes a number and says nothing
 * about how to type anything else. "100(b-1)" and "5√3" are good questions for
 * a book, where a line under the box says how, and not ones a mock can ask.
 * "2√13 or 7.21 or 7.211" is one: a student types the number.
 */
export const canBeTyped = (q: Pick<KnownQuestion, "question_type" | "answer">): boolean =>
  q.question_type === "mcq" || q.answer.split(/\s+or\s+/i).some((form) => howToType(form) === null);

// ON HOW MANY MOCKS ONE QUESTION MAY BE. Math: on one, because there are enough
// of them. English: on three. The owner decided that on 23 December 2026: the
// bank has 1,590 English questions, a mock takes 81, and more mocks were wanted
// than that is enough for. scripts/verify-mocks.ts holds the site to the same.
export const MOST_MOCKS: Record<MockSection, number> = { math: 1, rw: 3 };

/** Questions that are on more mocks than allowed, in words. */
export function usedTooOften(
  papers: { title: string; questions: string[] }[],
  sectionOf: (id: string) => MockSection | undefined
): string[] {
  const titles = new Map<string, string[]>();
  for (const { title, questions } of papers) {
    for (const id of new Set(questions)) titles.set(id, [...(titles.get(id) ?? []), title]);
  }
  return [...titles].flatMap(([id, on]) => {
    const most = MOST_MOCKS[sectionOf(id) ?? "math"];
    return on.length > most ? [`${id} is on ${on.length} mocks, not on ${most} at most: ${on.join(", ")}`] : [];
  });
}

// A harder second part with an easy question in it, or an easier one with a hard
// one, is not what the score is worked out from (src/lib/score-estimate.ts).
const NOT_IN: Partial<Record<MockVariant, MockDifficulty>> = { easy: "H", hard: "E" };

/**
 * Everything wrong with a file, in words. Empty means it is fit to load.
 * `others` are the mocks that are on the site and not in the file.
 */
export function problemsInMocks(
  file: MockFile,
  questions: Map<string, KnownQuestion>,
  others: { title: string; questions: string[] }[]
): string[] {
  const problems: string[] = [];
  const papers = file.mocks.map(({ title, modules }) => ({ title, questions: modules.flatMap((m) => m.questions) }));

  const names = file.mocks.map((m) => m.title);
  for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) problems.push(`${name} is in the file twice`);

  for (const mock of file.mocks) {
    if (mock.modules.length !== MOCK_BLUEPRINT.length) {
      problems.push(`${mock.title} has ${mock.modules.length} parts, not ${MOCK_BLUEPRINT.length}`);
      continue;
    }
    MOCK_BLUEPRINT.forEach((wanted, i) => {
      const part = mock.modules[i];
      const where = `${mock.title}, ${wanted.section} ${wanted.moduleNo} ${wanted.variant}`;
      if (
        part.section !== wanted.section || part.module_no !== wanted.moduleNo ||
        part.variant !== wanted.variant || part.time_limit_sec !== wanted.timeLimitSec
      ) {
        problems.push(`${where}: another part or another time stands there`);
        return;
      }
      const need = new Map<string, number>();
      for (const { domain, count } of wanted.picks) need.set(domain, (need.get(domain) ?? 0) + count);
      for (const id of part.questions) {
        const q = questions.get(id);
        if (!q || q.section !== part.section) {
          problems.push(`${where}: ${id} is ${q ? "from the other section" : "not on the site"}`);
          continue;
        }
        need.set(q.domain, (need.get(q.domain) ?? 0) - 1);
        if (q.difficulty === NOT_IN[wanted.variant]) problems.push(`${where}: ${id} is too ${q.difficulty === "H" ? "hard" : "easy"} for it`);
        if (!canBeTyped(q)) problems.push(`${where}: the answer to ${id} cannot be typed in the exam`);
      }
      for (const [domain, left] of need) {
        if (left !== 0) problems.push(`${where}: ${Math.abs(left)} question(s) of "${domain}" too ${left > 0 ? "few" : "many"}`);
      }
    });
    const all = mock.modules.flatMap((m) => m.questions);
    for (const id of new Set(all.filter((id, i) => all.indexOf(id) !== i))) problems.push(`${mock.title}: ${id} is in it twice`);
  }
  return [...problems, ...usedTooOften([...others, ...papers], (id) => questions.get(id)?.section)];
}

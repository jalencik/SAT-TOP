// HOW THE MOCKS ARE MADE OUT OF SAT TOP'S BOOKS.
//
// Only the choosing. Nothing here reads a file or a database, so a test can run
// the whole of it: tests/book-mock-plan.test.ts. scripts/build-book-mocks.ts
// brings the questions in and puts the finished papers on the site.
//
// The shape of a paper (domains, counts, minutes) is not decided here. It comes
// from src/lib/mock-blueprint.ts, the only copy of it.

import { MOCK_BLUEPRINT, type MockDifficulty, type MockSection, type MockVariant } from "@/lib/mock-blueprint";

export type PoolQuestion = {
  id: string;
  section: MockSection;
  domain: string;
  skill: string;
  difficulty: MockDifficulty;
  spr: boolean;
  // Any text that tells the question from another: passage, stem and choices.
  text: string;
  // Out of a book, or only out of the bank. The books go first.
  book: boolean;
};

export type PlannedModule = {
  section: MockSection;
  module_no: 1 | 2;
  variant: MockVariant;
  time_limit_sec: number;
  questions: string[];
};
export type Shortage = { mock: number; section: MockSection; variant: MockVariant; domain: string; count: number };
export type Plan = { mocks: PlannedModule[][]; short: Shortage[]; doubles: string[][] };

// HARD ON PURPOSE. The owner asked for mocks that are adaptive and hard. The
// ordinary builder gives Module 1 a third of each difficulty; here a fifth of
// it is easy, which is enough to tell students apart, and the harder Module 2
// takes nothing but hard questions while there are any.
const SHARE: Record<MockVariant, Record<MockDifficulty, number>> = {
  base: { H: 0.35, M: 0.45, E: 0.2 },
  easy: { H: 0, M: 0.5, E: 0.5 },
  hard: { H: 1, M: 0, E: 0 },
};
// What to take when a difficulty has run out, the nearest first.
const INSTEAD: Record<MockVariant, Record<MockDifficulty, MockDifficulty[]>> = {
  base: { H: ["H", "M", "E"], M: ["M", "H", "E"], E: ["E", "M", "H"] },
  easy: { H: ["M", "E", "H"], M: ["M", "E", "H"], E: ["E", "M", "H"] },
  hard: { H: ["H", "M", "E"], M: ["M", "H", "E"], E: ["E", "M", "H"] },
};

// Real modules keep to an order: a Reading and Writing module goes from words
// to transitions and notes, a Math module from easier to harder.
const RW_ORDER = [
  "Words in Context", "Text Structure and Purpose", "Cross-Text Connections", "Central Ideas and Details",
  "Command of Evidence", "Inferences", "Boundaries", "Form, Structure, and Sense", "Transitions", "Rhetorical Synthesis",
];
const LEVEL: Record<MockDifficulty, number> = { E: 0, M: 1, H: 2 };

export const plain = (text: string) =>
  text
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;|&#\d+;/gi, " ")
    .replace(/\\[a-zA-Z]+/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
/** The same question typed twice, in two books or in a book and the bank. */
const sameText = (q: PoolQuestion) => plain(q.text);
/** The same question with other numbers in it. Fine in two mocks, dull in one. */
const sameShape = (q: PoolQuestion) => plain(q.text).replace(/[0-9]+/g, "").slice(0, 60);

// Not random: the same questions give the same papers every time, so
// "what will this do?" can be answered before it is done.
function mark(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** `total` cut up by `share`, in whole numbers that add up to it. */
function quotas(total: number, share: Record<MockDifficulty, number>): Record<MockDifficulty, number> {
  const H = Math.round(total * share.H);
  const E = Math.min(total - H, Math.round(total * share.E));
  return { H, E, M: total - H - E };
}

export function planBookMocks(pool: PoolQuestion[], howMany: number): Plan {
  // One of each. A bank question goes before a book's own copy of it, because
  // the bank's has the official explanation.
  const groups = new Map<string, PoolQuestion[]>();
  for (const q of pool) groups.set(sameText(q), [...(groups.get(sameText(q)) ?? []), q]);
  const doubles: string[][] = [];
  const single = [...groups.values()].map((group) => {
    if (group.length === 1) return group[0];
    doubles.push(group.map((q) => q.id));
    const kept = group.find((q) => !q.id.startsWith("book:")) ?? group[0];
    return { ...kept, book: group.some((q) => q.book) };
  });

  const mocks: PlannedModule[][] = Array.from({ length: howMany }, () =>
    MOCK_BLUEPRINT.map((m) => ({
      section: m.section,
      module_no: m.moduleNo,
      variant: m.variant,
      time_limit_sec: m.timeLimitSec,
      questions: [],
    }))
  );
  const short: Shortage[] = [];
  const byId = new Map(single.map((q) => [q.id, q]));
  const shapes = mocks.map(() => new Set<string>());
  const used = new Set<string>();

  const needs = new Map<string, { section: MockSection; domain: string; count: number }>();
  for (const m of MOCK_BLUEPRINT.filter((m) => m.variant === "base")) {
    for (const p of m.picks) {
      const key = `${m.section}|${p.domain}`;
      const need = needs.get(key) ?? { section: m.section, domain: p.domain, count: 0 };
      needs.set(key, { ...need, count: need.count + p.count });
    }
  }

  for (const { section, domain, count } of needs.values()) {
    const here = single
      .filter((q) => q.section === section && q.domain === domain)
      .sort((a, b) => Number(b.book) - Number(a.book) || mark(a.id) - mark(b.id));

    // The hardest questions are handed out first, and to the harder Module 2.
    for (const variant of ["hard", "base", "easy"] as const) {
      const wanted = quotas(count * howMany, SHARE[variant]);
      const chosen: PoolQuestion[] = [];
      const take = (level: MockDifficulty, n: number, fromBank: boolean) => {
        for (const q of here) {
          if (n === 0) break;
          if (used.has(q.id) || q.difficulty !== level || (q.book === false) !== fromBank) continue;
          used.add(q.id);
          chosen.push(q);
          n--;
        }
        return n;
      };
      // The books first, at the difficulty that is wanted. What is still missing
      // then comes from the bank at that difficulty for the harder Module 2,
      // which has to be hard, and from the rest of the books for the others.
      const missing = (["H", "M", "E"] as const).map((level) => ({ level, left: take(level, wanted[level], false) }));
      for (const fromBank of variant === "hard" ? [true, false] : [false, true]) {
        for (const m of missing) {
          for (const other of fromBank ? [m.level] : INSTEAD[variant][m.level].filter((l) => variant !== "easy" || l !== "H")) {
            m.left = take(other, m.left, fromBank);
          }
        }
      }
      for (const m of missing) for (const other of INSTEAD[variant][m.level]) m.left = take(other, take(other, m.left, false), true);

      deal(chosen, variant);
      const at = MOCK_BLUEPRINT.findIndex((m) => m.section === section && m.variant === variant);
      mocks.forEach((mock, i) => {
        const has = mock[at].questions.filter((id) => byId.get(id)!.domain === domain).length;
        if (has < count) short.push({ mock: i, section, variant, domain, count: count - has });
      });

      // One at a time, each to the mock that has least of its kind.
      function deal(questions: PoolQuestion[], to: MockVariant) {
        const slot = MOCK_BLUEPRINT.findIndex((m) => m.section === section && m.variant === to);
        const inDomain = mocks.map(() => [] as PoolQuestion[]);
        const order = [...questions].sort(
          (a, b) => a.skill.localeCompare(b.skill) || LEVEL[b.difficulty] - LEVEL[a.difficulty] || mark(a.id) - mark(b.id)
        );
        for (const q of order) {
          const cost = (i: number) => {
            const mine = inDomain[i];
            if (mine.length >= count) return Infinity;
            return (
              (shapes[i].has(sameShape(q)) ? 1000 : 0) +
              30 * mine.filter((o) => o.skill === q.skill).length +
              30 * mine.filter((o) => o.difficulty === q.difficulty).length +
              (q.spr ? 20 * mine.filter((o) => o.spr).length : 0) +
              5 * mine.length
            );
          };
          let best = 0;
          for (let i = 1; i < howMany; i++) if (cost(i) < cost(best)) best = i;
          inDomain[best].push(q);
          shapes[best].add(sameShape(q));
          mocks[best][slot].questions.push(q.id);
        }
      }
    }
  }

  for (const paper of mocks.flat()) {
    const place = (id: string) => {
      const q = byId.get(id)!;
      const skill = RW_ORDER.indexOf(q.skill);
      return paper.section === "rw" ? (skill === -1 ? 99 : skill) * 10 + LEVEL[q.difficulty] : LEVEL[q.difficulty];
    };
    paper.questions.sort((a, b) => place(a) - place(b) || mark(a) - mark(b));
  }
  return { mocks, short, doubles };
}

/** Everything wrong with a plan, in words. Empty means it is fit to go on the site. */
export function problemsInPlan({ mocks, short }: Plan): string[] {
  const problems = short.map(
    (s) => `mock ${s.mock + 1}, ${s.section} ${s.variant}: ${s.count} question(s) of "${s.domain}" missing`
  );
  const seen = new Map<string, number>();
  mocks.forEach((mock, i) => {
    MOCK_BLUEPRINT.forEach((m, at) => {
      const want = m.picks.reduce((n, p) => n + p.count, 0);
      const have = mock[at].questions.length;
      if (have !== want && short.length === 0) problems.push(`mock ${i + 1}, ${m.section} ${m.variant}: ${have} questions, not ${want}`);
    });
    for (const id of mock.flatMap((m) => m.questions)) {
      if (seen.has(id)) problems.push(`${id} is on mock ${seen.get(id)! + 1} and on mock ${i + 1}`);
      seen.set(id, i);
    }
  });
  return problems;
}

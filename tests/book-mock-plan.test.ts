import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MOCK_BLUEPRINT, blueprintDemand } from "../src/lib/mock-blueprint";
import { planBookMocks, problemsInPlan, type PoolQuestion } from "../scripts/book-mock-plan";

// THE FIFTEEN MOCKS MADE OUT OF THE BOOKS. Only the choosing is tried here, on
// questions made up for it: what a real run would choose is printed by
// `npm run build-book-mocks` before anything is written.

const WORDS = "amber birch cedar delta ember fjord grove heath islet jetty knoll larch marsh north ocean plaza quay ridge shore tidal".split(" ");
const words = (n: number) => [n % 20, Math.floor(n / 20) % 20, Math.floor(n / 400) % 20].map((i) => WORDS[i]).join(" ");

function pool(times: number, change: (q: PoolQuestion, n: number) => Partial<PoolQuestion> = () => ({})): PoolQuestion[] {
  let n = 0;
  return blueprintDemand().flatMap(({ section, domain, difficulty, count }) =>
    Array.from({ length: count * times }, (_, i) => {
      n += 1;
      const q: PoolQuestion = {
        id: `q${n}`, section, domain, skill: `${domain} ${i % 3}`, difficulty, spr: section === "math" && i % 4 === 0,
        text: words(n), book: true,
      };
      return { ...q, ...change(q, n) };
    })
  );
}
const HARD = MOCK_BLUEPRINT.findIndex((m) => m.section === "math" && m.variant === "hard");

describe("the mocks made out of the books", () => {
  test("every paper is whole, and no question is on two", () => {
    const plan = planBookMocks(pool(6), 5);
    assert.deepEqual(problemsInPlan(plan), []);
    assert.equal(new Set(plan.mocks.flat(2).flatMap((m) => m.questions)).size, 5 * 147);
  });

  test("the same questions give the same papers", () => {
    assert.deepEqual(planBookMocks(pool(3), 2), planBookMocks(pool(3), 2));
  });

  test("the harder Module 2 is hard, and the easier one is not", () => {
    const questions = pool(9);
    const level = new Map(questions.map((q) => [q.id, q.difficulty]));
    for (const mock of planBookMocks(questions, 3).mocks) {
      assert.ok(mock[HARD].questions.every((id) => level.get(id) === "H"));
      const easier = mock.filter((m) => m.variant === "easy").flatMap((m) => m.questions);
      assert.ok(easier.every((id) => level.get(id) !== "H"));
    }
  });

  test("a book's questions go before the bank's", () => {
    const questions = pool(8, (_, n) => ({ book: n % 2 === 0 }));
    const plan = planBookMocks(questions, 2);
    const book = new Map(questions.map((q) => [q.id, q.book]));
    const all = plan.mocks.flat(2).flatMap((m) => m.questions);
    assert.deepEqual(problemsInPlan(plan), []);
    assert.ok(all.filter((id) => book.get(id)).length > all.length * 0.95);
  });

  test("a question printed in two places is used once, and the bank's copy of it is the one", () => {
    const questions = pool(2);
    const copy = { ...questions[0], id: "book:hardbook:1:1" };
    const plan = planBookMocks([copy, ...questions], 2);
    assert.deepEqual(plan.doubles, [["book:hardbook:1:1", "q1"]]);
    assert.ok(!plan.mocks.flat(2).some((m) => m.questions.includes("book:hardbook:1:1")));
  });

  test("a question that is the same but for its numbers is not on one paper twice", () => {
    const twins = pool(6, (_, n) => (n <= 5 ? { text: `find the value of c when it is ${n} times larger` } : {}));
    const plan = planBookMocks(twins, 5);
    for (const mock of plan.mocks) {
      const here = mock.flatMap((m) => m.questions).filter((id) => ["q1", "q2", "q3", "q4", "q5"].includes(id));
      assert.ok(here.length <= 1);
    }
  });

  test("too few questions are said out loud, and nothing is made up", () => {
    assert.match(problemsInPlan(planBookMocks(pool(1), 2)).join("\n"), /missing/);
  });
});

describe("the function that puts one on the site", () => {
  const sql = readFileSync(
    path.resolve(__dirname, "../supabase/migrations/20261223120000_a_mock_made_from_the_books.sql"), "utf8");

  test("makes a draft, and is closed to the browser", () => {
    assert.match(sql, /insert into public\.mocks \(title, kind, status\) values \(p_title, 'manual', 'draft'\)/);
    assert.match(sql, /revoke all on function public\.create_mock_from_questions\(text, jsonb\)\s+from public, anon, authenticated;/);
  });
});

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readOwnAnswerShape, readOwnMockKeys, readOwnMockQuestions, readOwnReviewQuestion } from "../src/lib/mock-questions";

// A BOOK'S OWN QUESTION ON A MOCK. What reaches a student in the middle of an
// exam may not hold the answer, and it is the select() that keeps it out.

const ID = "book:hardbook:1:2";
const row = {
  id: ID, section: "math", domain: "Algebra", skill: "Linear functions", difficulty: "H", question_type: "mcq",
  question: "What is $x$?", picture: null, choices: [{ label: "A", text: "$1$", picture: null }], answer: "A",
};

function database(reply: Record<string, unknown>) {
  const selects: string[] = [];
  const from = (table: string) => {
    const query: unknown = new Proxy({}, {
      get: (_, name) => {
        if (name === "then") return (done: (r: unknown) => unknown) => Promise.resolve({ data: reply[table], error: null }).then(done);
        return (columns: unknown) => {
          if (name === "select") selects.push(`${table}: ${columns}`);
          return query;
        };
      },
    });
    return query;
  };
  return { db: { from } as never, selects };
}

describe("a book's own question on a mock", () => {
  test("is drawn for the exam without its answer being read", async () => {
    const { db, selects } = database({ book_own_questions: [row] });
    const [shown] = await readOwnMockQuestions(db, ["bank-id", ID]);
    assert.match(shown.stem_html, /<math/);
    assert.deepEqual(Object.keys(shown).sort(), ["choices", "id", "question_type", "section", "stem_html", "stimulus_html"]);
    assert.ok(selects.every((s) => !s.includes("answer")));
  });

  test("costs nothing on a mock that has none", async () => {
    const { db, selects } = database({});
    assert.deepEqual(await readOwnMockQuestions(db, ["bank-id"]), []);
    assert.deepEqual(await readOwnMockKeys(db, ["bank-id"]), []);
    assert.deepEqual(selects, []);
  });

  test("an answer is checked against its kind and its choices", async () => {
    const { db } = database({ book_own_questions: { question_type: "mcq", choices: row.choices } });
    assert.equal((await readOwnAnswerShape(db, ID))?.question_type, "mcq");
  });

  test("the solution comes with the review, and not when it is withheld", async () => {
    const place = { number: 2, steps: ["$x = 1$"], own: { answer: "A" }, chapter: { book: { title: "HardBook" } } };
    const open = database({ book_own_questions: row, book_questions: place });
    const shown = await readOwnReviewQuestion(open.db, ID, { withSolution: true });
    assert.equal(shown.solution?.steps.length, 1);
    assert.equal(shown.book, "HardBook");

    const held = database({ book_own_questions: row, book_questions: place });
    assert.equal((await readOwnReviewQuestion(held.db, ID, { withSolution: false })).solution, null);
    assert.ok(held.selects.every((s) => !s.includes("answer")));
  });
});

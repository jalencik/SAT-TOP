import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// TAPPING A QUESTION IN SAVED OR MISTAKES OPENS THAT QUESTION.
//
// It did not, from 2026-09-08 until this test was written. A card linked by
// its POSITION in the list ("start=3"), counted newest first, and
// /app/practice turned the list round to oldest first before counting to 3.
// In a list of twenty, not one card opened its own question.
//
// Both halves are correct on their own, which is why nothing caught it: the
// list is right to number its cards from the top, and the page is right to
// start "Practice them all" from the questions left alone longest. So the two
// are run TOGETHER here - the link the list really builds, handed to the lines
// of the page that really read it.
//
// Lifted out of the source and run, the house pattern (see
// tests/fu-practice-late-writes.test.ts): a client component and a page cannot
// be imported under the react-server condition this runner imposes.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalise line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const page = stripComments(read("src/app/app/practice/page.tsx"));
const list = stripComments(read("src/components/practice/SortedQuestionList.tsx"));
const SCREENS = {
  saved: stripComments(read("src/app/app/saved/page.tsx")),
  mistakes: stripComments(read("src/app/app/mistakes/page.tsx")),
};

// The index just past the brace that closes the one opened at `open`.
function closeOf(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}" && (depth -= 1) === 0) return i + 1;
  }
  throw new Error("no closing brace");
}

// Transpiles a piece of the app's TypeScript and runs it as the body of a
// function taking `params`. `cjs`, not the CommonJS name: the lint rule
// @next/next/no-assign-module-variable refuses that name even in a test.
function lift<T>(body: string, params: string[]): (...args: unknown[]) => T {
  const source = `cjs.exports = function make(${params.join(", ")}) {\n${body}\n};`;
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: "lifted.ts",
  }).outputText;
  const cjs = { exports: undefined as unknown };
  (vm.runInThisContext(`(function (cjs) {\n${js}\n})`) as (c: typeof cjs) => void)(cjs);
  return cjs.exports as (...args: unknown[]) => T;
}

// The link SortedQuestionList puts on one card.
const template = list.match(/href=\{(`[^`]*`)\}/);
assert.ok(template, "SortedQuestionList no longer builds a card's link from one template");
const cardLink = lift<string>(`return ${template[1]};`, ["hrefBase", "item", "index"]);

const sizeMatch = page.match(/const SESSION_SIZE = (\d+);/);
assert.ok(sizeMatch, "the page no longer names its sitting size");
const SESSION_SIZE = Number(sizeMatch[1]);

// The page's own lines between "is the list empty" and the opening read: the
// questions this sitting holds, in the order the student meets them.
const emptyCheck = page.indexOf("if (ids.length === 0) {");
const openingRead = page.indexOf("const initialBundle");
assert.ok(emptyCheck !== -1 && openingRead > emptyCheck, "the page's shape changed - re-anchor this test");
const firstAt = page.indexOf("function first(");
const chooseSitting = lift<string[]>(
  `${page.slice(firstAt, closeOf(page, page.indexOf("{", firstAt)))}
   const SESSION_SIZE = ${SESSION_SIZE};
   ${page.slice(closeOf(page, page.indexOf("{", emptyCheck)), openingRead)}
   return sitting;`,
  ["ids", "sp"]
);

function open(href: string, ids: string[]): string[] {
  const url = new URL(href, "https://example.test");
  assert.equal(url.pathname, "/app/practice");
  return [...chooseSitting(ids, Object.fromEntries(url.searchParams))];
}

// Newest first, the order both list screens show.
const questions = (n: number) => Array.from({ length: n }, (_, i) => `question-${i + 1}`);

for (const [name, screen] of Object.entries(SCREENS)) {
  const base = screen.match(/hrefBase="([^"]+)"/)?.[1];

  describe(`${name}: a card opens its own question`, () => {
    test("every card, in lists of every size", () => {
      assert.ok(base, "the screen no longer passes a link stem");
      for (const n of [1, 2, 3, 20, 51, 130]) {
        const ids = questions(n);
        const wrong: string[] = ids.filter((id, index) => open(cardLink(base, { id }, index), ids)[0] !== id);
        assert.equal(wrong.length, 0, `${wrong.length} of ${n} cards open a different question`);
      }
    });

    test("Next then walks on down the list the card was tapped in", () => {
      const ids = questions(130);
      assert.deepEqual(open(cardLink(base, { id: ids[3] }, 3), ids), ids.slice(3, 3 + SESSION_SIZE));
      assert.deepEqual(open(cardLink(base, { id: ids[129] }, 129), ids), [ids[129]]);
    });

    test("a card for a question that has since left the list still opens it", () => {
      // Un-save a question on the practice screen, go back to a Saved list the
      // browser had kept, and tap the same card - or just refresh. It must be
      // the question on the card, not whichever one took its place.
      const ids = questions(60);
      const sitting = open(cardLink(base, { id: "question-gone" }, 5), ids);
      assert.deepEqual(sitting, ["question-gone", ...ids.slice(0, SESSION_SIZE - 1)]);
    });

    test("Practice them all still starts from the questions left alone longest", () => {
      const all = screen.match(/href="([^"]*start=0[^"]*)"/)?.[1];
      assert.ok(all, "the Practice them all link has moved");
      const ids = questions(130);
      assert.deepEqual(open(all, ids), [...ids].reverse().slice(0, SESSION_SIZE));
    });

    test("no sitting is ever longer than one session", () => {
      const ids = questions(130);
      for (const [index, id] of ids.entries()) {
        assert.ok(open(cardLink(base, { id }, index), ids).length <= SESSION_SIZE);
      }
    });
  });
}

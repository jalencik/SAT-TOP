import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// A MATH QUESTION MUST NOT RUN 4 MB OF CALCULATOR NOBODY ASKED FOR.
//
// ExamTopBar calls warmDesmos() at idle on every Math question. It used to
// call loadDesmos(), which appends a real <script> - and a script tag is
// fetched AND EXECUTED. Measured 2026-10-01: calculator.js is ~1.05 MB over
// the wire and ~4.0 MB of JavaScript once unpacked. requestIdleCallback only
// chose when the download started; parsing and running it landed whenever the
// bytes arrived, which on a cheap phone is a freeze in the middle of a student
// tapping answers - on every Math session, for students most of whom never
// open the calculator. The connection gate (effectiveType === "4g") measures
// the network, not the CPU, so a slow phone on a fast line always passed.
//
// The rule these tests pin: the speculative tier DOWNLOADS ONLY (a one-time
// <link rel="prefetch">), and the script runs only on intent
// (prefetchDesmosNow, pointer on the button) or on open.
//
// DesmosCalculator.tsx is a "use client" component and cannot be imported
// under --conditions=react-server. Its tier functions are plain module-level
// code, though, so this file transpiles it with the project's own TypeScript
// and runs it in a sandbox against a fake document. React and the panel's
// imports are stubbed out; nothing here renders the component.

const ROOT = path.resolve(__dirname, "..");
const FILE = "src/components/practice/DesmosCalculator.tsx";

const compiled = ts.transpileModule(readFileSync(path.join(ROOT, FILE), "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
  fileName: "DesmosCalculator.tsx",
}).outputText;

type FakeElement = {
  tagName: string;
  attributes: Record<string, string>;
  removed: boolean;
  remove: () => void;
  setAttribute: (name: string, value: string) => void;
  [key: string]: unknown;
};

type Connection = { effectiveType?: string; saveData?: boolean } | undefined;

// A fresh copy of the module per test: its single-flight promise and its
// one-time flags are module state, and a test that inherited the previous
// test's state would prove nothing.
function load(connection: Connection) {
  const head: FakeElement[] = [];
  const makeElement = (tag: string): FakeElement => {
    const el: FakeElement = {
      tagName: tag.toUpperCase(),
      attributes: {},
      removed: false,
      remove() {
        el.removed = true;
        const i = head.indexOf(el);
        if (i !== -1) head.splice(i, 1);
      },
      setAttribute(name: string, value: string) {
        el.attributes[name.toLowerCase()] = value;
      },
    };
    return el;
  };
  const document = {
    head: {
      appendChild(el: FakeElement) {
        head.push(el);
        return el;
      },
    },
    createElement: makeElement,
    activeElement: null,
  };
  const window: Record<string, unknown> = {};
  const navigator = connection === undefined ? {} : { connection };

  // Every import of the file - React, the panel, the icons, the theme hook -
  // resolves to a harmless stub. Only module-level code runs here.
  //
  // The CommonJS holder is called `cjs`, not `module`: Next's lint rule
  // @next/next/no-assign-module-variable errors on ANY variable named
  // `module`, test files included, and would fail `npm run lint`. The sandbox
  // still sees it as `module`, which is what the transpiled code writes to.
  const stub = new Proxy({}, { get: () => () => null });
  const cjs = { exports: {} as Record<string, unknown> };
  const sandbox = vm.createContext({
    module: cjs,
    exports: cjs.exports,
    require: () => stub,
    window,
    document,
    navigator,
    Promise,
  });
  vm.runInContext(compiled, sandbox, { filename: FILE });

  const warmDesmos = cjs.exports.warmDesmos as () => void;
  const prefetchDesmosNow = cjs.exports.prefetchDesmosNow as () => void;
  const byRel = (rel: string) => head.filter((el) => el.tagName === "LINK" && el.rel === rel);
  const scripts = () => head.filter((el) => el.tagName === "SCRIPT");
  return { warmDesmos, prefetchDesmosNow, head, byRel, scripts };
}

const FAST = { effectiveType: "4g", saveData: false };

describe("the speculative warm downloads the calculator and never runs it", () => {
  test("both tiers keep their exported names and take no arguments", () => {
    // ExamTopBar and the mock's ExamScreen both call these. A renamed or
    // re-signatured export is a silent no-op in the caller's idle callback.
    const { warmDesmos, prefetchDesmosNow } = load(FAST);
    assert.equal(typeof warmDesmos, "function");
    assert.equal(typeof prefetchDesmosNow, "function");
    assert.equal(warmDesmos.length, 0);
    assert.equal(prefetchDesmosNow.length, 0);
  });

  test("on a fast line, a Math question prefetches the file and adds no <script>", () => {
    const { warmDesmos, byRel, scripts } = load(FAST);
    warmDesmos();
    assert.equal(
      scripts().length,
      0,
      "warmDesmos appended a <script>: the browser will parse and run ~4 MB of Desmos in the middle of the question"
    );
    assert.equal(byRel("prefetch").length, 1, "the fast-line warm should leave exactly one prefetch link");
  });

  test("the prefetch asks for the exact URL, in the exact mode, the script will", () => {
    // A prefetch only helps if the later <script> finds it in the HTTP cache.
    // That needs the same URL and the same request mode: the script tag has no
    // crossorigin attribute (a no-cors, credentialed fetch), so the prefetch
    // must not have one either, or the two land in different cache entries and
    // the tap downloads the megabyte a second time.
    const { warmDesmos, prefetchDesmosNow, byRel, scripts } = load(FAST);
    warmDesmos();
    prefetchDesmosNow();
    const [link] = byRel("prefetch");
    const [script] = scripts();
    assert.ok(link, "no prefetch link");
    assert.ok(script, "intent did not start the script");
    assert.equal(link.href, script.src, "the prefetch and the script request different URLs");
    assert.match(String(link.href), /^https:\/\/www\.desmos\.com\//);
    assert.equal(link.crossOrigin ?? null, script.crossOrigin ?? null, "prefetch and script disagree on CORS mode");
    assert.equal(
      link.attributes.crossorigin ?? null,
      script.attributes.crossorigin ?? null,
      "prefetch and script disagree on the crossorigin attribute"
    );
  });

  test("every later Math question adds nothing: the prefetch happens once per page", () => {
    const { warmDesmos, byRel, scripts, head } = load(FAST);
    for (let i = 0; i < 5; i++) warmDesmos();
    assert.equal(byRel("prefetch").length, 1, "a second prefetch link is a second download request");
    assert.equal(scripts().length, 0);
    // Tier 1 (preconnect + dns-prefetch) is also once per page.
    assert.equal(byRel("preconnect").length, 1);
    assert.equal(byRel("dns-prefetch").length, 1);
    assert.equal(head.length, 3);
  });

  test("a line that cannot afford it, or asked to save data, downloads nothing speculatively", () => {
    for (const connection of [
      { effectiveType: "3g", saveData: false },
      { effectiveType: "4g", saveData: true },
      undefined, // no Network Information API: no evidence, so no spend
    ] as Connection[]) {
      const { warmDesmos, byRel, scripts } = load(connection);
      warmDesmos();
      assert.equal(byRel("prefetch").length, 0, `prefetched on ${JSON.stringify(connection)}`);
      assert.equal(scripts().length, 0, `ran the script on ${JSON.stringify(connection)}`);
      // The free tier still applies everywhere.
      assert.equal(byRel("preconnect").length, 1);
    }
  });
});

describe("intent still runs the calculator early", () => {
  test("pointer on the button starts the script on any line, and only once", () => {
    // The student has said they want it, so this is no longer speculative and
    // the connection gate does not apply.
    const { prefetchDesmosNow, scripts } = load({ effectiveType: "2g", saveData: false });
    prefetchDesmosNow();
    prefetchDesmosNow();
    assert.equal(scripts().length, 1, "intent should append exactly one <script>, single-flight");
  });

  test("once the script is on its way, the idle warm adds nothing", () => {
    const { warmDesmos, prefetchDesmosNow, byRel, scripts } = load(FAST);
    prefetchDesmosNow();
    warmDesmos();
    assert.equal(scripts().length, 1);
    assert.equal(byRel("prefetch").length, 0, "a prefetch after the script started is a wasted request");
  });
});

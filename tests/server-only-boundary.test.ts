import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

// WHAT A CLIENT COMPONENT IS ALLOWED TO TAKE FROM A SERVER MODULE.
//
// src/lib/supabase/server.ts opens with `import "server-only"` and says why in
// its own comment: so that importing it from a client component is a build
// error "rather than a silent leak of that key into the browser bundle". That
// guard works - but it fires when Next builds, and only if somebody builds.
//
// THE RULE IS NOT "never import from a server module". Next.js deliberately
// allows one thing: a "use server" function. It replaces that export with an
// RPC stub in the client bundle, so the module itself never ships. Thirty
// components here rely on that, correctly - every admin control, every form
// that saves.
//
// What Next CANNOT stub is an ordinary export. A plain const has no RPC
// equivalent, so importing one drags the whole module, and everything behind
// it, into the browser graph.
//
// This is not hypothetical. PastPapersList is a client component and had
//
//     import type { PastPaperListRow } from "@/lib/past-papers";
//
// which is safe: a type import is erased before any bundle exists. It was
// changed to ALSO take a value from the same module - one small label map -
// and that is a different act entirely, because past-papers.ts carries the
// service-role Supabase client, Clerk's server auth and server actions behind
// it. `tsc --noEmit` passed. `eslint` passed. Neither models the server/client
// boundary, so the only thing that caught it was starting the dev server and
// reading the error: too late, and too manual, for something whose failure
// mode is a service-role key in a browser bundle.
//
// So: taint every module that imports "server-only", spread the taint through
// value imports, then allow a client component to take from a tainted module
// ONLY the exports that are themselves server actions.

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

const source = new Map(walk(SRC).map((f) => [f, readFileSync(f, "utf8")]));

// Resolve "@/lib/x" and "./x" to a file this map actually holds.
function resolveSpec(spec: string, from: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null; // a package, not ours
  for (const candidate of [
    base + ".ts",
    base + ".tsx",
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (source.has(candidate)) return candidate;
  }
  return null;
}

type ImportRecord = { target: string; names: string[] };

// VALUE imports only. `import type { X } from "y"` and `import { type X }` are
// erased by the compiler and cannot drag a module into a bundle - which is
// exactly why the safe version of the PastPapersList import was safe.
function valueImportDetails(code: string, from: string): ImportRecord[] {
  const out: ImportRecord[] = [];
  const re = /^\s*import\s+(type\s+)?([\s\S]*?)\s*from\s+["']([^"']+)["']/gm;
  for (const m of code.matchAll(re)) {
    if (m[1]) continue; // import type { ... }
    const clause = (m[2] ?? "").trim();
    const target = resolveSpec(m[3], from);
    if (!target) continue;

    const names: string[] = [];
    const braced = /\{([\s\S]*?)\}/.exec(clause);
    if (braced) {
      for (const raw of braced[1].split(",")) {
        const piece = raw.trim();
        if (!piece) continue;
        if (/^type\s/.test(piece)) continue; // inline type specifier, erased
        names.push(piece.split(/\s+as\s+/)[0].trim());
      }
    }
    // A default or namespace import takes the module wholesale.
    const outside = clause.replace(/\{[\s\S]*?\}/, "").replace(/,/g, "").trim();
    if (outside) names.push(outside.replace(/^\*\s+as\s+/, ""));

    if (names.length > 0) out.push({ target, names });
  }
  return out;
}

const SERVER_ONLY = /^\s*import\s+["']server-only["']/m;

// Is `name` exported from `file` as a "use server" function? Next can replace
// those, and only those, with an RPC stub. Two shapes appear in this codebase:
// a whole-file "use server" directive, and the inline one this project uses -
//     export async function savePastPaperScore(...) { "use server"; ... }
function isServerAction(file: string, name: string): boolean {
  const code = source.get(file) ?? "";
  if (/^\s*["']use server["']/.test(code)) return true;
  const decl = new RegExp(
    `export\\s+(?:async\\s+)?(?:function\\s+${name}\\b|const\\s+${name}\\b)`
  ).exec(code);
  if (!decl) return false;
  // The directive must be the first statement of the body, so look only at the
  // opening of the declaration rather than anywhere in the file.
  return /["']use server["']/.test(code.slice(decl.index, decl.index + 400));
}

const isClientModule = (code: string) => /^\s*["']use client["']/.test(code);

// Taint the server-only modules, then spread through value imports.
//
// TAINT STOPS AT A "use client" MODULE, and that is the whole subtlety. A
// client component that calls a server action is the supported pattern, so
// BugReportModal legitimately imports one - but BugReportModal is itself
// "use client", which means Next has already drawn the boundary there and
// nothing server-side survives past it. Spreading taint through it would
// condemn every component that renders a modal, which is most of them, and
// the noise would bury the one real finding this exists for. Client modules
// are not exempt from the rule; they are checked by it directly, below.
const tainted = new Set<string>();
for (const [file, code] of source) if (SERVER_ONLY.test(code)) tainted.add(file);
const seedCount = tainted.size;

let grew = true;
while (grew) {
  grew = false;
  for (const [file, code] of source) {
    if (tainted.has(file) || isClientModule(code)) continue;
    if (valueImportDetails(code, file).some((i) => tainted.has(i.target))) {
      tainted.add(file);
      grew = true;
    }
  }
}

const clientFiles = [...source.entries()].filter(([, code]) => isClientModule(code));

const rel = (f: string) => path.relative(ROOT, f).replace(/\\/g, "/");

describe("the server/client boundary", () => {
  test("the guard this relies on still exists", () => {
    // If `import "server-only"` were ever dropped everywhere, this file would
    // pass by finding nothing to check - green, and proving nothing.
    assert.ok(
      seedCount >= 1,
      'no module declares `import "server-only"` any more, so this test checks nothing'
    );
  });

  test("there are client components to check", () => {
    assert.ok(clientFiles.length > 20, `only found ${clientFiles.length} "use client" files`);
  });

  test("a client component takes only server actions out of a server module", () => {
    const offenders: string[] = [];
    for (const [file, code] of clientFiles) {
      for (const { target, names } of valueImportDetails(code, file)) {
        if (!tainted.has(target)) continue;
        for (const name of names) {
          if (!isServerAction(target, name)) {
            offenders.push(`${rel(file)} takes ${name} from ${rel(target)}`);
          }
        }
      }
    }
    assert.deepEqual(
      offenders,
      [],
      "a client component takes a plain value out of a server-only module. Next can " +
        'replace a "use server" export with an RPC stub, but not an ordinary one, so ' +
        "this ships the module - and behind these sit the service-role Supabase key " +
        "and Clerk's server auth. Move the value into a module with no server " +
        "imports; src/lib/past-paper-subject.ts exists for exactly this reason."
    );
  });
});

// ---------------------------------------------------------------------------
// THE PAPER-SAT SUBJECT REACHES THE SCREEN.
//
// 'rw' names two different tests. Everything that turns a section into words
// for a student has to ask the SUBJECT, because asking the section returns
// Reading for both - which is what the catalogue did, so all sixteen Writing
// passages introduced themselves as "Reading · Passage 1 of 4" on the one
// screen a student uses to choose what to practise.

describe("a Writing passage says it is Writing", () => {
  const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
  const noComments = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  test("the catalogue card is labelled by subject", () => {
    const list = noComments(read("src/components/practice/PastPapersList.tsx"));
    assert.match(list, /PAST_PAPER_SUBJECT_LABEL\[row\.subject\]/);
    assert.doesNotMatch(
      list,
      /row\.section === "math" \? "Math" : "Reading"/,
      "labelled from the section, this prints Reading on every Writing card"
    );
  });

  test("the card's unit word is chosen by subject", () => {
    const list = noComments(read("src/components/practice/PastPapersList.tsx"));
    assert.match(
      list,
      /row\.subject === "math"\s*\?\s*t\("Part \{index\} of \{count\}", unitVars\)\s*:\s*t\("Passage \{index\} of \{count\}", unitVars\)/
    );
  });

  test("leaving a passage returns to that passage's own tab", () => {
    // ?subject=rw resolves to Reading, so a Writing passage used to send the
    // student back to the one tab their passage is not listed on.
    const page = noComments(read("src/app/app/past-papers/[sectionId]/page.tsx"));
    assert.match(page, /past-papers\?subject=\$\{section\.subject\}/);
  });

  test("the directions are chosen by subject", () => {
    // Reading's directions above a Writing passage never mention the underlined
    // portion or NO CHANGE, without which a Writing question is unanswerable.
    const view = noComments(read("src/components/practice/PaperSectionView.tsx"));
    assert.match(view, /subject === "writing" \?/);
    assert.match(view, /NO\s+CHANGE/);
  });

  test("a question with no stem renders no stem block", () => {
    // 101 of the 156 Writing questions have no stem: the question IS the
    // underlined phrase. Rendered unconditionally, each carried an empty div
    // with a 16px margin, doubling the gap on two thirds of the test.
    const view = noComments(read("src/components/practice/PaperSectionView.tsx"));
    assert.match(view, /stemIsPresent\(q\.stemHtml\)\s*\?/);
  });

  test("the clock belongs to the test being sat", () => {
    const lib = noComments(read("src/lib/past-papers.ts"));
    assert.match(lib, /writing: \{ minutes: 35, questions: 44 \}/);
    assert.match(lib, /reading: \{ minutes: 65, questions: 52 \}/);
  });
});

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

// THE PUBLISHED SCORES ON THE LANDING PAGE.
//
// They used to be a table of name cards, two across on a phone, with the chosen
// student's report under all fifteen of them: a tap changed something more than
// a screen further down, and nothing on the screen moved. Now the scores are a
// small board and the report stands right under it.
//
// ScoreExplorer.tsx is a client component, so it can't be loaded here. Its two
// small functions are lifted out of the source and run; the rest is markup and
// is read as text.

const source = readFileSync(
  path.join(process.cwd(), "src/components/landing/ScoreExplorer.tsx"),
  "utf8",
).replace(/\r\n/g, "\n");

/** Runs one of the file's own functions, so the arithmetic tested is the one that ships. */
function lift<T>(name: string, before = ""): T {
  const match = source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`));
  assert.ok(match, `ScoreExplorer no longer has ${name}`);
  const js = ts.transpileModule(match[0], { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(`${before}\n${js}\nreturn ${name};`)() as T;
}

describe("the board of published scores", () => {
  const button = source.match(/<button[\s\S]*?<\/button>/)?.[0] ?? "";

  test("every score is a button a thumb can hit", () => {
    assert.ok(button, "the scores are no longer buttons");
    assert.match(button, /min-h-(1[1-9]|[2-9]\d)\b/, "a score is lower than 44px");
    const narrowest = source.match(/minmax\(([\d.]+)rem,1fr\)/);
    assert.ok(narrowest, "the board no longer says how narrow a score may get");
    assert.ok(Number(narrowest[1]) * 16 >= 44, `a score may shrink to ${Number(narrowest[1]) * 16}px`);
  });

  test("a score says whose it is, and which one is chosen", () => {
    // "1460" is on the board twice. Without the name both read the same aloud.
    assert.match(button, /aria-label=\{`\$\{student\.total\}, \$\{student\.name\}`\}/);
    assert.match(button, /aria-pressed=\{active\}/);
  });

  test("the board is named and says what a tap does", () => {
    assert.match(source, /role="group"\s+aria-label="Published student scores"\s+aria-describedby="scores-hint"/);
    assert.match(source, /<p id="scores-hint"/);
  });

  test("a short last row leaves no hole", () => {
    // The old table was drawn in hairlines, so a missing card left an empty
    // outlined square, and it needed filler cells for every count the owner
    // might publish. Separate buttons with space between them need none.
    assert.match(source, /grid-cols-\[repeat\(auto-fit,/);
    assert.doesNotMatch(button, /\bborder/, "the scores have rules around them again");
  });

  test("the report stands right after the board, and is read out when it changes", () => {
    const board = source.indexOf("</button>");
    const report = source.indexOf('aria-live="polite"');
    assert.ok(board > 0 && report > board, "the report has moved away from the board");
    assert.doesNotMatch(source.slice(board, report), /<(section|h2|p)\b/, "something stands between them");
  });
});

describe("one student's report", () => {
  test("the gain is only shown where the score from before is known", () => {
    const gainOf = lift<(s: { fromScore: number; total: number }) => number | null>("gainOf");
    assert.equal(gainOf({ fromScore: 1430, total: 1500 }), 70);
    assert.equal(gainOf({ fromScore: 0, total: 1500 }), null, "an unknown first score became a gain of 1500");
    assert.equal(gainOf({ fromScore: 1500, total: 1500 }), null, "+0 points is not a gain");
    assert.equal(gainOf({ fromScore: 1520, total: 1500 }), null, "a lower score was drawn as a gain");
  });

  test("a bar runs from 200 to 800, the range a section is scored in", () => {
    // Drawn from zero, the lowest score there is would fill a quarter of it.
    const sectionPercent = lift<(score: number) => number>(
      "sectionPercent",
      "const SECTION_MIN = 200, SECTION_MAX = 800;",
    );
    assert.equal(sectionPercent(200), 0);
    assert.equal(sectionPercent(500), 50);
    assert.equal(sectionPercent(800), 100);
    assert.equal(sectionPercent(900), 100, "a typing mistake in Admin draws past the end of the bar");
    assert.equal(sectionPercent(0), 0);
    assert.match(source, /const SECTION_MIN = 200;\s*const SECTION_MAX = 800;/);
  });

  test("the bar is hidden from a screen reader, which already has the number", () => {
    const bar = source.slice(source.indexOf("function SectionBar"));
    assert.match(bar, /<dt[\s\S]*?<dd[\s\S]*?<dd aria-hidden="true"/);
    assert.doesNotMatch(bar.slice(bar.indexOf("<dt")), /<\/dd>\s*<div/, "only dt and dd may stand in a group of a dl");
  });

  test("the students' own words are marked as Uzbek", () => {
    assert.match(source, /<blockquote lang="uz"/);
  });
});

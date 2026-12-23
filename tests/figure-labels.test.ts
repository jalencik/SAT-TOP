// THE WORDS INSIDE A DRAWING STAND WHERE A STUDENT CAN READ THEM.
//
// In December 2026 nine drawings had a label on top of another one, or cut off
// at the edge. Eight had been typed that way, most of them with a side title
// that stood on one point and was turned around another, or that began in the
// middle of its axis and ran out at the top. scripts/fix-figure-labels.ts put
// them right, and this keeps a new drawing from being typed like that again.
// The ninth is a matter of fonts: two rules in globals.css give its letters the
// empty paper around the drawing.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DRAWINGS, isRight, moveLabels } from "../scripts/fix-figure-labels";

type Question = Parameters<typeof isRight>[0] & { position: number };
const sections = readdirSync("scripts/data")
  .filter((file) => file.endsWith(".json"))
  .map((file) => ({ file, questions: (JSON.parse(readFileSync(`scripts/data/${file}`, "utf8")) as { questions?: Question[] }).questions ?? [] }));

const DRAWING = /<svg viewBox="0 0 [\d.]+ ([\d.]+)"[\s\S]*?<\/svg>/g;
const SIDE_TITLE = /<text x="([^"]+)" y="([^"]+)" font-size="([\d.]+)"([^>]*) transform="rotate\(-90 ([\d.-]+) ([\d.-]+)\)"[^>]*>([^<]*)</g;

describe("the words inside a drawing", () => {
  it("a side title is turned around the point it stands on, and fits", () => {
    let titles = 0;
    const wrong = new Set<string>();
    for (const { file, questions } of sections)
      for (const q of questions)
        for (const html of [q.stem_html, q.stimulus_html, ...(q.choices ?? []).map((choice) => choice.html)])
          for (const [drawing, height] of (html ?? "").matchAll(DRAWING))
            for (const [, x, y, size, rest, aroundX, aroundY, words] of drawing.matchAll(SIDE_TITLE)) {
              titles++;
              // About as long as it is printed: a letter is a little over half as wide as it is high.
              const long = words.length * Number(size) * 0.55;
              const low = rest.includes('text-anchor="middle"') ? Number(y) + long / 2 : Number(y);
              if (x !== aroundX || y !== aroundY || low > Number(height) || low - long < 0) wrong.add(`${file}, question ${q.position}: "${words}"`);
            }
    assert.ok(titles > 40, `only ${titles} side titles were found, so this is looking in the wrong place`);
    assert.deepEqual([...wrong], []);
  });

  it("the corrected drawings are still the ones the owner approved", () => {
    const wrong = DRAWINGS.flatMap((drawing) =>
      (sections.find(({ file }) => file === `${drawing.section}.json`)?.questions ?? [])
        .filter((q) => drawing.questions.includes(q.position) && !isRight(q, drawing))
        .map((q) => `${drawing.section}, question ${q.position}`),
    );
    assert.deepEqual(wrong, [], "run: npx tsx scripts/fix-figure-labels.ts");
  });

  it("the script moves labels and refuses anything else", () => {
    const html = '<svg viewBox="0 0 9 9"><rect x="1" y="2" height="3"/><text x="1" y="5">7</text></svg>';
    const move = (now: string, right: string) =>
      moveLabels(html, { section: "a test", questions: [1], field: "stem_html", what: "", approved: [], moves: [[now, right, 1]] });
    assert.equal(move('<text x="1"', '<text x="4"'), html.replace('<text x="1"', '<text x="4"'));
    assert.throws(() => move('height="3"', 'height="4"'), /more than the place of a label/);
    assert.throws(() => move('y="5"', 'y="6"'), /would mark another value/);
    assert.throws(() => move('<text x="2"', '<text x="4"'), /found 0 labels/);
  });

  it("letters past the edge of a drawing are shown, small and enlarged", () => {
    const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.match(css, /\.prose-question svg,\s*\.figure-zoom-plate svg\s*\{\s*overflow: visible;\s*\}/);
    assert.match(css, /\.figure-zoom-plate svg\s*\{\s*padding: 0 max\(0px, 3% - 12px\);\s*\}/);
  });
});

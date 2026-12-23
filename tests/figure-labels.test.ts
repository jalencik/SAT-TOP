// THE WORDS INSIDE A DRAWING STAND WHERE A STUDENT CAN READ THEM.
//
// In December 2026 nine drawings had a label on top of another one, or cut off
// at the edge. Eight had been typed that way, most of them with a side title
// that stood on one point and was turned around another, or that began in the
// middle of its axis and ran out at the top. scripts/fix-figure-labels.ts put
// them right, and this keeps a new drawing from being typed like that again.
// The ninth is a matter of fonts: two rules in globals.css give its letters the
// empty paper around the drawing. The same script then moved the numbers of three
// graphs to where the line has their values, and two names off the dark shapes of
// a map. In nine math questions the graph itself was wrong; those were drawn anew in
// scripts/math-graphs.ts, and the last part reads them like a student.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { corrected, DRAWINGS, fingerprint, isRight, moveLabels } from "../scripts/fix-figure-labels";
import { GRAPHS } from "../scripts/math-graphs";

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
    const held = DRAWINGS.flatMap((drawing) =>
      (sections.find(({ file }) => file === `${drawing.section}.json`)?.questions ?? [])
        .filter((q) => drawing.questions.includes(q.position))
        .map((q) => ({ name: `${drawing.section}, question ${q.position}`, right: isRight(q, drawing) })),
    );
    // The other eleven exist in the database only.
    assert.equal(held.length, 57);
    assert.deepEqual(held.filter(({ right }) => !right).map(({ name }) => name), [], "run: npx tsx scripts/fix-figure-labels.ts");
  });

  it("January 2017, question 2: the numbers stand where the line has these values", () => {
    const svg = sections.find(({ file }) => file === "2017-01-usa-math.json")!.questions.find((q) => q.position === 2)!.stem_html;
    const place = (number: string) => svg.match(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${number}<`))!.slice(1).map(Number);
    // A straight line through (2, 4) and (3.5, 7). A number is about 7 high and
    // stands on its y, so its middle is 3.5 above that.
    const [[left, bottom], [right, top]] = svg.match(/<polyline points="([^"]+)"/)![1].split(" ").map((point) => point.split(",").map(Number));
    for (const [minutes, feet] of [["2", "4"], ["3.5", "7"]]) {
      const height = bottom + ((place(minutes)[0] - left) * (top - bottom)) / (right - left);
      assert.ok(Math.abs(height - (place(feet)[1] - 3.5)) < 2, `at ${minutes} the line is at ${height}, and the ${feet} at ${place(feet)[1] - 3.5}`);
    }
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

describe("the math graphs that were drawn anew", () => {
  type Line = [x1: number, y1: number, x2: number, y2: number];
  type Spot = [x: number, y: number];
  const graph = (id: string, answer?: string) => GRAPHS.find((g) => g.id === id && g.answer === answer)!.svg;
  const tags = (svg: string, name: string): string[] => svg.match(new RegExp(`<${name} [^>]*>`, "g")) ?? [];
  const values = (tag: string, ...names: string[]) => names.map((name) => Number(tag.match(new RegExp(` ${name}="([^"]*)"`))![1]));
  const lines = (svg: string) => tags(svg, "line").map((tag) => values(tag, "x1", "y1", "x2", "y2") as Line);
  const dots = (svg: string) => tags(svg, "circle").filter((tag) => !tag.includes("fill")).map((tag) => values(tag, "cx", "cy") as Spot);
  const slanted = (svg: string) => lines(svg).filter(([x1, y1, x2, y2]) => x1 !== x2 && y1 !== y2);
  const away = ([x, y]: Spot, [x1, y1, x2, y2]: Line) => Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / Math.hypot(x2 - x1, y2 - y1);
  const angle = ([x, y]: Spot, a: Spot, b: Spot) => {
    const turn = Math.abs(Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x)) * (180 / Math.PI);
    return Math.min(turn, 360 - turn);
  };
  const near = (value: number, wanted: number, what: string, by = 0.05) => assert.ok(Math.abs(value - wanted) < by, `${what}: ${value}, not ${wanted}`);
  // Reads a place on the paper as (x, y), the way a student does: every mark on an
  // axis has the value of the printed number nearest to it. All of them have to agree.
  const reader = (svg: string) => {
    const [upright, flat] = [lines(svg).find(([x1, , x2]) => x1 === x2)!, lines(svg).find(([, y1, , y2]) => y1 === y2)!];
    const printed = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="(\d+)"(?: text-anchor="(\w+)")?>(−?\d+)</g)].map(([, x, y, size, side, words]) => {
      const half = 0.3 * Number(size) * words.length;
      return { at: [Number(x) + (side === "middle" ? 0 : side === "end" ? -half : half), Number(y) - 0.36 * Number(size)] as Spot, value: Number(words.replace("−", "-")) };
    });
    const marks = [
      ...[...svg.matchAll(/M([\d.]+) ([\d.]+)v6/g)].map(([, x, y]) => ({ at: [Number(x), Number(y) + 3] as Spot, far: Number(x) - upright[0] })),
      ...[...svg.matchAll(/M([\d.]+) ([\d.]+)h6/g)].map(([, x, y]) => ({ at: [Number(x) + 3, Number(y)] as Spot, far: flat[1] - Number(y) })),
    ];
    const distance = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const units = marks.map(({ at, far }) => far / printed.reduce((best, number) => (distance(number.at, at) < distance(best.at, at) ? number : best)).value);
    assert.equal(units.length, printed.length, "every printed number has its mark");
    for (const unit of units) near(unit, units[0], "the width of 1, from one mark to the next", 0.01);
    return ([x, y]: Spot): Spot => [(x - upright[0]) / units[0], (flat[1] - y) / units[0]];
  };
  // 201 spots along every curve of a drawing.
  const curves = (svg: string) =>
    [...svg.matchAll(/ d="M ([\d.]+) ([\d.]+) Q ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/g)].flatMap((found) => {
      const [x1, y1, x2, y2, x3, y3] = found.slice(1).map(Number);
      return Array.from({ length: 201 }, (_, n): Spot => {
        const t = n / 200;
        return [(1 - t) ** 2 * x1 + 2 * t * (1 - t) * x2 + t * t * x3, (1 - t) ** 2 * y1 + 2 * t * (1 - t) * y2 + t * t * y3];
      });
    });

  it("each is still the one the owner approved, and only takes the place of the drawing it was made for", () => {
    assert.deepEqual(GRAPHS.filter(({ svg, approved }) => fingerprint(svg) !== approved).map(({ id, answer = "" }) => id + answer), []);
    const drawing = DRAWINGS.find(({ redrawn }) => redrawn)!;
    assert.throws(() => corrected("<svg><text>R</text></svg>", drawing), /not the drawing that was drawn anew/);
    const [old, next] = ["<svg><text>4</text></svg>", "<svg><text>5</text></svg>"];
    assert.throws(() => corrected(old, { ...drawing, redrawn: [{ was: fingerprint(old), svg: next }], approved: [fingerprint(next)] }), /the words inside the drawing would change/);
  });

  it("an answer only takes the graph with its own letter", () => {
    assert.equal(GRAPHS.map(({ answer = "" }) => answer).join(""), "ABCD");
    const four = DRAWINGS.find(({ field, redrawn }) => field === "choices" && redrawn)!;
    const graphs = four.redrawn!.map(({ svg }) => svg);
    const row = (order: number[]) => ({ stem_html: "", stimulus_html: null, choices: order.map((n, at) => ({ label: "ABCD"[at], html: graphs[n] })) });
    assert.equal(isRight(row([0, 1, 2, 3]), four), true);
    assert.throws(() => isRight(row([1, 0, 2, 3]), four), /not the drawing that was drawn anew/);
    assert.throws(() => isRight(row([2, 2, 2, 2]), four), /not the drawing that was drawn anew/);
  });

  it("January 2017, question 22: a number under every bend, equal months, and the steepest fall between 3 and 4", () => {
    const svg = graph("2017-01-usa-math-022");
    const [zero, ...bends] = svg.match(/<polyline points="([^"]+)"/)![1].split(" ").map((point) => point.split(",").map(Number) as Spot);
    const numbers = [...svg.matchAll(/<text x="([\d.]+)" y="182" font-size="9" text-anchor="middle">(\d)</g)].map(([, x, month]) => [Number(x), Number(month)]);
    assert.deepEqual(numbers, bends.map(([x], n) => [x, n + 1]));
    assert.deepEqual([...svg.matchAll(/M([\d.]+) [\d.]+v6/g)].map(([, x]) => Number(x)), bends.map(([x]) => x));
    const steps = [zero, ...bends].slice(0, -1).map(([x, y], n) => ({ wide: bends[n][0] - x, falls: bends[n][1] - y }));
    assert.equal(new Set(steps.map(({ wide }) => wide)).size, 1, "the months are equally wide");
    assert.deepEqual(steps.map(({ falls }) => falls > 0), [false, true, false, true, false]);
    assert.ok(steps[3].falls > 1.5 * steps[1].falls);
  });

  it("January 2017, question 56: the right angle is at S, and the sides are 12 to 5", () => {
    const corners = (name: string) => tags(graph("2017-01-usa-math-056"), name)[0].match(/[\d.]+,[\d.]+/g)!.map((p) => p.split(",").map(Number) as Spot);
    const [R, S, T] = corners("polygon");
    near(angle(S, R, T), 90, "the angle at S");
    near(Math.hypot(R[0] - S[0], R[1] - S[1]) / Math.hypot(T[0] - S[0], T[1] - S[1]), 12 / 5, "RS to ST", 0.005);
    // The little square that marks it: from SR, through its own corner, to ST, 10 long each way.
    const [onSR, inside, onST] = corners("polyline");
    near(away(onSR, [...S, ...R]), 0, "the square from SR");
    near(away(onST, [...S, ...T]), 0, "the square from ST");
    for (const [from, to] of [[S, onSR], [S, onST], [onSR, inside], [onST, inside]]) near(Math.hypot(from[0] - to[0], from[1] - to[1]), 10, "a side of the square");
  });

  it("October 2017, question 13: the curve is y = 4(x - 3)² + 1", () => {
    const svg = graph("2017-10-usa-math-013");
    const [[left], [, bottom]] = [lines(svg)[0], lines(svg)[1]];
    const [low] = dots(svg).sort((a, b) => b[1] - a[1]);
    const unit = bottom - low[1];
    for (const [x, y] of [...curves(svg), ...dots(svg)]) near((bottom - y) / unit, 4 * ((x - left) / unit - 3) ** 2 + 1, `the height at ${x}`);
    assert.equal(dots(svg).length, 3);
  });

  it("October 2017, question 14: each answer shades its own part, and only B is where both inequalities are true", () => {
    for (const [answer, aboveFirst, belowSecond] of [["A", false, true], ["B", true, true], ["C", true, false], ["D", false, false]] as [string, boolean, boolean][]) {
      const svg = graph("2017-10-usa-math-014", answer);
      const read = reader(svg);
      const [first, second] = slanted(svg).map(([x1, y1, x2, y2]) => [read([x1, y1]), read([x2, y2])]);
      for (const [x, y] of first) near(y, x + 2, `${answer}, the first line at ${x}`);
      for (const [x, y] of second) near(2 * x + 3 * y, 6, `${answer}, the second line at ${x}`);
      const area = svg.match(/ d="M ([^"]*) Z" fill="#ccc"/)![1].split(" L ").map((p) => read(p.split(" ").map(Number) as Spot));
      const grey = (x: number, y: number) =>
        area.reduce((inside, [x1, y1], n) => {
          const [x2, y2] = area[(n + 1) % area.length];
          return y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1) ? !inside : inside;
        }, false);
      // Spots all over the paper, none of them on a line.
      for (let x = -4.85; x < 5; x += 0.5)
        for (let y = -4.35; y < 4.5; y += 0.5) assert.equal(grey(x, y), y > x + 2 === aboveFirst && 2 * x + 3 * y < 6 === belowSecond, `${answer} at (${x}, ${y})`);
    }
  });

  it("October 2017, question 18: the highest value is 2, and the curve goes through all five points", () => {
    const svg = graph("2017-10-usa-math-018");
    const read = reader(svg);
    near(Math.max(...curves(svg).map((spot) => read(spot)[1])), 2, "the highest value");
    for (const spot of dots(svg)) assert.ok(curves(svg).some((c) => Math.hypot(c[0] - spot[0], c[1] - spot[1]) < 0.6), `the curve misses (${read(spot)})`);
    assert.equal(dots(svg).length, 5);
  });

  it("two straight lines go through the points their question names", () => {
    for (const [id, points] of [["2017-10-usa-math-020", [[0, 3], [1, 1]]], ["2018-10-usa-math-009", [[-4, 0], [0, -4]]]] as [string, Spot[]][]) {
      const svg = graph(id);
      const read = reader(svg);
      const [[x1, y1, x2, y2]] = slanted(svg);
      for (const point of points) near(away(point, [...read([x1, y1]), ...read([x2, y2])]), 0, `${id}, how far (${point}) is from the line`, 0.01);
      // Where the graph has dots, they are these points.
      if (dots(svg).length) assert.deepEqual(dots(svg).map(read), points);
    }
  });

  it("October 2017, question 27: C is where the lines cross, DE is there, and the angles are the ones given", () => {
    const svg = graph("2017-10-usa-math-027");
    const [A, B, C, D, E] = dots(svg);
    const ends = lines(svg).map(([x1, y1, x2, y2]) => `${x1} ${y1} ${x2} ${y2}`);
    assert.deepEqual(ends, [[A, B], [A, D], [B, E], [D, E]].map(([from, to]) => `${from.join(" ")} ${to.join(" ")}`));
    for (const line of [[...A, ...D], [...B, ...E]] as Line[]) near(away(C, line), 0, "how far C is from the line");
    for (const [name, at, one, other, wanted] of [["A", A, B, C, 20], ["B", B, A, C, 100], ["D", D, C, E, 80], ["E", E, C, D, 40]] as [string, Spot, Spot, Spot, number][]) near(angle(at, one, other), wanted, `the angle at ${name}`, 0.1);
  });

  it("October 2017, question 51: the circle goes through both points and has radius 10", () => {
    const svg = graph("2017-10-usa-math-051");
    const [x, y, r] = values(tags(svg, "circle").find((tag) => tag.includes('fill="none"'))!, "cx", "cy", "r");
    const [centre, four, twenty] = dots(svg);
    assert.deepEqual(centre, [x, y]);
    for (const spot of [four, twenty]) near(Math.hypot(spot[0] - x, spot[1] - y), r, "from the centre to the point");
    const unit = (twenty[0] - four[0]) / 16;
    near(r / unit, 10, "the radius");
    near((four[1] - y) / unit, 6, "k");
  });
});

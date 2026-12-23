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
import { corrected, DRAWINGS, fingerprint, isRight, moveLabels, type Drawing } from "../scripts/fix-figure-labels";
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
    // The other nineteen exist in the database only.
    assert.equal(held.length, 61);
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

  // Taught on 23 December 2026 for the last thirteen drawings.
  it("several drawings in one question text each take the place of their own", () => {
    const [a, b, fresh] = ["<svg><text>A</text><line/></svg>", "<svg><text>B</text><line/></svg>", (letter: string) => `<svg><text>${letter}</text><path/></svg>`];
    const drawing: Drawing = {
      section: "a test", questions: [1], field: "stem_html", what: "", moves: [],
      redrawn: [{ was: fingerprint(a), svg: fresh("A") }, { was: fingerprint(b), svg: fresh("B") }],
      approved: [fingerprint(fresh("A")), fingerprint(fresh("B"))],
    };
    const html = `<p>Which graph?</p>${a}${b}`;
    assert.equal(corrected(html, drawing), `<p>Which graph?</p>${fresh("A")}${fresh("B")}`);
    assert.equal(corrected(corrected(html, drawing), drawing), corrected(html, drawing), "a text that is already right comes back as it is");
    assert.throws(() => corrected(`${a}${a}`, drawing), /not the drawing that was drawn anew/);
    assert.throws(() => corrected(a, drawing), /found 1 drawings in one question, not 2/);
  });

  it("numbers may be added after the old words, only where a drawing is marked for it", () => {
    const old = '<svg><text x="1" y="1">y = f(x)</text></svg>';
    const test = (svg: string, newWords?: true): Drawing => ({
      section: "a test", questions: [1], field: "stem_html", what: "", moves: [],
      redrawn: [{ was: fingerprint(old), svg, ...(newWords ? { newWords } : {}) }], approved: [fingerprint(svg)],
    });
    const added = '<svg><text x="2" y="2">y = f(x)</text><text x="5" y="9">2</text></svg>';
    assert.throws(() => corrected(old, test(added)), /the words inside the drawing would change/);
    assert.equal(corrected(old, test(added, true)), added);
    // The old words stay first and as they were.
    for (const moved of ['<svg><text x="5" y="9">2</text><text x="2" y="2">y = f(x)</text></svg>', '<svg><text x="2" y="2">y = g(x)</text><text x="5" y="9">2</text></svg>', "<svg></svg>"]) {
      assert.throws(() => corrected(old, test(moved, true)), /the words inside the drawing would change/, moved);
    }
  });

  it("a question whose drawing brings new words is written only while nobody has a highlight in it", () => {
    const script = readFileSync("scripts/fix-figure-labels.ts", "utf8");
    const write = script.slice(script.indexOf("for (const { drawing, id } of wrong) {"));
    assert.ok(write.indexOf("await highlights(id)") > 0 && write.indexOf("await highlights(id)") < write.indexOf(".update("), "counted right before the write");
    assert.match(write, /if \(found > 0\) \{[\s\S]*?leftAlone\.push\(id\);\s*continue;/);
    assert.match(script, /from\(HIGHLIGHTS\)\.select\("id", \{ count: "exact", head: true \}\)\.eq\("question_id", id\)/);
    assert.match(script, /const HIGHLIGHTS = "past_paper_annotations";/);
  });

  it("an answer only takes the graph with its own letter", () => {
    for (const id of new Set(GRAPHS.filter(({ answer }) => answer).map(({ id }) => id))) {
      assert.equal(GRAPHS.filter((graph) => graph.id === id).map(({ answer }) => answer).join(""), "ABCD", id);
    }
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

  // ---- the thirteen of 23 December 2026 -------------------------------------
  // Read like a student: where the marks of an axis stand gives the scale, and
  // across and up may have scales of their own.
  const pieces = (svg: string) =>
    [...svg.matchAll(/ d="M ([^"A]+)"/g)].flatMap((found) => found[1].split(" L ").map((p) => p.split(" ").map(Number) as Spot));
  const scaled = (svg: string, across: number[], up: number[]) => {
    const [upright, flat] = [lines(svg).find(([x1, , x2]) => x1 === x2)!, lines(svg).find(([, y1, , y2]) => y1 === y2)!];
    const marksAcross = [...svg.matchAll(/M([\d.]+) [\d.]+v6/g)].map(([, x]) => Number(x));
    const marksUp = [...svg.matchAll(/M[\d.]+ ([\d.]+)h6/g)].map(([, y]) => Number(y));
    assert.equal(marksAcross.length, across.length, "a mark for every value across");
    assert.equal(marksUp.length, up.length, "a mark for every value up");
    const unitAcross = across.length ? (marksAcross[marksAcross.length - 1] - marksAcross[0]) / (across[across.length - 1] - across[0]) : 1;
    const unitUp = up.length ? (marksUp[0] - marksUp[marksUp.length - 1]) / (up[up.length - 1] - up[0]) : 1;
    marksAcross.forEach((x, n) => near((x - upright[0]) / unitAcross, across[n], "a mark across", 0.01));
    marksUp.forEach((y, n) => near((flat[1] - y) / unitUp, up[n], "a mark up", 0.01));
    return ([x, y]: Spot): Spot => [(x - upright[0]) / unitAcross, (flat[1] - y) / unitUp];
  };
  const textAt = (svg: string, words: string) => {
    const found = svg.match(new RegExp(`<text x="([\\d.-]+)" y="([\\d.-]+)"[^>]*>${words}</text>`));
    assert.ok(found, `the words ${words}`);
    return [Number(found[1]), Number(found[2])] as Spot;
  };
  const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, w]) => w);
  const direction = ([x, y]: Spot, [x2, y2]: Spot) => (Math.atan2(y - y2, x2 - x) * 180) / Math.PI;

  it("January 2017, question 20: B and C on the circle, 144° apart, and no chord", () => {
    const svg = graph("2017-01-usa-math-020");
    const [cx, cy, r] = values(tags(svg, "circle").find((tag) => tag.includes('fill="none"'))!, "cx", "cy", "r");
    const A = dots(svg)[0];
    assert.deepEqual(A, [cx, cy]);
    const radii = lines(svg);
    assert.equal(radii.length, 2, "only the two radii");
    const ends = radii.map(([x1, y1, x2, y2]): Spot => (x1 === cx && y1 === cy ? [x2, y2] : [x1, y1]));
    for (const end of ends) near(Math.hypot(end[0] - cx, end[1] - cy), r, "a point on the circle");
    near(angle(A, ends[0], ends[1]), 144, "the angle BAC", 0.1);
    const x = direction(A, textAt(svg, "x°"));
    assert.ok(x > 0 && x < 144, "x° stands inside the 144° angle");
    assert.deepEqual(words(svg), ["B", "x°", "A", "C"]);
  });

  it("January 2017, question 39: four graphs that fit their own descriptions", () => {
    const whole = [-4, -3, -2, -1, 1, 2, 3, 4];
    const fits: Record<string, (x: number) => number> = { A: (x) => -(x + 3) * (x - 1), B: (x) => -(x + 1) * (x - 3), C: (x) => (x + 3) * (x - 1), D: (x) => 0.7 * x * (x + 3) * (x - 1) };
    for (const letter of "ABCD") {
      const svg = graph("2017-01-usa-math-039", letter);
      const read = scaled(svg, whole, whole);
      const spots = pieces(svg).map(read);
      for (const [x, y] of spots) near(y, fits[letter](x), `${letter} at ${x}`);
      assert.equal(words(svg)[0], letter, "the letter stays first");
      const crossings = spots.slice(1).filter(([, y], n) => Math.sign(y) !== Math.sign(spots[n][1])).map(([x]) => Math.round(x));
      assert.deepEqual(crossings, { A: [-3, 1], B: [-1, 3], C: [-3, 1], D: [-3, 0, 1] }[letter], `${letter} meets the x-axis there`);
      // It runs off the paper at both ends, so nothing suggests where it stops.
      for (const [, y] of [spots[0], spots[spots.length - 1]]) assert.ok(Math.abs(y) > 4.5, `${letter} ends at the edge`);
    }
    const top = pieces(graph("2017-01-usa-math-039", "A")).map(scaled(graph("2017-01-usa-math-039", "A"), whole, whole)).reduce((a, b) => (b[1] > a[1] ? b : a));
    near(top[0], -1, "A's highest point, across", 0.02);
    near(top[1], 4, "A's highest point, up", 0.01);
    const D = pieces(graph("2017-01-usa-math-039", "D")).map(scaled(graph("2017-01-usa-math-039", "D"), whole, whole));
    assert.ok(D[0][1] < 0 && D[D.length - 1][1] > 0, "D goes on down at the left and up at the right");
  });

  it("January 2017, question 50: the whole graph of f, with its highest and lowest points", () => {
    const svg = graph("2017-01-usa-math-050");
    const read = scaled(svg, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [-4, -3, -2, -1, 1, 2, 3, 4]);
    const spots = pieces(svg).map(read);
    const at = (x: number) => spots.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
    for (const [x, y] of [[2, 2], [4, 3], [8, -3], [10, 0]]) near(at(x), y, `f(${x})`, 0.01);
    near(Math.max(...spots.map(([, y]) => y)), 3, "the highest value");
    near(Math.min(...spots.map(([, y]) => y)), -3, "the lowest value");
    near(spots[0][0], 2, "it starts at 2");
    near(spots[spots.length - 1][0], 10, "it ends at 10");
    assert.deepEqual(dots(svg).map(read), [[2, 2], [10, 0]], "a full dot at both ends");
    assert.doesNotMatch(svg, /<table/);
    assert.equal(words(svg)[0], "y = f(x)");
  });

  it("January 2017, question 55: f(x) = -½(x - 4)² + 10 from where it leaves the x-axis to where it comes back", () => {
    const svg = graph("2017-01-usa-math-055");
    const read = scaled(svg, [1, 2, 3, 4, 5, 6, 7, 8, 9], [2, 4, 6, 8, 10]);
    const spots = pieces(svg).map(read);
    for (const [x, y] of spots) near(y, -0.5 * (x - 4) ** 2 + 10, `the height at ${x}`);
    for (const [, y] of [spots[0], spots[spots.length - 1]]) near(y, 0, "an end on the x-axis");
    assert.ok(spots[0][0] < 0, "it reaches across the y-axis, where it is 2");
    assert.deepEqual(words(svg).slice(0, 3), ["y = f(x)", "y", "x"]);
  });

  it("October 2017, question 6: A, B, C, D on the circle, and the angle AOC is 100° on the side of D", () => {
    const svg = graph("2017-10-usa-math-006");
    const [cx, cy, r] = values(tags(svg, "circle").find((tag) => tag.includes('fill="none"'))!, "cx", "cy", "r");
    const named = Object.fromEntries(["A", "B", "C", "D"].map((name) => [name, dots(svg).reduce((a, b) => (Math.hypot(...([0, 1].map((i) => b[i] - textAt(svg, name)[i]) as [number, number])) < Math.hypot(...([0, 1].map((i) => a[i] - textAt(svg, name)[i]) as [number, number])) ? b : a))]));
    for (const point of Object.values(named)) near(Math.hypot(point[0] - cx, point[1] - cy), r, "a point on the circle");
    const O: Spot = [cx, cy];
    near(angle(O, named.A, named.C), 100, "the angle AOC", 0.1);
    const [a, c, d, b] = ["A", "C", "D", "B"].map((name) => direction(O, named[name]));
    const between = (value: number) => value > Math.min(a, c) && value < Math.max(a, c);
    assert.ok(between(d) && !between(b), "D on the short arc, B on the long one");
    assert.ok(between(direction(O, textAt(svg, "x°"))), "x° inside the angle");
    assert.equal(lines(svg).length, 2, "only the radii OA and OC");
    assert.deepEqual(words(svg), ["C", "B", "A", "D", "x°", "O"]);
  });

  it("October 2018, question 8: the right angle at B cut into 18°, 36° and 36°", () => {
    const svg = graph("2018-10-usa-math-008");
    const B: Spot = [80, 150];
    const rays = lines(svg).filter(([x1, y1]) => x1 === B[0] && y1 === B[1]).map(([, , x2, y2]) => direction(B, [x2, y2])).sort((p, q) => q - p);
    assert.deepEqual(rays.map((d) => Math.round(d * 10) / 10), [90, 72, 36]);
    const labels = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="11" text-anchor="middle">([^<]+)</g)].map(([, x, y, w]) => ({ w, d: direction(B, [Number(x), Number(y) - 4]) }));
    assert.deepEqual(labels.map(({ w }) => w), ["x°", "2x°", "2x°"]);
    for (const [{ d }, [from, to]] of labels.map((l, n) => [l, [[72, 90], [36, 72], [0, 36]][n]] as const)) assert.ok(d > from && d < to, "a label inside its own angle");
    assert.deepEqual(words(svg), ["A", "D", "C", "x°", "2x°", "2x°", "B"]);
  });

  it("October 2018, question 10: opens upward, dips below the x-axis between its zeros, and k is where it meets the y-axis", () => {
    const svg = graph("2018-10-usa-math-010");
    const [upright, flat] = [lines(svg).find(([x1, , x2]) => x1 === x2)!, lines(svg).find(([, y1, , y2]) => y1 === y2)!];
    const spots = pieces(svg);
    // Where a piece of the curve passes the x-axis, worked out along that piece.
    const crossings = spots.slice(1).flatMap(([x, y], n) => {
      const [px, py] = spots[n];
      return (py - flat[1]) * (y - flat[1]) < 0 || y === flat[1] ? [upright[0] - (px + ((x - px) * (flat[1] - py)) / (y - py))] : [];
    });
    assert.equal(crossings.length, 2);
    near(crossings[0] / crossings[1], 3 / 2, "the zeros -3 and -2", 0.02);
    const lowest = spots.reduce((a, b) => (b[1] > a[1] ? b : a));
    near((upright[0] - lowest[0]) / crossings[1], 2.5 / 2, "the lowest point at -2.5", 0.02);
    assert.ok(lowest[1] - flat[1] >= 4, "the dip below the x-axis can be seen");
    const [k] = dots(svg);
    near(k[0], upright[0], "the dot is on the y-axis");
    assert.ok(spots.some(([x, y]) => Math.hypot(x - k[0], y - k[1]) < 1), "and on the curve");
    assert.deepEqual(words(svg), ["y", "x", "k", "O"]);
    assert.doesNotMatch(svg, />12</, "12 is the answer");
  });

  it("October 2018, question 12: two closed right triangles, both 12 to 5, DEF the smaller", () => {
    const svg = graph("2018-10-usa-math-012");
    const [abc, def] = tags(svg, "polygon").map((tag) => tag.match(/[\d.]+,[\d.]+/g)!.map((p) => p.split(",").map(Number) as Spot));
    for (const [[right, top, side], name] of [[abc, "A"], [def, "D"]] as [Spot[], string][]) {
      near(angle(right, top, side), 90, `the right angle at ${name}`);
      near(Math.hypot(top[0] - right[0], top[1] - right[1]) / Math.hypot(side[0] - right[0], side[1] - right[1]), 12 / 5, `12 to 5 at ${name}`, 0.005);
    }
    assert.ok(def[1][1] > abc[1][1], "DEF is the smaller");
    assert.deepEqual(tags(svg, "rect").map((tag) => values(tag, "x", "y")), [[abc[0][0], abc[0][1] - 10], [def[0][0], def[0][1] - 10]], "the right-angle marks at A and D");
    assert.deepEqual(words(svg), ["12", "13", "B", "A", "C", "5", "E", "D", "F"]);
  });

  it("October 2018, question 23: four real graphs of the popcorn, on the same axes", () => {
    const wanted: Record<string, Spot[]> = {
      A: [[0, 1], [20, 0.5], [40, 0.5], [75, 0.1], [75, 0.75]],
      B: [[0, 1], [15, 0.5], [45, 0.5], [90, 0.25], [90, 0]],
      C: [[0, 1], [10, 0.5], [45, 0.5], [90, 0.75], [90, 0]],
      D: [[0, 0.1], [15, 0.5], [40, 0.5], [90, 1], [90, 1 / 3]],
    };
    const others = new Set<string>();
    for (const letter of "ABCD") {
      const svg = graph("2018-10-usa-math-023", letter);
      const read = scaled(svg, [15, 30, 45, 60, 75, 90], [0.5, 1]);
      const points = tags(svg, "polyline")[0].match(/[\d.]+,[\d.]+/g)!.map((p) => read(p.split(",").map(Number) as Spot));
      assert.equal(points.length, 5);
      points.forEach(([m, part], n) => {
        near(m, wanted[letter][n][0], `${letter}: minutes`, 0.01);
        near(part, wanted[letter][n][1], `${letter}: part of the bag`, 0.005);
      });
      others.add(svg.replace(/<polyline[^>]*>/, ""));
      assert.doesNotMatch(svg, /foreignObject|[ABCD]</, "no answer is given away");
    }
    assert.equal(others.size, 1, "the same paper and axes in all four");
    assert.deepEqual(words(graph("2018-10-usa-math-023", "A")).slice(0, 5), ["Amount of popcorn", "Time (minutes)", "Empty", "Half", "Full"]);
  });

  it("October 2018, question 44: numbers on both axes, and the line through (0, 0), (120, 60) and (160, 80)", () => {
    const svg = graph("2018-10-usa-math-044");
    const read = scaled(svg, [40, 80, 120, 160, 200], [20, 40, 60, 80, 100]);
    const [[x1, y1, x2, y2]] = slanted(svg);
    for (const point of [[0, 0], [120, 60], [160, 80]] as Spot[]) near(away(point, [...read([x1, y1]), ...read([x2, y2])]), 0, `how far (${point}) is from the line`, 0.01);
    assert.deepEqual(dots(svg), [[80, 150], [110, 115], [130, 128], [150, 98], [185, 72], [220, 42], [240, 32]], "the same seven dots");
    assert.deepEqual(words(svg).slice(0, 2), ["Number who voted", "Number of registered voters"]);
  });

  it("October 2018, question 48: only D opens upward and meets the x-axis at -3 and a positive whole number", () => {
    const fits: Record<string, (x: number) => number> = { A: (x) => -(x + 3) * (x - 2), B: (x) => -(x + 2) * (x - 3), C: (x) => (x + 2) * (x - 3), D: (x) => (x + 3) * (x - 2) };
    for (const letter of "ABCD") {
      const svg = graph("2018-10-usa-math-048", letter);
      const read = scaled(svg, [-3, -2, -1, 1, 2, 3], []);
      const [upright, flat] = [lines(svg).find(([x1, , x2]) => x1 === x2)!, lines(svg).find(([, y1, , y2]) => y1 === y2)!];
      const unitUp = (flat[1] - pieces(svg).map(([, y]) => y).reduce((a, b) => Math.min(a, b))) / Math.max(...pieces(svg).map((spot) => fits[letter](read(spot)[0])));
      for (const [x, y] of pieces(svg)) near((flat[1] - y) / unitUp, fits[letter](read([x, y])[0]), `${letter} at ${read([x, y])[0]}`, 0.05);
      void upright;
      // Every number stands next to its own mark.
      for (const n of [-3, -2, -1, 1, 2, 3]) assert.ok(Math.abs(read(textAt(svg, String(n).replace("-", "−")))[0] - n) < 0.6, `${letter}: the ${n} beside its mark`);
    }
  });

  it("October 2018, question 50: to scale, with CD half of AB, so the angles are 30° and 150°", () => {
    const svg = graph("2018-10-usa-math-050");
    const [A, B, C, D] = tags(svg, "polygon")[0].match(/[\d.]+,[\d.]+/g)!.map((p) => p.split(",").map(Number) as Spot);
    near(B[1], C[1], "BC is level");
    near(A[1], D[1], "AD is level, so parallel to BC");
    near(angle(C, B, D), 90, "the right angle at C");
    near(angle(D, C, A), 90, "and at D");
    near(Math.hypot(C[0] - D[0], C[1] - D[1]) / Math.hypot(A[0] - B[0], A[1] - B[1]), 0.5, "CD is half of AB", 0.001);
    near(angle(A, B, D), 30, "the angle at A", 0.01);
    near(angle(B, A, C), 150, "the angle at B", 0.01);
    assert.deepEqual(tags(svg, "rect").map((tag) => values(tag, "x", "y", "width")), [[C[0] - 10, C[1], 10]], "the mark touches both sides at C");
    assert.deepEqual(words(svg), ["A", "B", "C", "D"]);
  });

  it("October 2017, question 50 is left alone: where its twelfth dot belongs cannot be known without the printed paper", () => {
    assert.equal(GRAPHS.some(({ id }) => id === "2017-10-usa-math-050"), false);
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

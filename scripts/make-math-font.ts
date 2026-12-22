// Draws the site's own font for maths signs and writes src/app/math-font.css.
//
//   npm run make-math-font
//
// WHY IT EXISTS
// A browser can only stretch a root over a fraction, or a bracket around one,
// with a font that carries a MATH table. Windows and iPhones have one. Most
// Android phones do not, and there the square root of a over b looked like the
// root of a, over b: a different number. This font holds just the signs that
// have to stretch, plus the few the text font lacks. Letters and digits stay
// in Onest, so a formula looks like the sentence around it.
//
// The font sits inside the stylesheet instead of in a file of its own. It is
// 4 KB, and a font that arrives late, or never, would show a root of 2 as 2.
//
// Every shape is drawn below from plain numbers, so there is no licence to
// keep and nothing to download. Change a number, run the script, look at a
// question with a root in it.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const OUT = join(process.cwd(), "src", "app", "math-font.css");

// Measured from Onest at 1000 units: where its minus sign sits, how thick its
// strokes are, and the room it keeps above and below a line.
const AXIS = 352;
const STROKE = 80;
const RULE = 64;
const ASCENT = 970;
const DESCENT = 305;

type Point = [x: number, y: number, on?: boolean];
type Contour = Point[];
type Glyph = { name: string; code?: number; advance: number; contours: Contour[] };

// ---- drawing ----

const round = (v: number) => Math.round(v);

// A shape with straight sides. Listed clockwise.
const shape = (...points: [number, number][]): Contour =>
  points.map(([x, y]) => [round(x), round(y), true]);

const box = (x0: number, y0: number, x1: number, y1: number): Contour =>
  shape([x0, y0], [x0, y1], [x1, y1], [x1, y0]);

// A line drawn with a round pen: the path is a list of points, `width` the
// pen's size at each step. The sides are smooth curves, the ends are cut flat.
function pen(path: [number, number][], width: (t: number) => number): Contour {
  const left: Point[] = [];
  const right: Point[] = [];
  path.forEach(([x, y], n) => {
    const [ax, ay] = path[Math.max(0, n - 1)];
    const [bx, by] = path[Math.min(path.length - 1, n + 1)];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const half = width(n / (path.length - 1)) / 2;
    const dx = (-(by - ay) / length) * half;
    const dy = ((bx - ax) / length) * half;
    const end = n === 0 || n === path.length - 1;
    left.push([round(x + dx), round(y + dy), end]);
    right.push([round(x - dx), round(y - dy), end]);
  });
  return [...left, ...right.reverse()];
}

const steps = (count: number) => Array.from({ length: count + 1 }, (_, n) => n / count);
const mirror = (contour: Contour, width: number): Contour =>
  contour.map(([x, y, on]): Point => [width - x, y, on]).reverse();

// ---- the signs that stretch ----

function paren(height: number) {
  const bow = 128 + (height - 1000) * 0.05;
  const straight = 2.1 + (height - 1000) * 0.0002;
  const weight = STROKE + 2 + (height - 1000) * 0.008;
  const path = steps(16).map((n): [number, number] => {
    const t = 1 - 2 * n;
    return [112 + bow * Math.abs(t) ** straight, AXIS + (height / 2) * t];
  });
  const contour = pen(path, (t) => weight * (1 - 0.14 * (2 * t - 1) ** 2));
  return { advance: round(112 + bow + 84), contours: [contour] };
}

function bracket(height: number) {
  const top = AXIS + height / 2;
  const low = AXIS - height / 2;
  const wide = 268 + (height - 1000) * 0.03;
  return {
    advance: round(wide + 52),
    contours: [
      shape(
        [92, low], [92, top], [wide, top], [wide, top - STROKE + 6],
        [92 + STROKE, top - STROKE + 6], [92 + STROKE, low + STROKE - 6], [wide, low + STROKE - 6], [wide, low],
      ),
    ],
  };
}

function brace(height: number) {
  const top = AXIS + height / 2;
  const turn = 130 + (height - 1000) * 0.03;
  const [tip, spine, end] = [52, 176 + (height - 1000) * 0.012, 316 + (height - 1000) * 0.03];
  const upper: [number, number][] = [
    ...steps(7).map((n): [number, number] => {
      const a = (n * Math.PI) / 2;
      return [end - (end - spine) * Math.sin(a), top - STROKE / 2 - turn + turn * Math.cos(a)];
    }),
    ...steps(7).map((n): [number, number] => {
      const a = (n * Math.PI) / 2;
      return [tip + (spine - tip) * Math.cos(a), AXIS + turn * (1 - Math.sin(a))];
    }),
  ];
  const lower = upper.map(([x, y]): [number, number] => [x, 2 * AXIS - y]).reverse();
  return { advance: round(end + 40), contours: [pen(upper, () => STROKE), pen(lower, () => STROKE)] };
}

const bar = (height: number) => ({
  advance: 256,
  contours: [box(89, AXIS - height / 2, 89 + STROKE - 2, AXIS + height / 2)],
});

// The root. Its top right corner is where the browser carries on with the line
// over the number, so that corner is exactly RULE thick.
function root(height: number) {
  const top = 860;
  const low = top - height;
  const hook = low + Math.min(560, height * 0.47);
  const right = 640 + Math.min(150, (height - 1000) * 0.07);
  const foot = 268;
  const lean = 58;
  // Both sides of the long stroke run parallel, RULE apart.
  const slope = (right - 66 - foot) / height;
  const across = lean * Math.hypot(1, slope);
  return {
    advance: round(right),
    contours: [
      shape(
        [foot - 34, low], [118, hook - 78], [52, hook - 112], [28, hook - 62], [172, hook + 14],
        [foot + 8, low + 176], [right - 66 - across + 8, top], [right, top], [right, top - RULE],
        [right - 66 - RULE * slope + 6, top - RULE], [foot + 38, low],
      ),
    ],
  };
}

// ---- the signs Onest does not have ----

const chevron = (down: number): Contour =>
  shape([84, 372 + down], [84, 424 + down], [462, 640 + down], [462, 548 + down], [186, 398 + down], [462, 248 + down], [462, 156 + down]);

const ring = (cx: number, cy: number, rx: number, ry: number): Contour =>
  steps(16).slice(0, 16).map((n): Point => {
    const a = -n * 2 * Math.PI;
    // Control points of a smooth ring sit a little outside it.
    return [round(cx + rx * 1.02 * Math.cos(a)), round(cy + ry * 1.02 * Math.sin(a)), false];
  });

const wave = (y: number): Contour =>
  pen(
    steps(20).map((n): [number, number] => [54 + 442 * n, y + 54 * Math.sin(n * 2 * Math.PI)]),
    () => STROKE - 8,
  );

const curve = (points: [number, number][], per = 6): [number, number][] => {
  // A smooth line through every point (Catmull-Rom).
  const out: [number, number][] = [];
  for (let n = 0; n < points.length - 1; n++) {
    const p = [points[Math.max(0, n - 1)], points[n], points[n + 1], points[Math.min(points.length - 1, n + 2)]];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      out.push(
        [0, 1].map((axis) => {
          const [a, b, c, d] = p.map((q) => q[axis]);
          return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
        }) as [number, number],
      );
    }
  }
  out.push(points[points.length - 1]);
  return out;
};

const GLYPHS: Glyph[] = [
  { name: ".notdef", advance: 500, contours: [] },
  { name: "space", code: 0x20, advance: 250, contours: [] },
  { name: "nbspace", code: 0xa0, advance: 250, contours: [] },
  // College Board types a minus as a hyphen. In a formula it is always a minus.
  { name: "hyphen", code: 0x2d, advance: 550, contours: [box(94, AXIS - 39, 456, AXIS + 39)] },
  { name: "minus", code: 0x2212, advance: 550, contours: [box(94, AXIS - 39, 456, AXIS + 39)] },
  { name: "lessequal", code: 0x2264, advance: 550, contours: [chevron(20), box(84, 60, 462, 60 + STROKE - 4)] },
  {
    name: "greaterequal",
    code: 0x2265,
    advance: 550,
    contours: [mirror(chevron(20), 550), box(88, 60, 466, 60 + STROKE - 4)],
  },
  {
    name: "notequal",
    code: 0x2260,
    advance: 550,
    contours: [
      box(56, 455, 494, 455 + STROKE - 6),
      box(56, 175, 494, 175 + STROKE - 6),
      shape([104, -8], [372, 712], [446, 712], [178, -8]),
    ],
  },
  { name: "approxequal", code: 0x2248, advance: 550, contours: [wave(470), wave(234)] },
  {
    name: "pi",
    code: 0x3c0,
    advance: 610,
    contours: [
      box(34, 458, 576, 458 + STROKE - 4),
      box(138, 0, 138 + STROKE, 480),
      pen(curve([[430, 480], [430, 300], [432, 130], [462, 52], [530, 34], [566, 40]]), () => STROKE - 2),
    ],
  },
  {
    name: "theta",
    code: 0x3b8,
    advance: 610,
    contours: [
      ring(305, 354, 252, 370),
      ring(305, 354, 252 - STROKE, 370 - STROKE + 4).reverse(),
      box(100, 318, 510, 318 + STROKE - 8),
    ],
  },
  {
    name: "scriptl",
    code: 0x2113,
    advance: 440,
    contours: [
      pen(
        curve([[44, 214], [150, 292], [262, 430], [326, 580], [306, 672], [246, 676], [190, 590], [158, 430], [146, 230], [168, 92], [226, 30], [306, 52], [382, 140]]),
        () => STROKE - 14,
      ),
    ],
  },
  {
    name: "angle",
    code: 0x2220,
    advance: 690,
    contours: [
      shape([56, 0], [56, 40], [470, 640], [560, 640], [180, STROKE - 4], [634, STROKE - 4], [634, 0]),
    ],
  },
  {
    name: "triangle",
    code: 0x25b3,
    advance: 760,
    contours: [
      shape([36, 0], [340, 660], [420, 660], [724, 0]),
      shape([150, STROKE - 6], [610, STROKE - 6], [380, 574]),
    ],
  },
];

// Each stretching sign is drawn at several heights, and the browser takes the
// first one that is tall enough. `short` lets a bracket stop a little before
// the top of what it holds, the way printed maths does it.
const HEIGHTS = [1000, 1240, 1520, 1860, 2280, 2800, 3440];
const ROOTS = [1010, 1220, 1480, 1800, 2200, 2700, 3320];
const STRETCH: { name: string; code: number; make: (height: number) => Omit<Glyph, "name">; heights: number[]; short: number }[] = [
  { name: "parenleft", code: 0x28, make: paren, heights: HEIGHTS, short: 90 },
  { name: "parenright", code: 0x29, make: paren, heights: HEIGHTS, short: 90 },
  { name: "bracketleft", code: 0x5b, make: bracket, heights: HEIGHTS, short: 90 },
  { name: "bracketright", code: 0x5d, make: bracket, heights: HEIGHTS, short: 90 },
  { name: "braceleft", code: 0x7b, make: brace, heights: HEIGHTS, short: 90 },
  { name: "braceright", code: 0x7d, make: brace, heights: HEIGHTS, short: 90 },
  { name: "bar", code: 0x7c, make: bar, heights: HEIGHTS, short: 90 },
  { name: "radical", code: 0x221a, make: root, heights: ROOTS, short: 0 },
];

// The line over the two letters of a segment. It grows sideways, out of as many
// overlapping pieces as the letters need. Browsers draw it at 75% like a power,
// which brings it down to RULE.
const OVERLINE = GLYPHS.length;
GLYPHS.push({ name: "macron", code: 0xaf, advance: 480, contours: [box(40, 0, 440, RULE / 0.75)] });
GLYPHS.push({ name: "macron.piece", advance: 400, contours: [box(0, 0, 400, RULE / 0.75)] });

const variants: { glyph: number; list: { glyph: number; reach: number }[] }[] = [];
for (const sign of STRETCH) {
  const flip = /right$/.test(sign.name);
  const list = sign.heights.map((height, n) => {
    const { advance, contours } = sign.make(height);
    GLYPHS.push({
      name: n === 0 ? sign.name : `${sign.name}.${n}`,
      code: n === 0 ? sign.code : undefined,
      advance,
      contours: flip ? contours.map((c) => mirror(c, advance)) : contours,
    });
    return { glyph: GLYPHS.length - 1, reach: height + sign.short };
  });
  variants.push({ glyph: list[0].glyph, list });
}

// ---- writing the font file ----

class Bytes {
  private data: number[] = [];
  get length() {
    return this.data.length;
  }
  u8(...values: number[]) {
    for (const v of values) this.data.push(v & 255);
    return this;
  }
  u16(...values: number[]) {
    for (const v of values) this.data.push((v >> 8) & 255, v & 255);
    return this;
  }
  u32(...values: number[]) {
    for (const v of values) this.data.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
    return this;
  }
  text(value: string) {
    for (const c of value) this.u8(c.charCodeAt(0));
    return this;
  }
  add(other: Bytes | Uint8Array) {
    for (const v of other instanceof Bytes ? other.data : other) this.data.push(v);
    return this;
  }
  pad(to = 4) {
    while (this.data.length % to) this.data.push(0);
    return this;
  }
  done() {
    return Uint8Array.from(this.data);
  }
}

const boxOf = (contours: Contour[]) => {
  const all = contours.flat();
  if (!all.length) return [0, 0, 0, 0];
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

function outline(contours: Contour[]): Bytes {
  const out = new Bytes();
  if (!contours.length) return out;
  out.u16(contours.length, ...boxOf(contours));
  let last = -1;
  for (const contour of contours) out.u16((last += contour.length));
  out.u16(0);
  const flags = new Bytes();
  const xs = new Bytes();
  const ys = new Bytes();
  let [px, py] = [0, 0];
  const step = (d: number, to: Bytes, short: number, same: number) => {
    if (d === 0) return same;
    if (Math.abs(d) < 256) {
      to.u8(Math.abs(d));
      return short | (d > 0 ? same : 0);
    }
    to.u16(d);
    return 0;
  };
  for (const [x, y, on] of contours.flat()) {
    flags.u8((on ? 1 : 0) | step(x - px, xs, 2, 16) | step(y - py, ys, 4, 32));
    [px, py] = [x, y];
  }
  return out.add(flags).add(xs).add(ys).pad(2);
}

function mathTable(): Bytes {
  const value = (v: number) => [v, 0];
  const constants = new Bytes().u16(
    75, 62, // a power is 75% of the size, a power of a power 62%
    1300, 1300,
    ...[
      0, AXIS, 531, 719, // leading, axis, accent heights
      160, 480, 60, // subscripts
      380, 330, 130, 250, // superscripts
      150, 420, 40, // both together, space after
      110, 0, 110, 0, // limits
      480, 640, 420, 600, 150, 300, // stacks
      110, 600, 110, 110, // stretch stacks
      440, 660, 440, 690, // how far a fraction's parts move
      80, 130, RULE, 80, 130, // the gaps around its line
      350, 90, // bevelled
      90, RULE, 60, 90, RULE, 60, // bars
      72, 96, RULE, 60, 80, -330, // roots
    ].flatMap(value),
    62,
  );

  const coverage = [...variants].sort((a, b) => a.glyph - b.glyph);
  const cover = new Bytes().u16(1, coverage.length, ...coverage.map((v) => v.glyph));
  const head = 10 + (coverage.length + 1) * 2;
  const offsets: number[] = [];
  const made = new Bytes();
  for (const { list } of coverage) {
    offsets.push(head + cover.length + made.length);
    made.u16(0, list.length, ...list.flatMap((v) => [v.glyph, v.reach]));
  }
  const over = head + cover.length + made.length;
  made.u16(1, 1, OVERLINE);
  offsets.push(over + 6);
  // Left end, middle, right end: only the middle one is repeated.
  const piece = (left: number, right: number, repeat: 0 | 1) => [OVERLINE + 1, left, right, 400, repeat];
  made.u16(4, 0, 0, 0, 3, ...piece(0, 300, 0), ...piece(300, 300, 1), ...piece(300, 0, 0));
  const table = new Bytes().u16(20, head, over, coverage.length, 1, ...offsets).add(cover).add(made);

  // An empty MathGlyphInfo: four offsets that point nowhere.
  const info = new Bytes().u16(0, 0, 0, 0);
  return new Bytes()
    .u16(1, 0, 10, 10 + constants.length, 10 + constants.length + info.length)
    .add(constants)
    .add(info)
    .add(table);
}

function tables(): [string, Uint8Array][] {
  const boxes = GLYPHS.map((g) => boxOf(g.contours));
  const drawn = boxes.filter((_, n) => GLYPHS[n].contours.length);
  const [xMin, yMin] = [0, 1].map((n) => Math.min(...drawn.map((b) => b[n])));
  const [xMax, yMax] = [2, 3].map((n) => Math.max(...drawn.map((b) => b[n])));
  const widest = Math.max(...GLYPHS.map((g) => g.advance));

  const glyf = new Bytes();
  const loca = new Bytes().u16(0);
  for (const g of GLYPHS) {
    glyf.add(outline(g.contours));
    loca.u16(glyf.length / 2);
  }

  const mapped = GLYPHS.map((g, n) => [g.code, n]).filter((e): e is [number, number] => e[0] !== undefined);
  mapped.sort((a, b) => a[0] - b[0]);
  const count = mapped.length + 1;
  const search = 2 * 2 ** Math.floor(Math.log2(count));
  const sub = new Bytes()
    .u16(4, 16 + count * 8, 0, count * 2, search, Math.log2(search / 2), count * 2 - search)
    .u16(...mapped.map((e) => e[0]), 0xffff, 0, ...mapped.map((e) => e[0]), 0xffff)
    .u16(...mapped.map((e) => e[1] - e[0]), 1, ...Array(count).fill(0));
  const cmap = new Bytes().u16(0, 1, 3, 1).u32(12).add(sub);

  // 2026-12-22, fixed, so that the same drawing always gives the same file.
  const born = 3880742400;
  const head = new Bytes().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, 1000).u32(0, born, 0, born);
  head.u16(xMin, yMin, xMax, yMax, 0, 8, 2, 0, 0);

  const hhea = new Bytes().u32(0x10000).u16(ASCENT, -DESCENT, 0, widest, xMin, 0, xMax, 1, 0, 0, 0, 0, 0, 0, 0, GLYPHS.length);
  const hmtx = new Bytes();
  GLYPHS.forEach((g, n) => hmtx.u16(g.advance, boxes[n][0]));
  const points = Math.max(...GLYPHS.map((g) => g.contours.flat().length));
  const maxp = new Bytes()
    .u32(0x10000)
    .u16(GLYPHS.length, points, Math.max(...GLYPHS.map((g) => g.contours.length)), 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0);
  const os2 = new Bytes()
    .u16(4, 500, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0)
    .u8(...Array(10).fill(0))
    .u32(0x80000001, 0x02000000, 0, 0)
    .text("SATT")
    .u16(0x40 | 0x80, 0x20, 0x25b3, ASCENT, -DESCENT, 0, ASCENT, DESCENT)
    .u32(1, 0)
    .u16(531, 719, 0, 0x20, 1);
  const post = new Bytes().u32(0x30000, 0).u16(-75, 50).u32(0, 0, 0, 0, 0);

  const names: [number, string][] = [
    [0, "Drawn by SAT TOP"],
    [1, "SAT TOP Math"],
    [2, "Regular"],
    [3, "SAT TOP Math 1.0"],
    [4, "SAT TOP Math"],
    [5, "Version 1.0"],
    [6, "SATTOPMath-Regular"],
  ];
  const words = new Bytes();
  const records = new Bytes();
  for (const [id, value] of names) {
    records.u16(3, 1, 0x409, id, value.length * 2, words.length);
    for (const c of value) words.u16(c.charCodeAt(0));
  }
  const name = new Bytes().u16(0, names.length, 6 + records.length).add(records).add(words);

  return [
    ["MATH", mathTable()], ["OS/2", os2], ["cmap", cmap], ["glyf", glyf], ["loca", loca], ["head", head],
    ["hhea", hhea], ["hmtx", hmtx], ["maxp", maxp], ["name", name], ["post", post],
  ].map(([tag, bytes]) => [tag as string, (bytes as Bytes).done()]);
}

const sumOf = (data: Uint8Array) => {
  let sum = 0;
  for (let n = 0; n < data.length; n += 4) {
    sum = (sum + (((data[n] << 24) | ((data[n + 1] ?? 0) << 16) | ((data[n + 2] ?? 0) << 8) | (data[n + 3] ?? 0)) >>> 0)) >>> 0;
  }
  return sum;
};

// The plain font (sfnt) is only needed for its checksum and its size; what is
// written is WOFF2, the same tables packed with Brotli.
function woff2(list: [string, Uint8Array][]): Uint8Array {
  const sorted = [...list].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const power = 2 ** Math.floor(Math.log2(list.length));
  const directory = new Bytes().u32(0x10000).u16(list.length, power * 16, Math.log2(power), (list.length - power) * 16);
  let at = 12 + list.length * 16;
  const body = new Bytes();
  for (const [tag, data] of sorted) {
    directory.text(tag).u32(sumOf(data), at, data.length);
    body.add(data).pad();
    at = 12 + list.length * 16 + body.length;
  }
  const whole = new Bytes().add(directory).add(body).done();
  const adjust = (0xb1b0afba - sumOf(whole)) >>> 0;
  const head = list.find(([tag]) => tag === "head")![1];
  new DataView(head.buffer).setUint32(8, adjust);

  const base128 = (value: number) => {
    const out = [value & 127];
    for (let v = value >>> 7; v; v >>>= 7) out.unshift((v & 127) | 128);
    return out;
  };
  const entries = new Bytes();
  const raw = new Bytes();
  for (const [tag, data] of list) {
    // 63: the name is spelled out. 3 << 6: glyf and loca are stored as they are.
    entries.u8(63 | (tag === "glyf" || tag === "loca" ? 192 : 0)).text(tag).u8(...base128(data.length));
    raw.add(data);
  }
  const packed = brotliCompressSync(raw.done(), {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_LGWIN]: 22,
    },
  });
  const size = 48 + entries.length + packed.length;
  const padded = size + ((4 - (size % 4)) % 4);
  return new Bytes()
    .text("wOF2")
    .u32(0x10000, padded)
    .u16(list.length, 0)
    .u32(whole.length, packed.length)
    .u16(1, 0)
    .u32(0, 0, 0, 0, 0)
    .add(entries)
    .add(packed)
    .pad()
    .done();
}

const file = woff2(tables());
writeFileSync(
  OUT,
  `/* Written by scripts/make-math-font.ts. Change the drawing there, not here. */
@font-face {
  font-family: "SAT TOP Math";
  src: url(data:font/woff2;base64,${Buffer.from(file).toString("base64")}) format("woff2");
}
`,
);
console.log(`${GLYPHS.length} signs, ${file.length} bytes -> src/app/math-font.css`);

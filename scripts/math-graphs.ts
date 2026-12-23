// NINE MATH GRAPHS, WORKED OUT FROM THE NUMBERS IN THEIR OWN QUESTION.
//
// WHAT A STUDENT SAW. In eight past-paper questions the lines did not go through
// the points they name. A circle missed both points marked on it, a parabola
// ended high above its own vertex, a right angle was marked at the wrong corner,
// and four answers showed two lines that are not in the question. In a ninth
// question the months were not equally wide, and each number stood one bend too
// far left: a student who read the graph correctly was marked wrong.
//
// WHY. These graphs were typed by hand, by eye. Here a point is given in the
// numbers of the question, `official` says where they stand in the official
// text, and `plane` turns them into places on the paper. So a line and the
// points on it cannot come apart.
//
// WHAT STAYS. The size of the paper, the thickness of the lines, the sizes of
// the letters, and every word in the same order. The words matter: a student's
// highlight is stored as a count of characters, and the words inside a drawing
// are counted too. scripts/fix-figure-labels.ts checks that, and puts these
// graphs into the questions.

export type Point = [x: number, y: number];
// The words, the size of the letters, and where they stand: from there on, or centred there, or ending there.
type Label = [words: string, size: number, x: number, y: number, side?: "middle" | "end"];
// The four answers of one question stand in the order A to D. `inStem` says the four
// stand one after another in the question text itself, not in its answers.
// `was` and `approved` are the fingerprints of the wrong drawing, and of the new one the owner saw in a picture.
// `newWords` lets numbers be added after the old words, where a student has to
// read them off; fix-figure-labels.ts allows that only while no student has a
// highlight in the question.
export type Graph = { id: string; answer?: string; inStem?: true; newWords?: true; official: string; was: string; approved: string; svg: string };

const places = (value: number) => String(Math.round(value * 100) / 100);
// `up` is the size of 1 upwards, where it has to differ from the size across.
const plane = (originX: number, originY: number, unit: number, up = unit) => (x: number, y: number): Point => [originX + x * unit, originY - y * up];
// From a point, a length in a direction, in degrees counted up from the right.
const toward = ([x, y]: Point, length: number, degrees: number): Point => [x + length * Math.cos((degrees * Math.PI) / 180), y - length * Math.sin((degrees * Math.PI) / 180)];

const line = ([x1, y1]: Point, [x2, y2]: Point, width = "") =>
  `<line x1="${places(x1)}" y1="${places(y1)}" x2="${places(x2)}" y2="${places(y2)}" stroke="black"${width && ` stroke-width="${width}"`}/>`;
const dot = ([x, y]: Point, r = 3) => `<circle cx="${places(x)}" cy="${places(y)}" r="${r}"/>`;
// Short marks across an axis, where its numbers stand.
const marks = (across: Point[], up: Point[]) =>
  `<path d="${across.map(([x, y]) => `M${places(x)} ${places(y - 3)}v6`).join("")}${up.map(([x, y]) => `M${places(x - 3)} ${places(y)}h6`).join("")}" stroke="black" fill="none"/>`;
// A parabola from one point to another at the same height, with its turning point in the middle.
const parabola = ([x1, y1]: Point, [x2]: Point, [, turn]: Point) =>
  `<path d="M ${places(x1)} ${places(y1)} Q ${places((x1 + x2) / 2)} ${places(2 * turn - y1)} ${places(x2)} ${places(y1)}" stroke="black" stroke-width="1.5" fill="none"/>`;
// Any curve y = f(x), as many short straight pieces that each start and end on it.
const curve = (f: (x: number) => number, from: number, to: number, at: (x: number, y: number) => Point, width = "1.5", pieces = 60) =>
  `<path d="M ${Array.from({ length: pieces + 1 }, (_, n) => at(from + ((to - from) * n) / pieces, f(from + ((to - from) * n) / pieces)).map(places).join(" ")).join(" L ")}" stroke="black" stroke-width="${width}" fill="none"/>`;
// The small arc that shows which angle is meant, from one direction to another (counted up from the right).
const angleArc = (centre: Point, r: number, from: number, to: number) => {
  const [[x1, y1], [x2, y2]] = [toward(centre, r, from), toward(centre, r, to)];
  return `<path d="M ${places(x1)} ${places(y1)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${places(x2)} ${places(y2)}" stroke="black" fill="none"/>`;
};
const label = ([words, size, x, y, side]: Label) =>
  `<text x="${places(x)}" y="${places(y)}" font-size="${size}"${side ? ` text-anchor="${side}"` : ""}>${words}</text>`;
const paper = (width: number, height: number, widest: number, shapes: string[], labels: Label[]) =>
  `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="max-width:${widest}px">${shapes.join("")}${labels.map(label).join("")}</svg>`;

// January 2017, question 22. The official text says between which months the line
// falls, and where it falls faster. The heights of the bends are as they were typed.
function figurines() {
  const at = plane(50, 170, 30);
  const bends = [60, 75, 65, 110, 90, 150].map((height, month): Point => at(month, height / 30));
  const months = [1, 2, 3, 4, 5];
  return paper(260, 200, 260, [
    line([50, 170], [50, 20]), line([50, 170], [240, 170]),
    marks(months.map((month) => at(month, 0)), []),
    `<polyline points="${bends.map((p) => p.map(places).join(",")).join(" ")}" fill="none" stroke="black" stroke-width="2"/>`,
  ], [["Number of figurines", 10, 46, 14], ["Time (months)", 10, 120, 195], ...months.map((month): Label => [String(month), 9, at(month, 0)[0], 182, "middle"])]);
}

// January 2017, question 56. RT is the longest side, 13, and lies flat. The foot
// of the height from S divides it into 144/13 and 25/13; the height is 60/13.
function rightTriangle() {
  const [R, T]: Point[] = [[30, 110], [230, 110]];
  const unit = (T[0] - R[0]) / 13;
  const S: Point = [R[0] + (144 / 13) * unit, R[1] - (60 / 13) * unit];
  // From S, 10 along each of its two sides: SR points to (-12, 5) and ST to (5, 12), in thirteenths.
  const corner: Point[] = [[-120 / 13, 50 / 13], [-70 / 13, 170 / 13], [50 / 13, 120 / 13]].map(([x, y]) => [S[0] + x, S[1] + y]);
  return paper(260, 160, 260, [
    `<polygon points="${[R, S, T].map((p) => p.map(places).join(",")).join(" ")}" fill="none" stroke="black"/>`,
    `<polyline points="${corner.map((p) => p.map(places).join(",")).join(" ")}" fill="none" stroke="black"/>`,
  ], [["R", 12, 14, 120], ["S", 12, S[0], 32, "middle"], ["T", 12, 236, 120], ["12", 11, 110, 67, "middle"], ["5", 11, 226, 74, "middle"]]);
}

// October 2017, question 13. f(x) = 4(x - 3)² + 1, drawn as far as 9/8 to each side of its vertex.
function parabolaThroughThreePoints() {
  const at = plane(60, 170, 24);
  const f = (x: number) => 4 * (x - 3) ** 2 + 1;
  const [left, right] = [3 - 9 / 8, 3 + 9 / 8];
  return paper(260, 210, 260, [
    line([60, 190], [60, 10]), line([10, 170], [250, 170]),
    parabola(at(left, f(left)), at(right, f(right)), at(3, 1)),
    dot(at(2, 5)), dot(at(4, 5)), dot(at(3, 1)),
  ], [["y", 12, 48, 16], ["x", 12, 247, 185], ["(2, 5)", 12, 100, 54, "end"], ["(4, 5)", 12, 164, 54], ["(3, 1)", 12, 143, 152], ["y = f(x)", 12, 166, 31], ["O", 12, 55, 184, "end"]]);
}

// October 2017, question 14. The lines y = x + 2 and 2x + 3y = 6 cross at (0, 2)
// and cut the paper into four parts. Each answer shades one of them: A below both
// lines, B above the first and below the second, C above both, D the rest.
function inequalities(shaded: Point[]) {
  const at = plane(80, 75, 12);
  return paper(160, 150, 160, [
    `<path d="M ${shaded.map(([x, y]) => at(x, y).map(places).join(" ")).join(" L ")} Z" fill="#ccc"/>`,
    line([80, 10], [80, 140]), line([10, 75], [150, 75]),
    marks([at(-4, 0), at(4, 0)], [at(0, 4), at(0, -4)]),
    line(at(-5, -3), at(2.5, 4.5), "1.5"), line(at(-3.75, 4.5), at(5, -4 / 3), "1.5"),
  ], [["y", 10, 84, 15], ["x", 10, 146, 87], ["4", 9, 74, 30, "end"], ["−4", 9, 74, 126, "end"], ["−4", 9, 31, 69, "middle"], ["4", 9, 128, 69, "middle"]]);
}

// October 2017, question 18. The official text gives one number: the highest value
// of f is 2. The shape is taken over from the typed graph: two arcs, three points
// at the top and two on the x-axis. Where those stand from left to right is chosen.
function twoArcs() {
  const at = plane(120, 120, 25);
  return paper(240, 170, 240, [
    line([120, 10], [120, 150]), line([10, 120], [230, 120]),
    marks([at(1, 0)], [at(0, 1)]),
    parabola(at(-4, 2), at(0, 2), at(-2, 0)), parabola(at(0, 2), at(4, 2), at(2, 0)),
    ...[-4, -2, 0, 2, 4].map((x) => dot(at(x, x % 4 ? 0 : 2))),
  ], [["y", 10, 124, 18], ["x", 10, 226, 132], ["1", 9, 114.5, 98.2, "end"], ["1", 9, 145, 133, "middle"], ["O", 9, 115, 132, "end"], ["y = f(x)", 10, 150, 70]]);
}

// October 2017, question 20. The line through (0, 3) and (1, 1).
function fallingLine() {
  const at = plane(110, 180, 40);
  const f = (x: number) => 3 - 2 * x;
  return paper(260, 220, 260, [
    line([110, 10], [110, 200]), line([10, 180], [250, 180]),
    marks([-2, -1, 1, 2, 3].map((x) => at(x, 0)), [1, 2, 3].map((y) => at(0, y))),
    line(at(-0.5, f(-0.5)), at(1.75, f(1.75)), "1.5"),
    dot(at(0, 3)), dot(at(1, 1)),
  ], [["y", 11, 115, 18], ["x", 11, 246, 195], ["−2", 10, 28, 195, "middle"], ["−1", 10, 68, 195, "middle"], ["O", 10, 105, 195, "end"], ...["1", "2", "3"].map((n, i): Label => [n, 10, 150 + 40 * i, 195, "middle"]),
    ...["3", "2", "1"].map((n, i): Label => [n, 10, 102, 63.5 + 40 * i, "end"]), ["y = f(x)", 11, 146, 104]]);
}

// October 2017, question 27. Angle A is 20°, B is 100°, so the angles at C are
// 60°; E is 40° and D is 80°. AD rises by 10°, which makes DE upright.
function crossingSegments() {
  const [AC, CE] = [145, 100];
  const sine = (degrees: number) => Math.sin((degrees * Math.PI) / 180);
  const from = ([x, y]: Point, length: number, degrees: number): Point => [x + length * sine(90 - degrees), y - length * sine(degrees)];
  const A: Point = [26, 104];
  const C = from(A, AC, 10);
  const B = from(C, (AC * sine(20)) / sine(100), 130);
  const D = from(C, (CE * sine(40)) / sine(80), 10);
  const E = from(C, CE, -50);
  return paper(260, 190, 260, [line(A, B), line(A, D), line(B, E), line(D, E), ...[A, B, C, D, E].map((p) => dot(p, 2.5))], [
    ["A", 12, A[0] - 7, A[1] + 9, "end"], ["B", 12, B[0], B[1] - 8, "middle"], ["C", 12, C[0] + 4, C[1] - 8, "middle"], ["D", 12, D[0] + 6, D[1] - 2], ["E", 12, E[0] + 6, E[1] + 8],
    ["20°", 11, A[0] + 52, A[1] - 13.8, "middle"], ["x°", 11, B[0] - 2, B[1] + 21, "middle"], ["y°", 11, D[0] - 12, D[1] + 18, "middle"], ["40°", 11, E[0] - 13, E[1] - 31, "middle"],
  ]);
}

// October 2017, question 51. The circle with radius 10 through (4, 0) and
// (20, 0): its centre is (12, 6).
function circleOnTheAxis() {
  const at = plane(40, 150, 7.5);
  const [x, y] = at(12, 6);
  return paper(260, 200, 260, [
    line([40, 180], [40, 10]), line([10, 150], [250, 150]),
    `<circle cx="${places(x)}" cy="${places(y)}" r="${places(10 * 7.5)}" fill="none" stroke="black"/>`,
    dot([x, y], 2.5), dot(at(4, 0), 2.5), dot(at(20, 0), 2.5),
  ], [["y", 11, 29, 18], ["x", 11, 246, 165], ["(h, k)", 11, x, y - 9, "middle"], ["(4, 0)", 11, 74, 169, "end"], ["(20, 0)", 11, 186, 169], ["O", 11, 35, 164, "end"]]);
}

// October 2018, question 9. The line through (-4, 0) and (0, -4).
function lineL() {
  const at = plane(130, 100, 16);
  return paper(260, 220, 280, [
    line([130, 10], [130, 190]), line([20, 100], [250, 100]),
    marks([-4, -2, 2, 4].map((x) => at(x, 0)), [-4, -2, 2, 4].map((y) => at(0, y))),
    line(at(-6.5, 2.5), at(1.5, -5.5), "1.5"),
  ], [["y", 11, 135, 18], ["x", 11, 246, 114], ["ℓ", 12, 40, 62],
    ["4", 10, 122, 39.5, "end"], ["2", 10, 122, 71.5, "end"], ["−2", 10, 122, 135.5, "end"], ["−4", 10, 120, 168.5, "end"],
    ["−4", 10, 67, 115, "end"], ["−2", 10, 96, 115, "middle"], ["2", 10, 162, 115, "middle"], ["4", 10, 194, 115, "middle"], ["O", 11, 125, 115, "end"]]);
}

// A word centred on a point: across by its middle, up and down by the middle of its letters.
const centred = (words: string, size: number, [x, y]: Point): Label => [words, size, x, y + 0.36 * size, "middle"];

// Where a curve runs, close enough together to tell whether a number would sit on it.
const along = (f: (x: number) => number, from: number, to: number, at: (x: number, y: number) => Point) =>
  Array.from({ length: 801 }, (_, n) => at(from + ((to - from) * n) / 800, f(from + ((to - from) * n) / 800)));
// The first of these places where a number keeps clear of the curve: a number
// that a line runs through cannot be read.
const clear = (curvePoints: Point[], ...choices: Label[]): Label =>
  choices.find(([words, size, x, y, side]) => {
    const wide = 0.6 * size * words.length;
    const left = side === "middle" ? x - wide / 2 : side === "end" ? x - wide : x;
    return !curvePoints.some(([px, py]) => px > left - 2.5 && px < left + wide + 2.5 && py > y - 0.75 * size - 2 && py < y + 2);
  }) ??
  (() => {
    throw new Error(`no room for the number ${choices[0][0]} beside its curve`);
  })();
const minus = (n: number) => String(n).replace("-", "−");
// A number under its mark on the x-axis, or above it, or beside it, wherever the curve leaves room.
const numberAcross = (n: number, size: number, at: (x: number, y: number) => Point, curvePoints: Point[]) => {
  const [x, y] = at(n, 0);
  const words = minus(n);
  // Beside the mark, the side away from 0 comes first: there are no other numbers there.
  const outer: Label[] = [[words, size, x - 4, y + size + 3, "end"], [words, size, x - 4, y - 4, "end"]];
  const inner: Label[] = [[words, size, x + 4, y + size + 3], [words, size, x + 4, y - 4]];
  return clear(curvePoints, [words, size, x, y + size + 3, "middle"], [words, size, x, y - 4, "middle"], ...(n < 0 ? [...outer, ...inner] : [...inner, ...outer]));
};
// A number beside its mark on the y-axis, left of it or else right of it.
const numberUp = (n: number, size: number, at: (x: number, y: number) => Point, curvePoints: Point[]) => {
  const [x, y] = at(0, n);
  const words = minus(n);
  return clear(curvePoints, [words, size, x - 5, y + 0.36 * size, "end"], [words, size, x + 5, y + 0.36 * size]);
};

// January 2017, question 20. B and C on the circle around A; the arc BC is 2/5 of
// it, so the angle BAC is 144°. Only the two radii, no chord.
function arcOfTwoFifths() {
  const A: Point = [120, 110];
  const [C, B] = [toward(A, 90, 0), toward(A, 90, 144)];
  return paper(240, 220, 240, [
    `<circle cx="120" cy="110" r="90" fill="none" stroke="black"/>`, dot(A), line(A, B), line(A, C), angleArc(A, 16, 0, 144),
  ], [centred("B", 12, toward(A, 102, 144)), centred("x°", 10, toward(A, 30, 72)), ["A", 12, 116, 128, "end"], centred("C", 12, toward(A, 100, 0))]);
}

// January 2017, question 39. Four small graphs in the question itself. A is the
// right one: y = -(x + 3)(x - 1), highest point (-1, 4). B is the same turned
// around x = 0, C the same opened upward, D has three zeros, -3, 0 and 1.
const CURVES_39: [string, (x: number) => number][] = [
  ["A", (x) => -(x + 3) * (x - 1)],
  ["B", (x) => -(x + 1) * (x - 3)],
  ["C", (x) => (x + 3) * (x - 1)],
  ["D", (x) => 0.7 * x * (x + 3) * (x - 1)],
];
function smallGraph(letter: string, f: (x: number) => number) {
  const at = plane(65, 65, 11);
  // The curve stops where it leaves the paper: 4.8 up or down.
  const inside = (x: number) => Math.abs(f(x)) <= 4.8;
  const xs = Array.from({ length: 1001 }, (_, n) => -5 + n / 100).filter(inside);
  const whole = [-4, -3, -2, -1, 1, 2, 3, 4];
  const runs = along(f, xs[0], xs[xs.length - 1], at);
  return paper(130, 130, 130, [
    line([10, 65], [120, 65]), line([65, 10], [65, 120]),
    marks(whole.map((x) => at(x, 0)), whole.map((y) => at(0, y))),
    curve(f, xs[0], xs[xs.length - 1], at),
  ], [[letter, 10, 2, 10], ...[-3, 1].map((n) => numberAcross(n, 8, at, runs)), ...[4, -4].map((n) => numberUp(n, 8, at, runs))]);
}

// January 2017, question 50. The whole graph of f: from (2, 2) up to its highest
// point (4, 3), down to its lowest (8, -3), and up to (10, 0). Level at the top
// and at the bottom; each piece is a quarter or a half of a wave between its two points.
const f50 = (x: number) =>
  x <= 4 ? 2 + Math.sin((Math.PI * (x - 2)) / 4) : x <= 8 ? 3 * Math.cos((Math.PI * (x - 4)) / 4) : -3 + 3 * (1 - Math.cos((Math.PI * (x - 8)) / 4));
function waveOfF() {
  const at = plane(40, 100, 20);
  const across = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const up = [-4, -3, -2, -1, 1, 2, 3, 4];
  return paper(300, 200, 300, [
    line([40, 100], [280, 100]), line([40, 180], [40, 20]),
    marks(across.map((x) => at(x, 0)), up.map((y) => at(0, y))),
    curve(f50, 2, 10, at, "2", 80), dot(at(2, 2)), dot(at(10, 0)),
  ], [["y = f(x)", 10, 60, 14], ["y", 10, 46, 26], ["x", 10, 284, 104],
    ...[2, 4, 6, 8, 10].map((x) => numberAcross(x, 9, at, [...along(f50, 2, 10, at), ...[-3, 0, 3].map((d): Point => [at(10, 0)[0] + d, at(10, 0)[1] + 3])])),
    ...[3, 2, 1, -1, -2, -3].map((y) => numberUp(y, 9, at, []))]);
}

// January 2017, question 55. f(x) = -½(x - 4)² + 10, between the two places where
// it meets the x-axis, 4 ± √20. So it crosses the y-axis at 2.
function parabolaOf55() {
  const at = plane(40, 175, 22, 15);
  const f = (x: number) => -0.5 * (x - 4) ** 2 + 10;
  const across = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const up = [2, 4, 6, 8, 10];
  return paper(260, 200, 260, [
    line([40, 190], [40, 12]), line([20, 175], [250, 175]),
    marks(across.map((x) => at(x, 0)), up.map((y) => at(0, y))),
    curve(f, 4 - Math.sqrt(20), 4 + Math.sqrt(20), at, "2"),
  ], [["y = f(x)", 10, 186, 62], ["y", 10, 46, 18], ["x", 10, 252, 179],
    ...[2, 4, 6, 8].map((x): Label => [String(x), 9, at(x, 0)[0], 187, "middle"]),
    ...up.map((y): Label => [String(y), 9, 35, at(0, y)[1] + 3, "end"])]);
}

// October 2017, question 6. A, B, C and D on the circle around O. The angle AOC
// is x = 100, on the side of D; B is on the other arc. Only the radii OA and OC.
function circleOf100() {
  const O: Point = [110, 105];
  const [C, D, A, B] = [80, 30, -20, 200].map((degrees) => toward(O, 80, degrees));
  return paper(220, 200, 220, [
    `<circle cx="110" cy="105" r="80" fill="none" stroke="black"/>`, line(O, A), line(O, C), angleArc(O, 16, -20, 80),
    ...[A, B, C, D].map((p) => dot(p, 2.5)), dot(O, 2.5),
  ], [centred("C", 12, toward(O, 92, 80)), centred("B", 12, toward(O, 92, 200)), centred("A", 12, toward(O, 92, -20)), centred("D", 12, toward(O, 92, 30)),
    centred("x°", 11, toward(O, 30, 30)), ["O", 12, 104, 120, "end"]]);
}

// October 2018, question 8. B on the line AD, BC at a right angle to it. Two rays
// cut the right angle CBD into x°, 2x° and 2x° from BC, so x = 18: 18°, 36°, 36°.
function rightAngleInFive() {
  const B: Point = [80, 150];
  const [first, second] = [72, 36].map((degrees) => toward(B, 125, degrees));
  return paper(260, 200, 260, [
    line([40, 150], [220, 150]), line(B, [80, 30]), line(B, first), line(B, second),
    `<rect x="72" y="142" width="8" height="8" fill="none" stroke="black"/>`,
  ], [["A", 12, 16, 154], ["D", 12, 228, 154], ["C", 12, 76, 20],
    centred("x°", 11, toward(B, 80, 81)), centred("2x°", 11, toward(B, 72, 54)), centred("2x°", 11, toward(B, 80, 18)), ["B", 12, 72, 168]]);
}

// October 2018, question 10. y = 2x² + 10x + 12 = 2(x + 2)(x + 3): lowest point
// (-2.5, -0.5), zeros -3 and -2, and it meets the y-axis at 12, which is k. Up is
// drawn smaller than across, so that the dip below the x-axis can be seen. No
// number is written: 12 is the answer.
function parabolaWithK() {
  const at = plane(170, 160, 32, 11);
  const f = (x: number) => 2 * x * x + 10 * x + 12;
  return paper(220, 200, 220, [
    line([170, 10], [170, 190]), line([10, 160], [210, 160]),
    curve(f, -4.6, 0.05, at, "1.5", 93), dot(at(0, 12), 2.5),
  ], [["y", 11, 175, 13], ["x", 11, 206, 174], ["k", 11, 163, at(0, 12)[1] + 4, "end"], ["O", 11, 166, 174, "end"]]);
}

// October 2018, question 12. ABC with the right angle at A, AB = 12, AC = 5,
// BC = 13, and DEF of the same shape, smaller, with E where B is.
function twoRightTriangles() {
  const big = 100 / 12;
  const small = 70 / 12;
  const [A, B, C]: Point[] = [[60, 150], [60, 50], [60 + 5 * big, 150]];
  const [D, E, F]: Point[] = [[200, 150], [200, 80], [200 + 5 * small, 150]];
  const triangle = (points: Point[]) => `<polygon points="${points.map((p) => p.map(places).join(",")).join(" ")}" fill="none" stroke="black"/>`;
  return paper(300, 180, 300, [
    triangle([A, B, C]), `<rect x="60" y="140" width="10" height="10" fill="none" stroke="black"/>`,
    triangle([D, E, F]), `<rect x="200" y="140" width="10" height="10" fill="none" stroke="black"/>`,
  ], [["12", 12, 54, 104, "end"], ["13", 12, (B[0] + C[0]) / 2 + 6, (B[1] + C[1]) / 2 - 4], ["B", 12, 60, 42, "middle"], ["A", 12, 54, 164, "end"], ["C", 12, C[0] + 6, 164],
    ["5", 12, (A[0] + C[0]) / 2, 166, "middle"], ["E", 12, 200, 72, "middle"], ["D", 12, 194, 164, "end"], ["F", 12, F[0] + 6, 164]]);
}

// October 2018, question 23. Four graphs of the popcorn left over time, one per
// answer, on the same paper and axes. Each is a list of (minutes, part of the bag).
const POPCORN: [string, Point[]][] = [
  ["A", [[0, 1], [20, 0.5], [40, 0.5], [75, 0.1], [75, 0.75]]],
  ["B", [[0, 1], [15, 0.5], [45, 0.5], [90, 0.25], [90, 0]]],
  ["C", [[0, 1], [10, 0.5], [45, 0.5], [90, 0.75], [90, 0]]],
  ["D", [[0, 0.1], [15, 0.5], [40, 0.5], [90, 1], [90, 1 / 3]]],
];
function popcorn(points: Point[]) {
  const at = plane(60, 110, 2, 80);
  const minutes = [0, 15, 30, 45, 60, 75, 90];
  return paper(260, 140, 260, [
    line([60, 110], [60, 24]), line([60, 110], [246, 110]),
    marks(minutes.slice(1).map((m) => at(m, 0)), [0.5, 1].map((part) => at(0, part))),
    `<polyline points="${points.map(([m, part]) => at(m, part).map(places).join(",")).join(" ")}" fill="none" stroke="black" stroke-width="2"/>`,
  ], [["Amount of popcorn", 9, 12, 70, "middle"], ["Time (minutes)", 9, 153, 136, "middle"],
    ...[["Empty", 0], ["Half", 0.5], ["Full", 1]].map(([words, part]): Label => [String(words), 8, 55, at(0, Number(part))[1] + (part ? 3 : 0), "end"]),
    ...minutes.map((m): Label => [String(m), 8, at(m, 0)[0], 122, "middle"])]).replace(
    '<text x="12" y="70" font-size="9" text-anchor="middle">',
    '<text x="12" y="70" font-size="9" text-anchor="middle" transform="rotate(-90 12 70)">',
  );
}

// October 2018, question 44. The same seven dots, now with numbers. Across 1 to
// a voter with 0 at 60; up 1.6 to a voter with 0 at 170. The line of best fit
// goes through (0, 0), (120, 60) and (160, 80).
function votersWithNumbers() {
  const at = plane(60, 170, 1, 1.6);
  const across = [40, 80, 120, 160, 200];
  const up = [20, 40, 60, 80, 100];
  return paper(280, 200, 300, [
    line([60, 10], [60, 170]), line([60, 170], [260, 170]),
    marks(across.map((x) => at(x, 0)), up.map((y) => at(0, y))),
    line(at(0, 0), at(185, 92.5), "1.5"),
    ...[[80, 150], [110, 115], [130, 128], [150, 98], [185, 72], [220, 42], [240, 32]].map((p) => dot(p as Point)),
  ], [["Number who voted", 9, 14, 90, "middle"], ["Number of registered voters", 9, 160, 196, "middle"],
    ...across.map((x): Label => [String(x), 9, at(x, 0)[0], 182, "middle"]),
    ...up.map((y): Label => [String(y), 9, 55, at(0, y)[1] + 3, "end"])]).replace(
    '<text x="14" y="90" font-size="9" text-anchor="middle">',
    '<text x="14" y="90" font-size="9" text-anchor="middle" transform="rotate(-90 14 90)">',
  );
}

// October 2018, question 48. f(x) = (x + 3)(x - k), k a positive whole number:
// it opens upward and meets the x-axis at -3 and at k. Only D does: (x + 3)(x - 2).
// C opens upward too but meets it at -2 and 3; A and B open downward.
const PARABOLAS_48: [string, (x: number) => number][] = [
  ["A", (x) => -(x + 3) * (x - 2)],
  ["B", (x) => -(x + 2) * (x - 3)],
  ["C", (x) => (x + 2) * (x - 3)],
  ["D", (x) => (x + 3) * (x - 2)],
];
function answerParabola(f: (x: number) => number) {
  const at = plane(90, 90, 22, 8);
  // As far as the paper goes, across and up.
  const inside = (x: number) => Math.abs(f(x)) <= 8.5;
  const xs = Array.from({ length: 781 }, (_, n) => -3.9 + n / 100).filter(inside);
  const whole = [-3, -2, -1, 1, 2, 3];
  const runs = along(f, xs[0], xs[xs.length - 1], at);
  return paper(180, 170, 180, [
    line([90, 10], [90, 150]), line([4, 90], [176, 90]),
    marks(whole.map((x) => at(x, 0)), []),
    curve(f, xs[0], xs[xs.length - 1], at),
  ], [...whole.map((x) => numberAcross(x, 8, at, runs)), ["O", 8, 87, 101, "end"]]);
}

// October 2018, question 50. AD parallel to BC, right angles at C and D, and CD
// half of AB: so the angle at A is 30° and at B 150°. Drawn to scale.
function trapezoid() {
  const [A, B, C, D]: Point[] = [[30, 120], [30 + 60 * Math.sqrt(3), 60], [200, 60], [200, 120]];
  return paper(240, 160, 260, [
    `<polygon points="${[A, B, C, D].map((p) => p.map(places).join(",")).join(" ")}" fill="none" stroke="black"/>`,
    `<rect x="190" y="60" width="10" height="10" fill="none" stroke="black"/>`,
  ], [["A", 12, 22, 130, "end"], ["B", 12, B[0], 50, "middle"], ["C", 12, 204, 52], ["D", 12, 204, 132]]);
}

const LINES = "y ≥ x + 2 is on and above the line through (−2, 0) and (0, 2); 2x + 3y ≤ 6 is on and below the line through (0, 2) and (3, 0)";
export const GRAPHS: Graph[] = [
  { id: "2017-01-usa-math-022", official: "the number falls between 1 and 2 months and, more steeply, between 3 and 4 months", was: "99fce568c428", approved: "ffa06ac1a526", svg: figurines() },
  { id: "2017-01-usa-math-056", official: "the angle RST is 90°; RS = 12 and ST = 5", was: "2d7e783a07b3", approved: "4bd0d64574f4", svg: rightTriangle() },
  { id: "2017-10-usa-math-013", official: "f(x) = 4(x − 3)² + 1, through (2, 5), (3, 1) and (4, 5)", was: "452a46c95adc", approved: "176658a46ca5", svg: parabolaThroughThreePoints() },
  { id: "2017-10-usa-math-014", answer: "A", official: LINES, was: "ab9196ce65ff", approved: "07e0e0bc4948", svg: inequalities([[0, 2], [5, -4 / 3], [5, -4.5], [-5, -4.5], [-5, -3]]) },
  { id: "2017-10-usa-math-014", answer: "B", official: LINES, was: "81a86f4c67ad", approved: "84fdab36bc65", svg: inequalities([[0, 2], [-5, -3], [-5, 4.5], [-3.75, 4.5]]) },
  { id: "2017-10-usa-math-014", answer: "C", official: LINES, was: "f97808a1e81b", approved: "09f2610486cd", svg: inequalities([[0, 2], [-3.75, 4.5], [2.5, 4.5]]) },
  { id: "2017-10-usa-math-014", answer: "D", official: LINES, was: "bd8f7a4e6062", approved: "e63f80d58af5", svg: inequalities([[0, 2], [2.5, 4.5], [5, 4.5], [5, -4 / 3]]) },
  { id: "2017-10-usa-math-018", official: "the highest value of f is 2", was: "262a8b2530c5", approved: "550cbc6a8a30", svg: twoArcs() },
  { id: "2017-10-usa-math-020", official: "the line through (0, 3) and (1, 1)", was: "ba1f23ae3654", approved: "91870b3e90d9", svg: fallingLine() },
  { id: "2017-10-usa-math-027", official: "AD and BE cross at C; the angles are A 20°, B 100°, D 80° and E 40°", was: "383baa581b5d", approved: "68e70c26df9f", svg: crossingSegments() },
  { id: "2017-10-usa-math-051", official: "radius 10, through (4, 0) and (20, 0), so the centre is (12, 6)", was: "5f4224a0eeba", approved: "507ea6bfd965", svg: circleOnTheAxis() },
  { id: "2018-10-usa-math-009", official: "the line through (−4, 0) and (0, −4)", was: "0cefde7766f2", approved: "9454599940ae", svg: lineL() },
  { id: "2017-01-usa-math-020", official: "B and C on the circle around A, the arc BC is 2/5 of it, so the angle BAC is 144°", was: "cda830788fff", approved: "1ab36ebf80c2", svg: arcOfTwoFifths() },
  ...CURVES_39.map(([answer, f], n): Graph => ({
    id: "2017-01-usa-math-039", answer, inStem: true, newWords: true,
    official: "A opens downward, meets the x-axis at −3 and 1, highest point (−1, 4); B the same around x = 0; C opens upward; D has the zeros −3, 0 and 1",
    was: ["6e3312b1d953", "034729b78486", "133836db1deb", "0d767f11705b"][n], approved: ["6b88cc90f80b", "c2b266d440b6", "f9b321418819", "48dc75d5a8b4"][n], svg: smallGraph(answer, f),
  })),
  { id: "2017-01-usa-math-050", newWords: true, official: "f from (2, 2) up to its highest point (4, 3), down to its lowest (8, −3), and on to (10, 0)", was: "5df29171acd0", approved: "7afa9dde3201", svg: waveOfF() },
  { id: "2017-01-usa-math-055", newWords: true, official: "f(x) = −½(x − 4)² + 10: highest point (4, 10), through (0, 2) and (8, 2)", was: "20bbfbeea39a", approved: "186079c360bf", svg: parabolaOf55() },
  { id: "2017-10-usa-math-006", official: "A, B, C, D on the circle around O; the angle AOC is 100° on the side of D", was: "600b1b25c4d2", approved: "c9e8a9d3adeb", svg: circleOf100() },
  { id: "2018-10-usa-math-008", official: "B on AD, BC at a right angle to it, cut into x°, 2x° and 2x° from BC: 18°, 36° and 36°", was: "2f4f7db42c7e", approved: "94e80585bbe1", svg: rightAngleInFive() },
  { id: "2018-10-usa-math-010", official: "y = 2x² + 10x + 12: lowest point (−2.5, −0.5), zeros −3 and −2, k is where it meets the y-axis", was: "2fc5e88da2df", approved: "626afa24d452", svg: parabolaWithK() },
  { id: "2018-10-usa-math-012", official: "ABC and DEF, right angles at A and D, both 12 to 5 to 13, E where B is", was: "2f09f55bcb2a", approved: "40b8ee40ef82", svg: twoRightTriangles() },
  ...POPCORN.map(([answer, points], n): Graph => ({
    id: "2018-10-usa-math-023", answer, newWords: true,
    official: "four graphs of the popcorn left, as the four answers describe them",
    was: ["ae0fa99bd7c1", "851de01ba914", "7740c5aa1eeb", "c21b1e4425f3"][n], approved: ["81b26c588c6d", "7ed4fa71f22f", "e155c8da9884", "c1c35b64dc56"][n], svg: popcorn(points),
  })),
  { id: "2018-10-usa-math-044", newWords: true, official: "the line of best fit goes through (0, 0), (120, 60) and (160, 80)", was: "636f4f40351f", approved: "2293eda2c780", svg: votersWithNumbers() },
  ...PARABOLAS_48.map(([answer, f], n): Graph => ({
    id: "2018-10-usa-math-048", answer, newWords: true,
    official: "f(x) = (x + 3)(x − k) with k a positive whole number: only D opens upward through −3 and a positive whole number",
    was: ["866efa8d73f0", "5aa44617b25c", "898ecd48236e", "4cdebbed1b13"][n], approved: ["ab188f31b8c3", "2de830ad80d0", "4a4f490e847e", "7afd7fb5cc35"][n], svg: answerParabola(f),
  })),
  { id: "2018-10-usa-math-050", official: "AD parallel to BC, right angles at C and D, CD half of AB: angles 30° at A and 150° at B", was: "c7173e2b284e", approved: "9b8ed6f5060e", svg: trapezoid() },
];

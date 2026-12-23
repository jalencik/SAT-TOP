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
// The four answers of one question stand in the order A to D.
// `was` and `approved` are the fingerprints of the wrong drawing, and of the new one the owner saw in a picture.
export type Graph = { id: string; answer?: string; official: string; was: string; approved: string; svg: string };

const places = (value: number) => String(Math.round(value * 100) / 100);
const plane = (originX: number, originY: number, unit: number) => (x: number, y: number): Point => [originX + x * unit, originY - y * unit];

const line = ([x1, y1]: Point, [x2, y2]: Point, width = "") =>
  `<line x1="${places(x1)}" y1="${places(y1)}" x2="${places(x2)}" y2="${places(y2)}" stroke="black"${width && ` stroke-width="${width}"`}/>`;
const dot = ([x, y]: Point, r = 3) => `<circle cx="${places(x)}" cy="${places(y)}" r="${r}"/>`;
// Short marks across an axis, where its numbers stand.
const marks = (across: Point[], up: Point[]) =>
  `<path d="${across.map(([x, y]) => `M${places(x)} ${places(y - 3)}v6`).join("")}${up.map(([x, y]) => `M${places(x - 3)} ${places(y)}h6`).join("")}" stroke="black" fill="none"/>`;
// A parabola from one point to another at the same height, with its turning point in the middle.
const parabola = ([x1, y1]: Point, [x2]: Point, [, turn]: Point) =>
  `<path d="M ${places(x1)} ${places(y1)} Q ${places((x1 + x2) / 2)} ${places(2 * turn - y1)} ${places(x2)} ${places(y1)}" stroke="black" stroke-width="1.5" fill="none"/>`;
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
];

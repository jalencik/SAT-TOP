// THE WAY UP THE MOUNTAIN.
//
// The two pictures beside this file are drawn by scripts/mountain (see its
// README), and so are these points: where the path runs on each picture, in
// CSS pixels, from the edge of the forest to the summit. The points stand the
// same distance apart, so the n-th of them is that share of the climb.
// Drawing the mountain again means putting its new points here as well.
export type View = { width: number; height: number; path: [number, number][] };

export const PHONE: View = {
  width: 480,
  height: 400,
  path: [
    [326.2, 350.9], [321.3, 350.3], [316.3, 350.5], [311.4, 349.5], [306.4, 348.9], [301.5, 347.9],
    [296.9, 346.1], [292.3, 344.0], [287.8, 341.8], [283.8, 338.7], [281.6, 334.2], [279.1, 329.8],
    [277.3, 325.2], [275.3, 320.6], [272.5, 316.4], [271.0, 311.7], [271.5, 306.7], [272.9, 301.9],
    [274.3, 297.1], [275.9, 292.3], [280.4, 292.2], [284.9, 293.2], [287.2, 289.4], [284.8, 285.0],
    [282.6, 280.6], [280.4, 276.1], [278.2, 271.5], [275.8, 267.2], [273.2, 263.6], [270.2, 259.6],
    [266.8, 255.9], [264.3, 251.7], [262.0, 247.5], [259.0, 243.5], [256.0, 239.5], [252.4, 236.1],
    [248.6, 232.7], [245.0, 229.2], [242.0, 225.2], [238.8, 221.5], [234.9, 218.5], [231.4, 214.9],
    [228.2, 211.0], [226.1, 206.5], [224.1, 201.9], [221.4, 197.7], [218.2, 193.9], [214.8, 190.5],
    [212.0, 186.4], [209.4, 182.2], [206.7, 178.0], [204.2, 173.6], [202.0, 169.1], [199.9, 164.6],
    [197.3, 160.4], [193.9, 156.7],
  ],
};

export const WIDE: View = {
  width: 1700,
  height: 400,
  path: [
    [1567.7, 348.8], [1561.7, 348.0], [1555.6, 348.3], [1549.6, 347.1], [1543.6, 346.4],
    [1537.6, 345.1], [1531.9, 342.9], [1526.3, 340.4], [1520.9, 337.7], [1516.0, 333.9],
    [1513.3, 328.5], [1510.3, 323.1], [1508.1, 317.4], [1505.6, 311.9], [1502.2, 306.8],
    [1500.4, 301.0], [1501.0, 294.9], [1502.7, 289.0], [1504.4, 283.1], [1506.3, 277.4],
    [1511.8, 277.2], [1517.3, 278.4], [1520.2, 273.8], [1517.3, 268.5], [1514.5, 263.1],
    [1511.8, 257.5], [1509.2, 252.0], [1506.2, 246.7], [1503.1, 242.3], [1499.4, 237.5],
    [1495.3, 233.0], [1492.2, 227.8], [1489.5, 222.7], [1485.8, 217.8], [1482.1, 213.0],
    [1477.7, 208.8], [1473.1, 204.7], [1468.7, 200.4], [1465.0, 195.6], [1461.2, 191.1],
    [1456.4, 187.3], [1452.2, 182.9], [1448.3, 178.3], [1445.6, 172.7], [1443.2, 167.1],
    [1440.0, 162.0], [1436.0, 157.4], [1431.9, 153.3], [1428.4, 148.2], [1425.3, 143.1],
    [1422.0, 138.0], [1418.9, 132.6], [1416.2, 127.2], [1413.7, 121.7], [1410.5, 116.5],
    [1406.4, 112.0],
  ],
};

// How far up a student stands. Straight sharing would leave the first hundred
// questions of 3,287 at the edge of the forest, so the early part of the way
// is stretched: 25 questions already show, half the bank stands at about 60%,
// and only the whole bank stands on the summit.
export function heightOf(done: number, total: number): number {
  if (total <= 0 || done <= 0) return 0;
  return Math.min(1, done / total) ** 0.7;
}

// The path cut in two at that height: what is walked, what is left, and the
// place between them.
export function split(path: View["path"], height: number) {
  const at = Math.min(1, Math.max(0, height)) * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(at));
  const [a, b] = [path[i], path[i + 1]];
  const here: [number, number] = [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)];
  const line = (points: [number, number][]) => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return { walked: line([...path.slice(0, i + 1), here]), left: line([here, ...path.slice(i + 1)]), here };
}

// THE HEIGHTS OF THE SCORE LINE. Kept apart from the drawing so that a test can
// run it.

// The lines behind the scores: round numbers, two to four steps of them, with
// every score (and the target) inside. The scale does not start at 400. A line
// is read by its slope, and thirty points gained would be flat on a scale of
// twelve hundred.
export function scoreScale(scores: number[], target: number | null): number[] {
  const all = target === null ? scores : [...scores, target];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const step = [50, 100, 200, 400].find((s) => Math.ceil(high / s) - Math.floor(low / s) <= 4) ?? 400;
  let from = Math.floor(low / step) * step;
  let to = Math.ceil(high / step) * step;
  // Room for the line to be a line, without leaving what the test can give.
  while (to - from < 2 * step) {
    if (to < 1600) to += step;
    else from -= step;
  }
  return Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
}

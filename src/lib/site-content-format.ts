// Pure formatting helpers shared by the public landing page (server) and the
// admin content editor (client).
//
// These live outside site-content.ts because that module imports the
// service-role Supabase client at the top level. A client component importing
// even one runtime value from it pulls the whole server module - and with it
// the service-role key path - into the browser bundle. The `server-only`
// guard on supabase/server.ts turns that into a build error rather than a
// silent leak, and this split is the fix: types and pure functions here,
// database reads there.

/**
 * 1400000 -> "1 400 000 so'm". Uzbek convention groups with spaces and shows
 * no decimals. ru-RU already groups with a non-breaking space, which is what
 * we want - it stops a price wrapping mid-number on a narrow phone.
 */
export function formatUzs(amount: number): string {
  return `${amount.toLocaleString("ru-RU")} so'm`;
}

/** How far above the benchmark our average sits, e.g. 36 for "+36%". */
export function percentAboveBenchmark(average: number, benchmark: number): number {
  if (benchmark <= 0) return 0;
  return Math.round(((average - benchmark) / benchmark) * 100);
}

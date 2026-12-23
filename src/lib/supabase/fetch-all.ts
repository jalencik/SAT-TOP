const PAGE_SIZE = 1000;

// Supabase caps unbounded .select() at ~1000 rows server-side (db-max-rows)
// with no error - it just silently truncates. Anything that scans the full
// questions table (currently 3287+ rows) or a user's full attempt history
// must page through with .range() instead of trusting a single select.
export async function fetchAllRows<T>(
  queryPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await queryPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}

// THE SAME CAP APPLIES TO A DATABASE FUNCTION THAT RETURNS ROWS. Sending it a
// long list of ids in one call came back with at most 1,000 rows and no error,
// so Mistakes and Saved quietly dropped questions past 1,000. A function that
// returns at most one row per id is asked in slices of PAGE_SIZE ids, so no
// answer can reach the cap.
export function idSlices<T>(ids: readonly T[], size: number = PAGE_SIZE): T[][] {
  const slices: T[][] = [];
  for (let at = 0; at < ids.length; at += size) slices.push(ids.slice(at, at + size));
  return slices;
}

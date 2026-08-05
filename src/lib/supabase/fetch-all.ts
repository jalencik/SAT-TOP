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

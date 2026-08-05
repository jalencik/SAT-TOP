// Permanent QA gate for past-paper questions. Run after every past-paper import.
// Checks the live public.past_paper_questions table in Supabase.
// Exits 0 when clean, 1 when any problem is found.
//
// Usage: npm run verify-past-papers

import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type Row = {
  id: string;
  section_id: string;
  position: number;
  stem_html: string | null;
  rationale_html: string | null;
  choices: { label: string; html: string }[] | null;
  correct_answer: string | null;
};

type Problem = { id: string; type: string; detail: string };

async function fetchAllRows(): Promise<Row[]> {
  const rows: Row[] = [];
  const PAGE = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("past_paper_questions")
      .select("id, section_id, position, stem_html, rationale_html, choices, correct_answer")
      .range(from, from + PAGE - 1)
      .order("id");
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as Row[]));
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

const DATA_URI_RE = /data:image\/[a-zA-Z0-9+.-]+;base64,/;

function extractImageUrls(row: Row): string[] {
  const urls = new Set<string>();
  const fields = [row.stem_html, row.rationale_html, ...(row.choices?.map((c) => c.html) ?? [])];
  const re = /https?:\/\/[^\s"'<>]+\.(?:webp|png|jpe?g|gif|svg)/gi;
  for (const f of fields) {
    if (!f) continue;
    for (const m of f.matchAll(re)) urls.add(m[0]);
  }
  return [...urls];
}

async function checkImageUrlOnce(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    if (res.status === 404) return false;
    if (res.ok) return true;
    const res2 = await fetch(url, { method: "GET" });
    return res2.status !== 404;
  } catch {
    return false;
  }
}

async function checkImageUrl(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await checkImageUrlOnce(url)) return true;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
  return false;
}

async function pMap<T, R>(items: T[], fn: (item: T) => Promise<R>, concurrency: number): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function main() {
  console.log("Fetching all rows from public.past_paper_questions...");
  const rows = await fetchAllRows();
  console.log(`Fetched ${rows.length} rows.`);

  const problems: Problem[] = [];

  const bySection = new Map<string, Row[]>();
  const allImageUrls = new Set<string>();

  for (const row of rows) {
    if (!row.stem_html || !row.stem_html.trim()) {
      problems.push({ id: row.id, type: "empty_stem_html", detail: "stem_html is empty" });
    }
    if (!row.rationale_html || !row.rationale_html.trim()) {
      problems.push({ id: row.id, type: "empty_rationale_html", detail: "rationale_html is empty" });
    }
    if (!row.correct_answer || !row.correct_answer.trim()) {
      problems.push({ id: row.id, type: "empty_correct_answer", detail: "correct_answer is empty" });
    }
    if (row.choices && row.choices.length < 2) {
      problems.push({ id: row.id, type: "insufficient_choices", detail: `has ${row.choices.length} choices` });
    }

    const fields = [row.stem_html, row.rationale_html, ...(row.choices?.map((c) => c.html) ?? [])];
    for (const f of fields) {
      if (f && DATA_URI_RE.test(f)) {
        problems.push({ id: row.id, type: "base64_image_in_db", detail: "found a base64 data URI - must be a Storage URL instead" });
      }
    }

    for (const url of extractImageUrls(row)) allImageUrls.add(url);

    const list = bySection.get(row.section_id) ?? [];
    list.push(row);
    bySection.set(row.section_id, list);
  }

  for (const [sectionId, sectionRows] of bySection) {
    const positions = sectionRows.map((r) => r.position).sort((a, b) => a - b);
    for (let i = 0; i < positions.length; i++) {
      if (positions[i] !== i + 1) {
        problems.push({ id: sectionId, type: "non_contiguous_positions", detail: `expected position ${i + 1}, found gap/duplicate` });
        break;
      }
    }
  }

  console.log(`Checking ${allImageUrls.size} distinct image URLs for 404s...`);
  const urlList = [...allImageUrls];
  const urlOk = await pMap(urlList, checkImageUrl, 20);
  const badUrls = new Set(urlList.filter((_, i) => !urlOk[i]));

  if (badUrls.size > 0) {
    for (const row of rows) {
      for (const url of extractImageUrls(row)) {
        if (badUrls.has(url)) {
          problems.push({ id: row.id, type: "broken_image_url", detail: url });
        }
      }
    }
  }

  const counts = new Map<string, number>();
  for (const p of problems) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);

  console.log("\n=== VERIFY-PAST-PAPERS REPORT ===");
  if (problems.length === 0) {
    console.log("No problems found. Past-paper bank is clean.");
    await settleAndExit(0);
  }

  console.log(`Total problems: ${problems.length}`);
  for (const [type, count] of counts) console.log(`  ${type}: ${count}`);
  console.log("\nDetail:");
  for (const p of problems) console.log(`  [${p.type}] ${p.id}: ${p.detail}`);

  await settleAndExit(1);
}

// a bare process.exit() right after a lone fetch() call can race Node's
// libuv handle teardown on Windows and abort with "UV_HANDLE_CLOSING" -
// giving the event loop one tick to settle avoids it.
async function settleAndExit(code: number): Promise<never> {
  await new Promise((r) => setTimeout(r, 100));
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Permanent QA gate for the question bank. Run after every data change.
// Checks the live public.questions table in Supabase (not the raw SQLite
// export - that file is a one-time source, not what the app reads from).
// Exits 0 when clean, 1 when any problem is found.
//
// Usage: npm run verify-bank

import { createClient } from "@supabase/supabase-js";
import { unreadableAnswerForms } from "../src/lib/answer-check";
import { loadEnv } from "./load-env";

loadEnv();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type Row = {
  id: string;
  stem_html: string | null;
  // The passage. 174 questions carry an image inside it, and none of them was
  // being checked before this field existed here.
  stimulus_html: string | null;
  rationale_html: string | null;
  question_type: string;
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
      .from("questions")
      .select("id, stem_html, stimulus_html, rationale_html, question_type, choices, correct_answer")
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

function extractImageUrls(row: Row): string[] {
  const urls = new Set<string>();
    // stimulus_html was missing from this list, so the passage images on 174
  // questions were never checked - and this script is what CLAUDE.md tells the
  // owner to run to prove the bank is clean. A broken passage image would have
  // passed a "Bank is clean" report.
  const fields = [row.stem_html, row.stimulus_html, row.rationale_html, ...(row.choices?.map((c) => c.html) ?? [])];
  const re = /https?:\/\/[^\s"'<>]+\.(?:webp|png|jpe?g|gif|svg)/gi;
  for (const f of fields) {
    if (!f) continue;
    for (const m of f.matchAll(re)) urls.add(m[0]);
  }
  return [...urls];
}

// Three outcomes, not two. The old version returned a bare boolean and had
// `catch { return false }`, which made a network exception indistinguishable
// from a genuine 404 - so a blip lasting about a second (three retries, 300ms
// and 600ms apart) reported healthy files as broken. That actually happened:
// two consecutive runs blamed DIFFERENT questions, and every flagged URL
// returned 200 when checked by hand. A checker that cannot tell "the file is
// missing" from "I could not ask" is worse than no checker, because it teaches
// you to ignore it.
type UrlCheck = "ok" | "missing" | "unknown";

const REQUEST_TIMEOUT_MS = 10_000;

async function checkImageUrlOnce(url: string): Promise<UrlCheck> {
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (res.status === 404) return "missing";
    if (res.ok) return "ok";
    // Some CDNs and storage backends answer HEAD badly - confirm with a GET
    // before believing anything. Note a non-404, non-ok status (429 rate
    // limiting, 5xx) is NOT evidence the object is missing.
    const res2 = await fetch(url, { method: "GET", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (res2.status === 404) return "missing";
    if (res2.ok) return "ok";
    return "unknown";
  } catch {
    // Connection reset, DNS failure, timeout. Says nothing about the file.
    return "unknown";
  }
}

// Retries only resolve uncertainty. A 404 from the origin is authoritative, so
// it is confirmed once rather than hammered; "unknown" is retried with growing
// backoff and, if it never resolves, stays "unknown" instead of being silently
// downgraded to "missing".
async function checkImageUrl(url: string): Promise<UrlCheck> {
  let last: UrlCheck = "unknown";
  for (let attempt = 0; attempt < 3; attempt++) {
    last = await checkImageUrlOnce(url);
    if (last === "ok") return "ok";
    if (last === "missing") {
      // One confirmation pass, in case an edge served a stale 404.
      await new Promise((r) => setTimeout(r, 500));
      return (await checkImageUrlOnce(url)) === "ok" ? "ok" : "missing";
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
  return last;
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
  console.log("Fetching all rows from public.questions...");
  const rows = await fetchAllRows();
  console.log(`Fetched ${rows.length} rows.`);

  const problems: Problem[] = [];

  const allImageUrls = new Set<string>();
  for (const row of rows) {
    if (!row.stem_html || !row.stem_html.trim()) {
      problems.push({ id: row.id, type: "empty_stem_html", detail: "stem_html is empty" });
    }
    if (!row.rationale_html || !row.rationale_html.trim()) {
      problems.push({ id: row.id, type: "empty_rationale_html", detail: "rationale_html is empty" });
    }
    if (row.question_type === "mcq" && (!row.choices || row.choices.length < 2)) {
      problems.push({
        id: row.id,
        type: "insufficient_choices",
        detail: `mcq has ${row.choices?.length ?? 0} choices`,
      });
    }
    if (!row.correct_answer || !row.correct_answer.trim()) {
      problems.push({ id: row.id, type: "empty_correct_answer", detail: "correct_answer is empty" });
    } else if (row.question_type === "mcq") {
      // The key has to name a choice that exists on THIS question. An mcq is
      // graded by src/lib/answer-check.ts as
      // `given.trim().toUpperCase() === correctAnswer.trim().toUpperCase()`,
      // where `given` is the label of the choice the student tapped - so a key
      // that is not one of this question's own labels ("E" on a four-choice
      // question, a stray "1", the answer text instead of its letter) can
      // never be matched by any tap. The question is unwinnable, silently:
      // nothing on screen looks wrong, the student simply cannot be right.
      //
      // Compared exactly the way the grader compares, so this catches what the
      // grader would actually reject and nothing else. Choices with no label
      // at all are already a broken question; they are folded into the same
      // report rather than crashing the run.
      const labels = (row.choices ?? []).map((c) => (c?.label ?? "").trim().toUpperCase()).filter(Boolean);
      const key = row.correct_answer.trim().toUpperCase();
      if (labels.length > 0 && !labels.includes(key)) {
        problems.push({
          id: row.id,
          type: "mcq_answer_not_a_choice",
          detail: `correct_answer "${row.correct_answer}" is not one of [${labels.join(", ")}]`,
        });
      }
    } else if (row.question_type === "spr") {
      // SPR answers are graded numerically (src/lib/answer-check.ts). Eleven
      // rows in the 2026-09-05 bank were English words - "five sevenths",
      // "7 over 6", "3,540" - and the grader was taught every one of them. A
      // form it has NOT been taught falls back to exact text, which a typed
      // answer can never match, so the question would be unwinnable. Catch
      // that here, after the import, not from a student.
      const unreadable = unreadableAnswerForms(row.correct_answer);
      if (unreadable.length > 0) {
        problems.push({
          id: row.id,
          type: "unreadable_spr_answer",
          detail: `grader cannot read "${unreadable.join('" / "')}" in "${row.correct_answer}"`,
        });
      }
    }
    for (const url of extractImageUrls(row)) allImageUrls.add(url);
  }

  console.log(`Checking ${allImageUrls.size} distinct image URLs for 404s...`);
  const urlList = [...allImageUrls];
  // Concurrency 8, not 20. Twenty parallel requests at one storage origin for
  // ~4,000 URLs is what provoked the transient failures in the first place;
  // the run is bounded by network latency either way.
  const urlResults = await pMap(urlList, checkImageUrl, 8);
  const badUrls = new Set(urlList.filter((_, i) => urlResults[i] === "missing"));
  const unknownUrls = urlList.filter((_, i) => urlResults[i] === "unknown");

  if (unknownUrls.length > 0) {
    console.log(
      `
WARNING: ${unknownUrls.length} of ${urlList.length} image URLs could not be checked ` +
        `(network error or timeout, not a 404). These are NOT reported as broken - ` +
        `the bank may still be fine. Re-run on a stable connection to resolve them.`
    );
    for (const u of unknownUrls.slice(0, 5)) console.log(`  [unchecked] ${u}`);
    if (unknownUrls.length > 5) console.log(`  ... and ${unknownUrls.length - 5} more`);
  }

  if (badUrls.size > 0) {
    for (const row of rows) {
      const rowUrls = extractImageUrls(row);
      for (const url of rowUrls) {
        if (badUrls.has(url)) {
          problems.push({ id: row.id, type: "broken_image_url", detail: url });
        }
      }
    }
  }

  const counts = new Map<string, number>();
  for (const p of problems) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);

  console.log("\n=== VERIFY-BANK REPORT ===");
  if (problems.length === 0) {
    if (unknownUrls.length > 0) {
      // Deliberately NOT "clean", and deliberately not exit 1 either. Nothing is
      // wrong with the bank as far as we got, but we did not manage to check
      // everything, and reporting "clean" would be a claim this run cannot
      // support. Exit 2 lets a caller tell "indeterminate" from "found problems".
      console.log(
        `No problems found in what could be checked, but ${unknownUrls.length} image ` +
          "URL(s) were unreachable. Result is INDETERMINATE, not clean."
      );
      process.exit(2);
    }
    console.log("No problems found. Bank is clean.");
    process.exit(0);
  }

  console.log(`Total problems: ${problems.length}`);
  for (const [type, count] of counts) console.log(`  ${type}: ${count}`);
  console.log("\nDetail:");
  for (const p of problems) console.log(`  [${p.type}] ${p.id}: ${p.detail}`);

  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

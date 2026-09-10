// Phase 1 normalization: read the two-shape questions.db and write one clean
// shape into Supabase. See SAT-TOP-DECISION-DOCUMENT.md and
// SAT-TOP-BUILD-SPEC-v2.md for the source-of-truth facts this was built against.
//
// Usage: npx tsx scripts/import-questions.ts

import { DatabaseSync } from "node:sqlite";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

process.loadEnvFile(".env.local");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const BUCKET = "question-images";
const DB_PATH = "./questions/questions.db";

type Choice = { label: string; html: string };

type NormalizedQuestion = {
  id: string;
  section: "math" | "rw";
  domain: string;
  skill: string;
  difficulty: string;
  question_type: "mcq" | "spr";
  stimulus_html: string | null;
  stem_html: string;
  choices: Choice[] | null;
  correct_answer: string;
  rationale_html: string;
  source: "qbank" | "legacy";
};

// ---------- image extraction ----------

const DATA_URI_RE = /data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g;

let totalImagesExtracted = 0;
const imageFailures: string[] = [];

async function pMap<T, R>(items: T[], fn: (item: T, i: number) => Promise<R>, concurrency: number): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function extractImages(html: string | null, uId: string, fieldTag: string): Promise<string | null> {
  if (!html) return html;
  const matches = [...html.matchAll(DATA_URI_RE)];
  if (matches.length === 0) return html;

  const replacements = await pMap(
    matches,
    async (m, i) => {
      const dataUri = m[0];
      const base64 = dataUri.slice(dataUri.indexOf(",") + 1);
      const objectPath = `${uId}/${fieldTag}-${i}.webp`;
      try {
        const buffer = Buffer.from(base64, "base64");
        const webp = await sharp(buffer).webp().toBuffer();
        const { error } = await supabase.storage.from(BUCKET).upload(objectPath, webp, {
          contentType: "image/webp",
          upsert: true,
          // 30 DAYS, AND NOT A YEAR.
          //
          // Without this the object carries supabase-js's default of one hour
          // and a returning student revalidates every figure they look at.
          // Measured 2026-09-10 against the live bucket: 1.11s for a cold
          // figure, 0.22s warm, and 0.67-1.64s for a 304 that returns no bytes
          // at all - the round trip is the cost, and on Uzbek mobile data it
          // is most of what the owner means by "these are loading so fucking
          // slowly".
          //
          // Thirty days rather than a year because these paths are NOT
          // content-addressed: the name is <questionId>/<field>-<n>.webp, so
          // re-importing a corrected figure reuses the path (upsert: true
          // above) and every browser that already has the old one keeps
          // serving it until its copy expires. A year would mean a wrong
          // figure staying wrong on a student's phone for a year, with no way
          // to reach it. A month is long enough that a student sitting a
          // month of practice pays the round trip roughly once per figure, and
          // short enough that a correction lands.
          cacheControl: "2592000",
        });
        if (error) throw error;
        totalImagesExtracted++;
        const { data } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
        return data.publicUrl;
      } catch (err) {
        imageFailures.push(`${objectPath}: ${(err as Error).message}`);
        return dataUri; // leave the original data-URI in place so nothing silently breaks
      }
    },
    20
  );

  // splice by position so identical duplicate images within one field each get their own file
  let result = "";
  let lastEnd = 0;
  matches.forEach((m, i) => {
    const start = m.index!;
    const end = start + m[0].length;
    result += html.slice(lastEnd, start) + replacements[i];
    lastEnd = end;
  });
  result += html.slice(lastEnd);
  return result;
}

// ---------- skill cleanup ----------

function cleanSkill(raw: string): string {
  let s = raw.trim();
  if (s === "Cross-text Connections") s = "Cross-Text Connections";
  return s;
}

// ---------- legacy answer extraction (validated against all 478 legacy rows) ----------

function extractLegacySprAnswer(rationale: string): string | null {
  const startMatch = rationale.match(/The correct answer is\s+(?:either\s+)?/i);
  if (!startMatch) return null;
  const startIdx = startMatch.index! + startMatch[0].length;
  const rest = rationale.slice(startIdx);
  const boundaryMatch = rest.match(/\.(?:\s+[A-Z])/);
  const seg = boundaryMatch ? rest.slice(0, boundaryMatch.index) : rest.split(/\.\s/)[0];
  const imgAlts = [...seg.matchAll(/alt="([^"]*)"/g)].map((m) => m[1]);
  if (imgAlts.length > 0) return imgAlts.join(" or ");
  const plain = seg.replace(/<[^>]+>/g, "").trim();
  return plain || null;
}

function extractLegacyMcqCorrectLetter(rationale: string): string | null {
  const m = rationale.match(/Choice\s+([A-D])\s+is\s+correct/i);
  return m ? m[1].toUpperCase() : null;
}

// ---------- row shape mapping ----------

type Row = {
  rowid: number;
  uId: string;
  external_id: string | null;
  primary_class_cd_desc: string;
  skill_desc: string;
  difficulty: string;
  _type: "math" | "reading";
  detailed: string;
};

type ModernDetail = {
  type: string;
  stem: string | null;
  stimulus?: string | null;
  rationale: string | null;
  answerOptions?: { id: string; content: string }[];
  correct_answer: string[];
};

type LegacyDetail = {
  prompt?: string | null;
  body?: string | null;
  answer: {
    style: string;
    rationale: string;
    correct_choice?: string;
    choices: Record<string, { body: string }>;
  };
};

async function mapModernRow(row: Row, det: ModernDetail): Promise<NormalizedQuestion> {
  const type = String(det.type).trim().toLowerCase();
  if (type !== "mcq" && type !== "spr") throw new Error(`Unexpected modern type "${det.type}" on ${row.uId}`);

  const stem_html = await extractImages(det.stem, row.uId, "stem");
  const stimulus_html = det.stimulus ? await extractImages(det.stimulus, row.uId, "stimulus") : null;
  const rationale_html = await extractImages(det.rationale, row.uId, "rationale");

  let choices: Choice[] | null = null;
  let correct_answer: string;

  if (type === "mcq") {
    const options: { id: string; content: string }[] = det.answerOptions ?? [];
    choices = await pMap(
      options,
      async (opt, i) => ({
        label: String.fromCharCode(65 + i),
        html: (await extractImages(opt.content, row.uId, `choice-${i}`)) ?? "",
      }),
      5
    );
    correct_answer = String(det.correct_answer[0]);
  } else {
    correct_answer = (det.correct_answer as string[]).join(" or ");
  }

  return {
    id: row.uId,
    section: row._type === "math" ? "math" : "rw",
    domain: row.primary_class_cd_desc.trim(),
    skill: cleanSkill(row.skill_desc),
    difficulty: row.difficulty,
    question_type: type as "mcq" | "spr",
    stimulus_html,
    stem_html: stem_html ?? "",
    choices,
    correct_answer,
    rationale_html: rationale_html ?? "",
    source: "qbank",
  };
}

async function mapLegacyRow(row: Row, det: LegacyDetail): Promise<NormalizedQuestion> {
  const style = det.answer?.style;
  if (style !== "Multiple Choice" && style !== "SPR") {
    throw new Error(`Unexpected legacy answer.style "${style}" on ${row.uId}`);
  }

  // if prompt is missing (1 known row), body IS the stem and there is no separate stimulus
  const rawStem = det.prompt ?? det.body ?? "";
  const rawStimulus = det.prompt ? det.body ?? null : null;

  const stem_html = await extractImages(rawStem, row.uId, "stem");
  const stimulus_html = rawStimulus ? await extractImages(rawStimulus, row.uId, "stimulus") : null;
  const rationale_html = await extractImages(det.answer.rationale, row.uId, "rationale");

  let choices: Choice[] | null = null;
  let correct_answer: string;

  if (style === "Multiple Choice") {
    const letters = ["a", "b", "c", "d"];
    choices = await pMap(
      letters,
      async (letter, i) => ({
        label: String.fromCharCode(65 + i),
        html: (await extractImages(det.answer.choices[letter].body, row.uId, `choice-${i}`)) ?? "",
      }),
      5
    );
    const letter = det.answer.correct_choice
      ? String(det.answer.correct_choice).toUpperCase()
      : extractLegacyMcqCorrectLetter(det.answer.rationale);
    if (!letter) throw new Error(`Could not determine correct choice for legacy MCQ ${row.uId}`);
    correct_answer = letter;
  } else {
    const ans = extractLegacySprAnswer(det.answer.rationale);
    if (!ans) throw new Error(`Could not extract SPR correct answer for legacy row ${row.uId}`);
    correct_answer = ans;
  }

  return {
    id: row.uId,
    section: row._type === "math" ? "math" : "rw",
    domain: row.primary_class_cd_desc.trim(),
    skill: cleanSkill(row.skill_desc),
    difficulty: row.difficulty,
    question_type: style === "Multiple Choice" ? "mcq" : "spr",
    stimulus_html,
    stem_html: stem_html ?? "",
    choices,
    correct_answer,
    rationale_html: rationale_html ?? "",
    source: "legacy",
  };
}

// ---------- main ----------

async function main() {
  const db = new DatabaseSync(DB_PATH);
  const rows = db.prepare("SELECT rowid, uId, external_id, primary_class_cd_desc, skill_desc, difficulty, _type, detailed FROM questions ORDER BY rowid").all() as unknown as Row[];
  db.close();

  console.log(`Read ${rows.length} rows from ${DB_PATH}`);

  // dedupe by external_id, keeping the first occurrence. Legacy rows all share
  // external_id = NULL by design (not a duplicate defect) and are never deduped.
  const seenExternalIds = new Set<string>();
  const skipped: { uId: string; reason: string }[] = [];
  const toImport: Row[] = [];

  for (const row of rows) {
    if (row.external_id !== null) {
      if (seenExternalIds.has(row.external_id)) {
        skipped.push({ uId: row.uId, reason: `duplicate external_id ${row.external_id}` });
        continue;
      }
      seenExternalIds.add(row.external_id);
    }
    toImport.push(row);
  }

  console.log(`Ensuring storage bucket "${BUCKET}" exists...`);
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET)) {
    const { error } = await supabase.storage.createBucket(BUCKET, { public: true });
    if (error) throw error;
    console.log(`Created bucket "${BUCKET}"`);
  }

  const normalized: NormalizedQuestion[] = [];
  const rowFailures: { uId: string; error: string }[] = [];

  let processed = 0;
  for (const row of toImport) {
    const det: unknown = JSON.parse(row.detailed);
    const isLegacy = Boolean((det as { item_id?: string }).item_id);
    try {
      const q = isLegacy
        ? await mapLegacyRow(row, det as LegacyDetail)
        : await mapModernRow(row, det as ModernDetail);
      normalized.push(q);
    } catch (err) {
      rowFailures.push({ uId: row.uId, error: (err as Error).message });
    }
    processed++;
    if (processed % 250 === 0) console.log(`  processed ${processed}/${toImport.length}...`);
  }

  console.log(`Writing ${normalized.length} rows to Supabase...`);
  const BATCH = 200;
  for (let i = 0; i < normalized.length; i += BATCH) {
    const batch = normalized.slice(i, i + BATCH);
    const { error } = await supabase.from("questions").upsert(batch, { onConflict: "id" });
    if (error) throw new Error(`Insert failed at batch starting row ${i}: ${error.message}`);
  }

  console.log("\n=== IMPORT SUMMARY ===");
  console.log(`Rows read:           ${rows.length}`);
  console.log(`Rows written:        ${normalized.length}`);
  console.log(`Images extracted:    ${totalImagesExtracted}`);
  console.log(`Rows skipped:        ${skipped.length}`);
  skipped.forEach((s) => console.log(`  - ${s.uId}: ${s.reason}`));
  console.log(`Row mapping failures: ${rowFailures.length}`);
  rowFailures.forEach((f) => console.log(`  - ${f.uId}: ${f.error}`));
  console.log(`Image conversion failures: ${imageFailures.length}`);
  imageFailures.forEach((f) => console.log(`  - ${f}`));

  if (rowFailures.length > 0 || imageFailures.length > 0) {
    console.log("\nCompleted WITH problems above — do not treat this as a clean import.");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

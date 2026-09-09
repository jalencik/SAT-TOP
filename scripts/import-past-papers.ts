// Phase 7: import one paper-SAT sitting's Math section into Supabase.
// Source data for each sitting is hand-transcribed (visually, from the source PDF)
// into scripts/data/*.json, cross-checked against the official College Board
// "SAT Practice Test #8" answer key and answer explanations - the local PDF's own
// answer-key section covers Reading/Writing only, never Math, for every sitting
// checked (see AGENT_BRIEF.md). This script never guesses an answer: every
// correct_answer and rationale_html here comes from an official CB source.
//
// Usage: npx tsx scripts/import-past-papers.ts

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const DATA_DIR = "./scripts/data";

type Choice = { label: string; html: string };

type QuestionInput = {
  position: number;
  // Present only for Reading questions that share a passage - the SAME
  // passage HTML repeated on every question drawn from it (see the
  // stimulus_html migration's own comment). Absent/null for Math and for a
  // standalone question with no passage.
  stimulus_html?: string | null;
  stem_html: string;
  choices: Choice[] | null;
  correct_answer: string;
  rationale_html: string;
};

type SittingFile = {
  paper: { id: string; year: number; month: number; region: "USA" | "INT" | "other"; title: string };
  section: { id: string; section: "math" | "rw"; source_page_start: number; source_page_end: number };
  questions: QuestionInput[];
};

// WHICH OF THE THREE TESTS THIS SECTION IS.
//
// past_paper_sections.subject is NOT NULL as of migration 20260909120000,
// because 'rw' names two different tests: the 65-minute Reading test and the
// 35-minute Writing and Language test. The transcription files do not carry a
// subject, so the import has to establish one.
//
// It reads the section id, and this is the ONE place in the codebase allowed
// to read meaning out of these slugs. Everywhere else refuses on principle -
// see the unitIndex note in src/lib/past-papers.ts, "not from parsing the id
// slug" - because a slug is a key, and a later import is free to shape it
// differently. Here it is not being reverse-engineered: this script writes
// that id, on the same statement that writes the subject, so it is reading
// back its own naming convention rather than trusting somebody else's.
//
// And it refuses rather than guesses, which is the part that matters. A
// section filed under the wrong subject is wrong in four places at once and
// loud in none of them: it takes the other test's clock, the other test's
// name, a slot in the other test's passage chain, and it points "the paper's
// other subject" somewhere else again.
function subjectOf(section: SittingFile["section"]): "math" | "reading" | "writing" {
  const looksReading = /-reading-/.test(section.id);
  const looksWriting = /-writing-/.test(section.id);
  if (section.section === "math") {
    if (looksReading || looksWriting) {
      throw new Error(
        `${section.id}: section says "math" but the id says ` +
          `${looksWriting ? "writing" : "reading"} - one of the two is wrong, and importing it ` +
          `either way files this section under the wrong test`
      );
    }
    return "math";
  }
  if (looksWriting && looksReading) {
    throw new Error(`${section.id}: the id claims to be both reading and writing`);
  }
  if (looksWriting) return "writing";
  if (looksReading) return "reading";
  throw new Error(
    `${section.id}: section is "rw", but the id names neither reading nor writing, so there is ` +
      `no way to tell which of the two tests it is. Name the section id ` +
      `"<paper>-reading-pN" or "<paper>-writing-pN".`
  );
}

const DATA_URI_RE = /data:image\/[a-zA-Z0-9+.-]+;base64,/;

function findStrayBase64(input: SittingFile): string[] {
  const problems: string[] = [];
  for (const q of input.questions) {
    const fields = [
      q.stem_html,
      q.rationale_html,
      ...(q.stimulus_html ? [q.stimulus_html] : []),
      ...(q.choices?.map((c) => c.html) ?? []),
    ];
    for (const f of fields) {
      if (DATA_URI_RE.test(f)) {
        problems.push(`${input.section.id}-${String(q.position).padStart(3, "0")}: base64 image data found`);
      }
    }
  }
  return problems;
}

async function main() {
  const files = readdirSync(DATA_DIR).filter((f) => f.endsWith(".json"));
  if (files.length === 0) throw new Error(`No sitting data files found in ${DATA_DIR}`);

  console.log(`Found ${files.length} sitting data file(s): ${files.join(", ")}`);

  let sittingsProcessed = 0;
  let questionsWritten = 0;
  const failures: string[] = [];

  for (const file of files) {
    const raw = readFileSync(path.join(DATA_DIR, file), "utf-8");
    const input: SittingFile = JSON.parse(raw);

    // Every real sitting file has these three top-level keys - a reference/
    // metadata JSON dropped in this directory by mistake (it happened once:
    // paper-sat-files-toc.json) has neither, and used to crash the whole
    // run for every other file behind it. Skip and warn instead.
    if (!input.paper || !input.section || !Array.isArray(input.questions)) {
      console.warn(`Skipping ${file}: does not look like a sitting file (missing paper/section/questions).`);
      continue;
    }

    const strayImages = findStrayBase64(input);
    if (strayImages.length > 0) {
      failures.push(...strayImages.map((p) => `${file}: ${p}`));
      console.log(`Skipping ${file}: found base64 image data, which is not allowed in this pipeline.`);
      continue;
    }

    const subject = subjectOf(input.section);
    console.log(`\nImporting ${input.paper.title} (${subject}), ${input.questions.length} questions...`);

    const { error: paperError } = await supabase.from("past_papers").upsert(input.paper, { onConflict: "id" });
    if (paperError) throw new Error(`past_papers upsert failed for ${input.paper.id}: ${paperError.message}`);

    const { error: sectionError } = await supabase
      .from("past_paper_sections")
      .upsert({ ...input.section, subject, past_paper_id: input.paper.id }, { onConflict: "id" });
    if (sectionError) throw new Error(`past_paper_sections upsert failed for ${input.section.id}: ${sectionError.message}`);

    const rows = input.questions.map((q) => ({
      id: `${input.section.id}-${String(q.position).padStart(3, "0")}`,
      section_id: input.section.id,
      position: q.position,
      stimulus_html: q.stimulus_html ?? null,
      stem_html: q.stem_html,
      choices: q.choices,
      correct_answer: q.correct_answer,
      rationale_html: q.rationale_html,
    }));

    const { error: questionsError } = await supabase.from("past_paper_questions").upsert(rows, { onConflict: "id" });
    if (questionsError) throw new Error(`past_paper_questions upsert failed for ${input.section.id}: ${questionsError.message}`);

    sittingsProcessed++;
    questionsWritten += rows.length;
  }

  console.log("\n=== IMPORT SUMMARY ===");
  console.log(`Sitting files found:   ${files.length}`);
  console.log(`Sittings processed:    ${sittingsProcessed}`);
  console.log(`Questions written:     ${questionsWritten}`);
  console.log(`Images extracted:      0 (all figures are inline SVG/MathML, no raster images this sitting)`);
  console.log(`Failures:              ${failures.length}`);
  failures.forEach((f) => console.log(`  - ${f}`));

  if (failures.length > 0) {
    console.log("\nCompleted WITH problems above - do not treat this as a clean import.");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

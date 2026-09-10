// ONE-OFF DATA REPAIR - ten phantom rows in May 2017 Reading, passage 2.
//
// WHAT A STUDENT SEES TODAY. They open Past Papers, May 2017, Reading,
// passage 2. They work eleven questions - and question 11 is question 1 again,
// word for word, same four options, same key. They tap through to the next
// screen, which is headed "Questions 12-20 are based on the following
// passage.", and the entire passage pane reads:
//
//     SAME_AS_P2
//
// Under it sit nine questions asking what "faculties" means in line 20, what
// the adage in line 37 is for, and what the exclamation in line 53 does. There
// is no passage and there are no line numbers. The questions cannot be worked;
// they can only be guessed. The catalogue card advertises the section as 20
// questions when the paper printed 10.
//
// WHY DELETING DATA IS THE RIGHT REPAIR HERE, WHICH IS NORMALLY IT IS NOT.
//
// CLAUDE.md rule 8 says: if a question renders wrong, fix the renderer, never
// the question data. That rule protects a TRANSCRIPTION - somebody read the
// printed page and wrote down what it said, and the app must bend to it. It
// does not protect an importer's leftovers, and these rows are leftovers:
//
//   1. They are not in the source. scripts/data/2017-05-usa-reading-p2.json
//      holds exactly 10 questions, positions 1-10, every one carrying the real
//      4,042-character Mary Robinson passage. Rows -011..-020 exist in no file
//      in this repo; they were written to the live table by something else.
//   2. They are not distinct questions. Positions 11-20 repeat positions 1-10
//      field for field: same stem_html, same choices, same correct_answer,
//      same rationale_html. Nothing is lost by removing them because every one
//      of them is still on the screen, at its real number, with its passage.
//   3. "SAME_AS_P2" resolves to nothing. `git grep SAME_AS` over the whole
//      repository returns no hits, so no code anywhere expands it. It is an
//      import placeholder that was written to production and then printed to
//      students verbatim.
//   4. The arithmetic agrees. A printed SAT Reading test is 52 questions.
//      2017-05 currently totals 62 (p1 10, p2 20, p3 10, p4 11, p5 11); every
//      other complete sitting in the bank is exactly 52. Removing these ten
//      makes it 52.
//
// THE ALTERNATIVE REPAIR, AND WHY IT IS WORSE. The placeholder literally says
// "same as p2", so it is tempting to copy the real passage onto rows -012..
// -020 instead. That hides the string but leaves the student answering
// questions 2-10 a second time and the section still reporting 20. It fixes
// the symptom the eye sees and keeps the defect.
//
// WHAT THIS SCRIPT REFUSES TO DO. Every claim above is re-checked against the
// live table before a single row is touched, and any one of them failing stops
// the run with nothing written:
//
//   - it only ever names rows whose section_id is 2017-05-usa-reading-p2, and
//     the delete is filtered on that column as well as on the id list.
//   - each row it would delete must be a field-for-field duplicate of the row
//     ten positions earlier. If they turn out to be DISTINCT questions that
//     merely lost their passage, deleting them would destroy content, so the
//     script stops and says so instead.
//   - the ten rows that stay must match scripts/data/2017-05-usa-reading-p2
//     .json exactly. If the keeper is not the source's own question, this is
//     not the situation the script was written for.
//   - no student may have answered or annotated a row it would delete.
//     past_paper_attempts is a student's history and past_paper_annotations
//     are their own highlights (which would be cascade-deleted silently).
//     Either one present stops the run and prints what it found.
//
// Safe to run twice: on an already-repaired section it reports that and exits
// 0 without writing.
//
// Usage:
//   npx tsx scripts/repair-2017-05-reading-p2.ts             (DRY RUN)
//   npx tsx scripts/repair-2017-05-reading-p2.ts --write     (applies it)
//
// The default is the dry run on purpose: an accidental run must be harmless.

import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const SECTION = "2017-05-usa-reading-p2";
const SOURCE_FILE = path.join(process.cwd(), "scripts", "data", `${SECTION}.json`);
const PLACEHOLDER = "SAME_AS_P2";
// Positions 1-10 are the paper's own ten questions. 11-20 are the repeat.
const KEEP_THROUGH = 10;
const EXPECTED_ROWS = 20;

const WRITE = process.argv.includes("--write");

type Choice = { label: string; html: string };
type Row = {
  id: string;
  section_id: string;
  position: number;
  stem_html: string | null;
  rationale_html: string | null;
  choices: Choice[] | null;
  correct_answer: string | null;
  stimulus_html: string | null;
};

// core.autocrlf=true: a value that has been through a checked-out file can
// come back carrying \r\n. Two values that differ only in line endings are the
// same value, so every comparison here is made on the normalised text.
const norm = (s: string | null | undefined): string => (s ?? "").replace(/\r\n/g, "\n");

// Compared by content, not by the order the keys happen to be serialised in:
// the source file writes {label, html} and PostgREST returns {html, label}.
const choiceKey = (choices: Choice[] | null | undefined): string =>
  JSON.stringify((choices ?? []).map((c) => [c.label, norm(c.html)]));

const sameQuestion = (a: Row, b: Row): boolean =>
  norm(a.stem_html) === norm(b.stem_html) &&
  choiceKey(a.choices) === choiceKey(b.choices) &&
  norm(a.correct_answer) === norm(b.correct_answer) &&
  norm(a.rationale_html) === norm(b.rationale_html);

function client() {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }
  return createClient(url, key);
}

function refuse(reason: string): never {
  console.error(`\nREFUSED: ${reason}`);
  console.error("Nothing was written. The data is not the shape this repair was written for -");
  console.error("look at it by hand before going further.");
  process.exit(1);
}

async function main() {
  const supabase = client();
  console.log(`${WRITE ? "WRITE MODE" : "DRY RUN"} - section ${SECTION}\n`);

  const { data, error } = await supabase
    .from("past_paper_questions")
    .select("id, section_id, position, stem_html, rationale_html, choices, correct_answer, stimulus_html")
    .eq("section_id", SECTION)
    .order("position");
  if (error) throw error;
  const rows = (data ?? []) as Row[];

  console.log(`BEFORE: ${rows.length} rows in ${SECTION}`);

  // ALREADY DONE. Checked first so a second run is a quiet no-op rather than a
  // failure - a repair the owner is unsure about must be safe to re-run.
  if (rows.length === KEEP_THROUGH && rows.every((r) => r.position <= KEEP_THROUGH)) {
    console.log(`\nAlready repaired: the section holds exactly ${KEEP_THROUGH} questions, positions 1-${KEEP_THROUGH}.`);
    console.log("Nothing to do.");
    return;
  }
  if (rows.length !== EXPECTED_ROWS) {
    refuse(`expected ${EXPECTED_ROWS} rows (or ${KEEP_THROUGH} if already repaired), found ${rows.length}`);
  }

  const byPosition = new Map<number, Row>(rows.map((r) => [r.position, r]));
  for (let p = 1; p <= EXPECTED_ROWS; p++) {
    if (!byPosition.has(p)) refuse(`position ${p} is missing, so the 1-10 / 11-20 pairing cannot be checked`);
  }

  // GUARD 1: the rows that would go are repeats, not questions of their own.
  console.log("\nCHECK 1 - is each row 11-20 a field-for-field repeat of the row ten positions earlier?");
  for (let p = 1; p <= KEEP_THROUGH; p++) {
    const keeper = byPosition.get(p)!;
    const repeat = byPosition.get(p + KEEP_THROUGH)!;
    if (!sameQuestion(keeper, repeat)) {
      refuse(
        `position ${p + KEEP_THROUGH} (${repeat.id}) is NOT a repeat of position ${p}. It is a question of its own ` +
          `that has lost its passage, and deleting it would destroy content. Repair its stimulus instead, or leave ` +
          `it for the renderer to disclose - do not delete it.`,
      );
    }
    console.log(`  pos ${String(p + KEEP_THROUGH).padStart(2)} repeats pos ${String(p).padStart(2)}: identical`);
  }

  // GUARD 2: the keepers are the source file's own ten questions.
  console.log("\nCHECK 2 - do the ten rows that stay match scripts/data/" + `${SECTION}.json?`);
  const source = JSON.parse(readFileSync(SOURCE_FILE, "utf8")) as { questions: Row[] };
  if (source.questions.length !== KEEP_THROUGH) {
    refuse(`the source file holds ${source.questions.length} questions, expected ${KEEP_THROUGH}`);
  }
  for (const q of source.questions) {
    const live = byPosition.get(q.position);
    if (!live) refuse(`the source file has a position ${q.position} that the table does not`);
    if (!sameQuestion(live, q)) refuse(`position ${q.position} in the table does not match the source file`);
  }
  console.log(`  all ${KEEP_THROUGH} match, and the source file has no position 11-20 at all`);

  // GUARD 3: the placeholder really is there, and really is a placeholder.
  console.log("\nCHECK 3 - what is in the stimulus of the rows that would go?");
  const doomed = rows.filter((r) => r.position > KEEP_THROUGH);
  const placeholders = doomed.filter((r) => norm(r.stimulus_html).trim() === PLACEHOLDER);
  const realPassage = norm(byPosition.get(1)!.stimulus_html);
  for (const r of doomed) {
    const s = norm(r.stimulus_html);
    const what = s.trim() === PLACEHOLDER ? `the placeholder ${JSON.stringify(PLACEHOLDER)}` : s === realPassage ? `a copy of the real ${realPassage.length}-char passage` : `${s.length} characters, unrecognised`;
    console.log(`  pos ${String(r.position).padStart(2)} ${r.id}: ${what}`);
  }
  if (placeholders.length === 0) {
    refuse("none of the rows carry the placeholder - this is not the defect the script was written for");
  }

  // GUARD 4: nobody's work is riding on these rows.
  //
  // past_paper_attempts is a student's own answer history. past_paper_
  // annotations is their highlights, and its foreign key is ON DELETE CASCADE
  // - deleting a question would take their highlights with it without a word.
  // Either one present means a real person's work is attached to a phantom
  // row, and that is a decision for the owner, not for a script.
  console.log("\nCHECK 4 - has any student answered or annotated the rows that would go?");
  const doomedIds = doomed.map((r) => r.id);
  const { data: attempts, error: aErr } = await supabase
    .from("past_paper_attempts")
    .select("id, user_id, question_id, selected_choice, is_correct")
    .in("question_id", doomedIds);
  if (aErr) throw aErr;
  const { data: annotations, error: nErr } = await supabase
    .from("past_paper_annotations")
    .select("id, user_id, question_id")
    .in("question_id", doomedIds);
  if (nErr) throw nErr;

  console.log(`  past_paper_attempts rows pointing at them:    ${attempts?.length ?? 0}`);
  console.log(`  past_paper_annotations rows pointing at them: ${annotations?.length ?? 0}`);
  if ((attempts?.length ?? 0) > 0 || (annotations?.length ?? 0) > 0) {
    for (const a of attempts ?? []) console.log(`    ATTEMPT ${a.question_id} by ${a.user_id} chose ${a.selected_choice}`);
    for (const a of annotations ?? []) console.log(`    HIGHLIGHT ${a.question_id} by ${a.user_id}`);
    refuse(
      "a student's own work is attached to rows this would delete. Deleting them would silently rewrite that " +
        "student's history and delete their highlights (the annotation foreign key cascades). Decide what happens " +
        "to that student's answers first.",
    );
  }
  console.log("  none - no student history is attached to them");

  // THE PLAN.
  console.log(`\nPLAN: delete ${doomedIds.length} rows from ${SECTION}`);
  for (const r of doomed) console.log(`  DELETE ${r.id} (position ${r.position})`);
  console.log(`\nKEEP ${KEEP_THROUGH} rows: positions 1-${KEEP_THROUGH}, the source file's own questions.`);
  console.log(`COUNT: ${rows.length} -> ${rows.length - doomedIds.length}`);
  console.log(`The 2017-05 Reading paper goes from 62 questions to 52, matching every other complete sitting.`);

  if (!WRITE) {
    console.log("\nDRY RUN - nothing was written. Re-run with --write to apply it.");
    return;
  }

  // Filtered on section_id AS WELL AS the id list. The ids alone would be
  // enough, but a repair that can only ever touch one section should say so in
  // the query rather than in a comment.
  const { error: delErr } = await supabase
    .from("past_paper_questions")
    .delete()
    .eq("section_id", SECTION)
    .in("id", doomedIds);
  if (delErr) throw delErr;

  const { data: after, error: afterErr } = await supabase
    .from("past_paper_questions")
    .select("id, position")
    .eq("section_id", SECTION)
    .order("position");
  if (afterErr) throw afterErr;

  console.log(`\nAFTER: ${after?.length ?? 0} rows in ${SECTION} (positions ${(after ?? []).map((r) => r.position).join(", ")})`);
  if ((after?.length ?? 0) !== KEEP_THROUGH) {
    console.error(`\nWARNING: expected ${KEEP_THROUGH} rows after the delete, found ${after?.length ?? 0}.`);
    process.exit(1);
  }
  console.log("Done. Run `npm run verify-past-papers` - it should now report no problems.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

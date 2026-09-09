// Check every hand-transcribed paper-SAT file BEFORE it can reach the database.
//
// WHY THIS EXISTS. These files are transcribed by eye out of a 3,935-page PDF
// that is known to contain deliberate vandalism - a previous reader confirmed a
// fake FIFTH answer choice inserted into a question, and spam text injected
// mid-question. A wrong answer key is the worst defect this product can ship:
// the student is told they are wrong when they are right, has no way to check,
// and learns the wrong thing. import-past-papers.ts only ever looked for stray
// base64 images, so everything else was resting on the transcriber being right.
//
// Every check below is a structural one - it can be decided from the file
// itself, with no judgement about English. It cannot tell you the passage was
// transcribed faithfully; two independent readers are what does that. It CAN
// tell you the answer key points at a choice that exists, that there are four
// choices and not five, and that a Writing question's number is actually marked
// in the passage it belongs to. Those are exactly the failures that survive a
// careful reading and then sit in the bank for a year.
//
// Usage: npx tsx scripts/verify-paper-data.ts
// Exit code 0 = safe to import. 1 = do not import.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const DATA_DIR = "./scripts/data";
const DATA_URI_RE = /data:image\/[a-z+]+;base64,/i;

type Choice = { label: string; html: string };
type Question = {
  position: number;
  stimulus_html?: string | null;
  stem_html: string;
  choices: Choice[] | null;
  correct_answer: string;
  rationale_html: string;
};
type SittingFile = {
  paper: { id: string; year: number; month: number; region: string; title: string };
  section: { id: string; section: "math" | "rw"; source_page_start: number; source_page_end: number };
  questions: Question[];
};

const errors: string[] = [];
const warnings: string[] = [];

const text = (html: string): string =>
  html.replace(/<[^>]*>/g, " ").replace(/&[a-z]+;/gi, " ").replace(/\s+/g, " ").trim();

function checkFile(file: string, input: SittingFile): void {
  const where = (q: Question) => `${input.section.id}-${String(q.position).padStart(3, "0")}`;

  if (!input.paper?.id || !input.section?.id || !Array.isArray(input.questions)) {
    errors.push(`${file}: missing paper, section or questions`);
    return;
  }
  if (input.section.section !== "math" && input.section.section !== "rw") {
    errors.push(`${file}: section.section is "${input.section.section}", expected math or rw`);
  }
  if (input.questions.length === 0) {
    errors.push(`${file}: no questions - an empty file must be deleted, not imported`);
    return;
  }

  const positions = new Set<number>();
  for (const q of input.questions) {
    // POSITIONS. A duplicate silently overwrites the earlier question on import,
    // because the row id is built from the position.
    if (positions.has(q.position)) errors.push(`${where(q)}: duplicate position`);
    positions.add(q.position);

    if (!q.stem_html && q.stem_html !== "") errors.push(`${where(q)}: stem_html missing`);

    // THE ANSWER KEY MUST POINT AT SOMETHING THAT EXISTS. This is the check that
    // matters most: a transcriber reading the grid one row out produces a file
    // where every field looks right and the answer is silently for the question
    // above. When the answer is a letter and the choices are lettered, that
    // mistake becomes visible only if it lands outside A-D - so this also
    // insists the letter is one of THIS question's labels.
    if (!q.correct_answer || !String(q.correct_answer).trim()) {
      errors.push(`${where(q)}: correct_answer is empty`);
    } else if (q.choices) {
      const labels = q.choices.map((c) => c.label);
      if (!labels.includes(q.correct_answer.trim())) {
        errors.push(
          `${where(q)}: correct_answer "${q.correct_answer}" is not one of [${labels.join(", ")}]`
        );
      }
    }

    if (q.choices) {
      // FOUR CHOICES, A TO D. The source contains a confirmed fake fifth choice;
      // this is the check that catches it and anything like it.
      if (q.choices.length !== 4) {
        errors.push(`${where(q)}: ${q.choices.length} choices, expected exactly 4`);
      }
      const labels = q.choices.map((c) => c.label);
      const expected = ["A", "B", "C", "D"];
      if (q.choices.length === 4 && labels.join("") !== expected.join("")) {
        errors.push(`${where(q)}: choice labels are [${labels.join(", ")}], expected A B C D`);
      }
      for (const c of q.choices) {
        if (!text(c.html)) errors.push(`${where(q)}: choice ${c.label} is empty`);
      }
      // TWO CHOICES THAT ARE THE SAME CHOICE. A transcriber who copies a line
      // twice leaves the student two identical options, one of which is
      // silently wrong.
      //
      // Compared on the MARKUP rather than on the stripped text, and that is
      // not fussiness. 2017-01-usa-math-021 offers 2c and 2/c - different
      // numbers, different answers - but both strip to "2 c", because in
      // MathML the whole distinction lives in <mrow> versus <mfrac> and none
      // of it lives in the characters. Stripping the tags throws the
      // expression away and keeps the digits, which reported five correct
      // maths questions as duplicates. Markup keeps the structure and still
      // catches the real defect, because a line copied twice is copied whole.
      const signature = (html: string) => html.replace(/\s+/g, " ").trim().toLowerCase();
      const seen = new Set(q.choices.map((c) => signature(c.html)));
      if (seen.size !== q.choices.length) {
        errors.push(`${where(q)}: two choices are identical - one of them is a transcription slip`);
      }
    }

    // AN EXPLANATION THAT IS ONLY A POINTER IS NOT AN EXPLANATION. The bank
    // already contains two of these ("Select C, detailed in the fourth
    // question"), and a student who opens it has been let down at the exact
    // moment they asked for help.
    const rationale = text(q.rationale_html ?? "");
    if (!rationale) {
      errors.push(`${where(q)}: rationale is empty`);
    } else if (/^(select|choose)\s+[a-d]\b[^.]{0,40}(detailed|see|question)/i.test(rationale)) {
      errors.push(`${where(q)}: rationale is only a pointer to another question`);
    } else if (rationale.length < 40) {
      warnings.push(`${where(q)}: rationale is only ${rationale.length} characters`);
    }

    // VANDALISM AND STRAY IMAGE DATA.
    const blob = [q.stem_html, q.rationale_html, q.stimulus_html ?? "", ...(q.choices ?? []).map((c) => c.html)].join(" ");
    if (DATA_URI_RE.test(blob)) errors.push(`${where(q)}: base64 image data - images belong in Storage`);
    for (const spam of [/t\.me\//i, /@\w+uz\b/i, /https?:\/\/(?!upload|oppisobic)/i]) {
      if (spam.test(blob)) warnings.push(`${where(q)}: possible injected spam or link in the source`);
    }
  }

  // WRITING AND LANGUAGE: THE QUESTION NUMBER MUST BE MARKED IN THE PASSAGE.
  //
  // A Writing question asks what should replace a specific run of words. If the
  // passage does not carry <span class="q-num">7</span> at that spot, question 7
  // is unanswerable - "A) NO CHANGE" refers to nothing on the screen - and
  // nothing else in this file would notice, because every field is present and
  // well formed.
  const isWriting = /-writing-/.test(input.section.id);
  if (isWriting) {
    const stimuli = new Set(input.questions.map((q) => q.stimulus_html ?? ""));
    if (stimuli.size > 1) {
      errors.push(
        `${input.section.id}: the passage differs between questions - the renderer shows one passage for the set, so they must be identical`
      );
    }
    const passage = input.questions[0]?.stimulus_html ?? "";
    if (!passage) {
      errors.push(`${input.section.id}: a Writing set has no passage`);
    } else {
      for (const q of input.questions) {
        const marker = new RegExp(`<span class="q-num">\\s*${q.position}\\s*</span>`);
        if (!marker.test(passage)) {
          errors.push(`${where(q)}: question ${q.position} is not marked in the passage`);
        }
      }

      // THE PASSAGE ITSELF CAN BE SHORT, AND NOTHING ABOVE WOULD NOTICE.
      //
      // Every check so far asks whether the QUESTIONS line up with the passage,
      // so a passage whose last paragraph never made it out of the PDF passes
      // all of them: the questions that survive still point at marks that do
      // exist, and the missing text is invisible from the questions' side.
      // Catching it needs a fact from outside the file. The paper SAT's Writing
      // and Language test is 44 questions in four passages of eleven, so
      // passage 3 marks 23-33 and nothing else - which is true of fifteen of
      // the sixteen transcribed passages and was how the sixteenth was caught
      // marking only 34-42. A student reading that one gets a passage that
      // stops mid-argument, with the last two questions simply absent and
      // nothing on the screen to say anything was lost.
      const passageIndex = Number(
        /-p(\d+)\.json$/.exec(file)?.[1] ?? /-p(\d+)$/.exec(input.section.id)?.[1] ?? NaN
      );
      if (Number.isFinite(passageIndex) && passageIndex >= 1 && passageIndex <= 4) {
        const first = 11 * (passageIndex - 1) + 1;
        const expected = Array.from({ length: 11 }, (_, i) => first + i);
        const marks = [...passage.matchAll(/<span class="q-num">\s*(\d+)\s*<\/span>/g)].map((m) =>
          Number(m[1])
        );
        const absent = expected.filter((n) => !marks.includes(n));
        if (absent.length > 0) {
          errors.push(
            `${input.section.id}: the passage never marks ${absent.join(", ")}. Passage ${passageIndex} ` +
              `carries questions ${first}-${first + 10}, so the text holding those marks is missing ` +
              `from the transcription - recover it from the source PDF rather than dropping the questions`
          );
        }
      }
    }
  }
}

function main(): void {
  const files = readdirSync(DATA_DIR).filter((f) => f.endsWith(".json") && f !== "paper-sat-files-toc.json");
  let checked = 0;
  let questions = 0;

  for (const file of files) {
    let input: SittingFile;
    try {
      input = JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf-8")) as SittingFile;
    } catch (e) {
      errors.push(`${file}: is not valid JSON (${(e as Error).message})`);
      continue;
    }
    if (!input.paper || !input.section || !Array.isArray(input.questions)) continue; // not a sitting file
    checked += 1;
    questions += input.questions.length;
    checkFile(file, input);
  }

  console.log(`\nChecked ${checked} sitting file(s), ${questions} question(s).`);
  if (warnings.length > 0) {
    console.log(`\n${warnings.length} warning(s) - worth a look, not a blocker:`);
    for (const w of warnings.slice(0, 40)) console.log(`  ${w}`);
    if (warnings.length > 40) console.log(`  ... and ${warnings.length - 40} more`);
  }
  if (errors.length > 0) {
    console.log(`\n${errors.length} ERROR(S) - DO NOT IMPORT:`);
    for (const e of errors.slice(0, 60)) console.log(`  ${e}`);
    if (errors.length > 60) console.log(`  ... and ${errors.length - 60} more`);
    console.log("\n=== VERIFY-PAPER-DATA: FAILED ===");
    process.exit(1);
  }
  console.log("\n=== VERIFY-PAPER-DATA: PASSED === Every file is safe to import.");
}

main();

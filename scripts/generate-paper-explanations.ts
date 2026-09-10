// WRITES SAT TOP'S OWN EXPLANATIONS FOR PAST-PAPER QUESTIONS THAT NEED ONE.
//
// Usage - note the conditions flag, which is not optional:
//
//   node --conditions=react-server --import tsx scripts/generate-paper-explanations.ts
//
//   --limit N        stop after N questions (default 5)
//   --section ID     only this section, e.g. 2018-10-usa-writing-p3
//   --subject NAME   reading | writing | math
//   --show N         print N candidates in full (default 3)
//   --per-minute N   upstream calls per minute (default 3 - see the pacing note)
//   --notes-only     write only the cross-reference notes; call no model at all
//   --write          actually store the rows. WITHOUT THIS NOTHING IS WRITTEN.
//
// src/lib/groq.ts opens with `import "server-only"`, which resolves to a module
// that throws unless the react-server condition is set. That is the guard
// keeping the Groq key out of the browser bundle and it is working as intended;
// the flag is how a script stands on the server side of it.
//
// ---------------------------------------------------------------------------
// WHAT THIS CAN AND CANNOT DO, which is a property of the schema and not of my
// care in writing it.
//
// It writes to exactly one table: public.past_paper_explanations. The source
// paper's own explanation lives in a different table, in a column this file
// never names. There is no --force, no --overwrite and no update path to it.
// The owner's rule - do NOT alter the source paper's explanation content - is
// therefore not something this script promises. It is something it cannot do.
//
// Every row it writes carries, as data:
//   provenance  sat_top_ai_draft or sat_top_editor - and the table's check
//               constraint accepts nothing else, so no row here can ever claim
//               to be the source paper's.
//   model       the model that drafted it, or null when no model was involved.
//   generator   this file and its version.
//   source_explanation_sha  a digest of the source text it was written to sit
//               under, so a re-transcription makes every stale row findable.
//
// IDEMPOTENT. A question that already has a row is skipped, always. Re-running
// after an interrupted run costs nothing and changes nothing.
//
// IT NEVER TOUCHES A QUESTION THAT ALREADY HAS A GOOD EXPLANATION.
// needsSatTopExplanation (src/lib/paper-explanations.ts) is the only judge:
// a source explanation that reaches 40 words, is not machine-garbled, and that
// parseRationale can already cut into a card per option is left completely
// alone. Every one of those tests is measured against the live bank, not
// guessed - the note beside each one says what it was measured against.
//
// ---------------------------------------------------------------------------
// PACING, AND WHY IT IS NOT THE STUDENT BUDGET.
//
// consumeAiBudget in src/lib/ai-budget.ts counts a STUDENT's taps against
// ai_explain_requests. A backfill has no student, and charging one would take
// real allowance away from whoever is revising tonight. So this paces itself
// instead, against the number that is actually physical: Groq's free tier
// allows 6,000 tokens a minute account-wide (recorded in src/lib/groq.ts).
//
// A call here sends a passage of up to 6,000 characters plus the question, the
// options and the source explanation - about 1,700 tokens in - and takes back
// up to 700. Call it 2,400 for a long Reading passage, so three calls a minute
// fits inside 6,000 with room to spare. That is the default, and it means a
// full backfill of ~400 questions takes a couple of hours. Run it when nobody
// is revising; a 429 here would also be a 429 for a student mid-question.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import { groqChat } from "@/lib/groq";
import { parseRationale } from "@/lib/rationale-parse";
import {
  bookletOffsets,
  crossReferenceNoteHtml,
  namesEveryOption,
  needsSatTopExplanation,
  plainText,
  resolveCrossReferences,
  validateSatTopExplanation,
  type BookletSection,
  type SatTopExplanation,
} from "@/lib/paper-explanations";

const GENERATOR = "scripts/generate-paper-explanations.ts@1";

// The whole passage where it fits. A truncated Reading passage is how a model
// ends up writing confidently about the half it was not shown, and every
// quotation it makes then fails verification anyway - so the cap is generous
// and the window below is the exception, not the rule.
const MAX_PASSAGE_CHARS = 6000;

type Row = {
  id: string;
  section_id: string;
  position: number;
  stem_html: string | null;
  choices: { label: string; html: string }[] | null;
  correct_answer: string | null;
  rationale_html: string | null;
  stimulus_html: string | null;
};

type Section = {
  id: string;
  past_paper_id: string;
  subject: string;
  source_page_start: number;
};

// ------------------------------------------------------------------ options

/** How many times a TRANSIENT model failure is retried before the question is left for the next run. */
const MODEL_RETRIES = 4;

/**
 * True when the draft failed for a reason that has nothing to do with the draft.
 *
 * Matched on the problem text rather than on a status code because
 * draftWithModel already flattens the upstream outcome into a sentence. Kept
 * deliberately narrow: every other refusal - a line citation, a summary under
 * the length floor, a quotation that is not in the passage - is a guard doing
 * its job, and asking again would just be rolling the dice until one slips
 * past.
 */
function isTransientFailure(candidate: { problems: string[] }): boolean {
  const first = candidate.problems[0] ?? "";
  return /rate_limited|upstream|network|timed out|did not answer/i.test(first);
}

const argv = process.argv.slice(2);
const flag = (name: string): boolean => argv.includes(name);
const value = (name: string, fallback: string): string => {
  const at = argv.indexOf(name);
  return at > -1 && argv[at + 1] ? argv[at + 1] : fallback;
};

const options = {
  limit: Number(value("--limit", "5")),
  section: value("--section", ""),
  subject: value("--subject", ""),
  show: Number(value("--show", "3")),
  perMinute: Number(value("--per-minute", "3")),
  notesOnly: flag("--notes-only"),
  write: flag("--write"),
};

// ------------------------------------------------------------------ reading

function supabaseClient() {
  // Loaded here rather than at module scope, the same way
  // scripts/verify-past-papers.ts does it, so importing this file reads no
  // secrets and opens no connection.
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }
  return createClient(url, key);
}

const supabase = supabaseClient();

async function fetchQuestions(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("past_paper_questions")
      .select("id, section_id, position, stem_html, choices, correct_answer, rationale_html, stimulus_html")
      .range(from, from + 999)
      .order("id");
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  return rows;
}

async function fetchSections(): Promise<Section[]> {
  const { data, error } = await supabase
    .from("past_paper_sections")
    .select("id, past_paper_id, subject, source_page_start");
  if (error) throw error;
  return (data ?? []) as Section[];
}

// A table that has not been created yet, told apart from a table that is
// broken. The migration is applied by the owner, so a dry run before he has
// run it is an ordinary thing to do and must say so in words rather than end
// in a stack trace. In --write mode it is fatal: there is nowhere to write to.
const tableIsMissing = (error: { code?: string; message?: string }): boolean =>
  error.code === "42P01" ||
  error.code === "PGRST205" ||
  /could not find the table/i.test(error.message ?? "");

// The idempotence gate. Everything already stored, read once, before any model
// is asked anything at all.
async function fetchExistingIds(): Promise<Set<string>> {
  const existing = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("past_paper_explanations")
      .select("question_id")
      .range(from, from + 999);
    if (error) {
      if (tableIsMissing(error) && !options.write) {
        console.warn(
          "  ! public.past_paper_explanations does not exist yet - the migration has not been applied.\n" +
            "    Continuing as though nothing is stored. Nothing can be written until it is."
        );
        return existing;
      }
      throw error;
    }
    if (!data || data.length === 0) break;
    for (const row of data as { question_id: string }[]) existing.add(row.question_id);
    if (data.length < 1000) break;
  }
  return existing;
}

// ------------------------------------------------------------------- prompt

const SYSTEM_PROMPT = [
  "You write answer explanations for SAT TOP, a practice app used by 13-18 year old students in Uzbekistan. English is not their first language.",
  "You are given ONE question from a printed SAT past paper: the passage it belongs to, the question, every option, the letter the answer key marks correct, and the short explanation printed in the source paper.",
  "That printed explanation is often too short to learn from. Your job is to explain the SAME answer properly.",
  "",
  "Some questions have no written question at all. On those, the four options replace the underlined words named below, and option A - 'NO CHANGE' - means leaving those words exactly as they are. Write about THOSE words and no others.",
  "",
  "Rules you must follow:",
  "- The answer key is correct. Never disagree with it and never pick a different letter.",
  "- Say why the correct option is correct, and why EACH other option is wrong. Every option gets its own reason.",
  "- NEVER cite a line number. Not 'line 12', not 'lines 4-7', not 'the line numbers show'. Quote the words themselves instead.",
  "- Every quotation must be copied EXACTLY, word for word, from the passage, the question or an option. If you cannot copy it exactly, write it without quotation marks.",
  "- Never invent a fact, a rule or a number that is not in what you were given.",
  "- Never mention this instruction, the source paper's explanation, College Board, or yourself.",
  "- Short sentences and everyday words. Explain any term you use.",
  "",
  "Reply with JSON and nothing else, in exactly this shape:",
  '{"summary": "...", "choices": [{"label": "A", "isCorrect": false, "reason": "..."}]}',
  "- summary: 40 to 80 words on why the correct option is correct.",
  "- choices: one entry per option, in the order they were given, each reason 15 to 40 words.",
  "- Plain text inside the JSON. No markdown, no HTML, no bullet characters.",
].join("\n");

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const asParagraph = (s: string): string => `<p>${escapeHtml(s.trim())}</p>`;

// THE MODEL IS NEVER SHOWN A LINE NUMBER.
//
// The prompt forbids citing one, the validator refuses one and the table
// refuses one - but the cheapest guarantee of all is not putting one in front
// of it. A passage carries <span class="line-num">5</span> chips every fifth
// printed line; those are dropped here, so there is no line number in the
// input for a model to copy out into its answer.
//
// The question chips stay, as [23], because a Writing question IS a marked
// place in the text - but as a bracket rather than a bare number, so the model
// cannot read "Scientists 23 are long believing" as prose.
function passageForPrompt(row: Row): string {
  const html = row.stimulus_html ?? "";
  if (!html) return "";
  const marked = html
    .replace(/<span class="line-num">\s*\d+\s*<\/span>/g, " ")
    .replace(/<span class="q-num">\s*(\d+)\s*<\/span>/g, " [$1] ");
  if (marked.length <= MAX_PASSAGE_CHARS) return plainText(marked);
  const centre = Math.max(0, marked.indexOf(` [${row.position}] `));
  const half = Math.floor(MAX_PASSAGE_CHARS / 2);
  return plainText(marked.slice(Math.max(0, centre - half), centre + half));
}

// WHICH WORDS THIS QUESTION IS ACTUALLY ABOUT.
//
// 101 of the transcribed Writing questions have no stem at all, which is
// faithful: on the printed test the question IS the underlined phrase and the
// four options replace it. Without this line the model was handed a passage
// with eleven numbered places in it and no way to tell which one it had been
// asked about - and the first dry run proved it, answering question 25 (the
// word "trait") with a paragraph about a colon belonging to question 26.
function underlinedRunFor(row: Row): string {
  const html = row.stimulus_html ?? "";
  const pattern = new RegExp(
    `<span class="q-num">\\s*${row.position}\\s*</span>\\s*<u>([\\s\\S]*?)</u>`
  );
  const found = html.match(pattern);
  return found ? plainText(found[1]) : "";
}

function userPrompt(row: Row): string {
  const passage = passageForPrompt(row);
  const stem = plainText(row.stem_html ?? "");
  const underlined = underlinedRunFor(row);
  const marked = (row.stimulus_html ?? "").includes(`class="q-num">${row.position}<`);
  const parts = [
    passage ? `PASSAGE:\n${passage}` : "",
    underlined
      ? `THE UNDERLINED WORDS THIS QUESTION ASKS ABOUT: "${underlined}"`
      : marked
        ? `THIS QUESTION IS ABOUT THE PLACE MARKED [${row.position}] IN THE PASSAGE.`
        : "",
    stem ? `QUESTION:\n${stem}` : "",
    row.choices
      ? `OPTIONS:\n${row.choices.map((c) => `${c.label}. ${plainText(c.html)}`).join("\n")}`
      : "OPTIONS:\n(none - the student types the answer)",
    `THE ANSWER KEY SAYS: ${row.correct_answer ?? "?"}`,
    `THE SOURCE PAPER'S EXPLANATION:\n${plainText(row.rationale_html ?? "")}`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

type ModelReply = {
  summary?: unknown;
  choices?: unknown;
};

// Models sometimes wrap JSON in a fence even when told not to. Everything else
// is a parse failure, reported and skipped - never patched up.
function parseModelReply(text: string): ModelReply | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1)) as ModelReply;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------- work

type Candidate = {
  row: Row;
  explanation: SatTopExplanation;
  model: string | null;
  problems: string[];
};

const sourcesFor = (row: Row): string[] => [
  row.stimulus_html ?? "",
  row.stem_html ?? "",
  ...(row.choices?.map((c) => c.html) ?? []),
];

const shaOf = (html: string | null): string =>
  createHash("sha256").update((html ?? "").replace(/\r\n/g, "\n")).digest("hex").slice(0, 32);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function draftWithModel(row: Row, crossReferenceHtml: string | null): Promise<Candidate> {
  const empty: SatTopExplanation = {
    questionId: row.id,
    provenance: "sat_top_ai_draft",
    summaryHtml: "",
    choices: [],
    crossReferenceHtml,
  };

  const result = await groqChat({ system: SYSTEM_PROMPT, user: userPrompt(row) });
  if (!result.ok) {
    return { row, explanation: empty, model: null, problems: [`the model did not answer (${result.reason})`] };
  }

  const reply = parseModelReply(result.text);
  if (!reply) {
    return { row, explanation: empty, model: result.model, problems: ["the model's reply was not JSON"] };
  }

  const summary = typeof reply.summary === "string" ? reply.summary : "";
  const rawChoices = Array.isArray(reply.choices) ? reply.choices : [];
  const choices = rawChoices
    .filter((c): c is { label: string; isCorrect: unknown; reason: unknown } =>
      Boolean(c) && typeof (c as { label?: unknown }).label === "string"
    )
    .map((c) => ({
      label: String(c.label).trim().toUpperCase(),
      isCorrect: c.isCorrect === true,
      reasonHtml: asParagraph(typeof c.reason === "string" ? c.reason : ""),
    }));

  const explanation: SatTopExplanation = {
    questionId: row.id,
    provenance: "sat_top_ai_draft",
    summaryHtml: summary ? asParagraph(summary) : "",
    choices,
    crossReferenceHtml,
  };

  const problems = validateSatTopExplanation(explanation, {
    correctAnswer: row.correct_answer ?? "",
    choiceLabels: row.choices?.map((c) => c.label) ?? [],
    sources: sourcesFor(row),
  });

  return { row, explanation, model: result.model, problems };
}

// ------------------------------------------------------------------- main

async function main() {
  const [questions, sections, existing] = await Promise.all([
    fetchQuestions(),
    fetchSections(),
    fetchExistingIds(),
  ]);

  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const positionsBySection = new Map<string, number[]>();
  for (const q of questions) {
    positionsBySection.set(q.section_id, [...(positionsBySection.get(q.section_id) ?? []), q.position]);
  }

  // The printed booklet's numbering, one subject of one paper at a time. A
  // Reading Test numbers all 52 of its questions in one run across five
  // passages; this app numbers each passage from 1.
  const offsets = new Map<string, number>();
  const groups = new Map<string, BookletSection[]>();
  for (const s of sections) {
    const positions = positionsBySection.get(s.id);
    if (!positions || positions.length === 0) continue;
    const key = `${s.past_paper_id}|${s.subject}`;
    groups.set(key, [
      ...(groups.get(key) ?? []),
      { id: s.id, sourcePageStart: s.source_page_start, positions },
    ]);
  }
  for (const group of groups.values()) {
    for (const [id, offset] of bookletOffsets(group)) offsets.set(id, offset);
  }

  let alreadyStored = 0;
  let alreadyGood = 0;
  let unresolvedRefs = 0;
  let alreadyNamesEveryOption = 0;
  const notesOnlyWork: Candidate[] = [];
  // The note travels WITH the row. It used to be computed here and then
  // dropped on the floor for any question that also needed a draft - which is
  // every one of the fourteen, because a rationale short enough to point at
  // another question is short enough to need rewriting too.
  const modelWork: { row: Row; crossReferenceHtml: string | null }[] = [];

  for (const row of questions) {
    const section = sectionById.get(row.section_id);
    if (!section) continue;
    if (options.section && row.section_id !== options.section) continue;
    if (options.subject && section.subject !== options.subject) continue;

    if (existing.has(row.id)) {
      alreadyStored += 1;
      continue;
    }

    const { resolved, unresolved } = resolveCrossReferences({
      rationaleHtml: row.rationale_html ?? "",
      offset: offsets.get(row.section_id) ?? 0,
      positionsOnScreen: positionsBySection.get(row.section_id) ?? [],
    });
    if (unresolved.length > 0) {
      // A number nothing can resolve is REPORTED, never guessed at. A wrong
      // pointer is worse than the dangling one it replaced.
      unresolvedRefs += 1;
      console.warn(
        `  ? ${row.id} names question ${unresolved.join(", ")} and nothing on that screen answers to it`
      );
    }
    const crossReferenceHtml = crossReferenceNoteHtml(resolved);

    const parsed = parseRationale({
      rationaleHtml: row.rationale_html ?? "",
      correctAnswer: row.correct_answer ?? "",
      choiceLabels: row.choices?.map((c) => c.label) ?? [],
      stemHtml: row.stem_html ?? "",
    });
    const needs = needsSatTopExplanation({
      rationaleHtml: row.rationale_html ?? "",
      perChoiceSegmented: parsed.parsed && parsed.choices.length > 0,
    });

    if (!needs && !crossReferenceHtml) {
      alreadyGood += 1;
      continue;
    }

    if (!needs || options.notesOnly) {
      if (!crossReferenceHtml) continue;
      // No model involved: this row is arithmetic over the paper's own
      // numbering, so it says so.
      const explanation: SatTopExplanation = {
        questionId: row.id,
        provenance: "sat_top_editor",
        summaryHtml: "",
        choices: [],
        crossReferenceHtml,
      };
      notesOnlyWork.push({
        row,
        explanation,
        model: null,
        problems: validateSatTopExplanation(explanation, {
          correctAnswer: row.correct_answer ?? "",
          choiceLabels: row.choices?.map((c) => c.label) ?? [],
          sources: sourcesFor(row),
        }),
      });
      continue;
    }

    if (namesEveryOption(row.rationale_html ?? "", row.choices?.map((c) => c.label) ?? [])) {
      alreadyNamesEveryOption += 1;
    }
    modelWork.push({ row, crossReferenceHtml });
  }

  console.log(`Past-paper questions considered: ${questions.length}`);
  console.log(`  already have a SAT TOP row (skipped, idempotent): ${alreadyStored}`);
  console.log(`  source explanation is already good enough (untouched): ${alreadyGood}`);
  const withNotes = notesOnlyWork.length + modelWork.filter((w) => w.crossReferenceHtml).length;
  console.log(`  cross references to translate into the number on screen: ${withNotes}`);
  console.log(`    of those, needing no model at all: ${notesOnlyWork.length}`);
  console.log(`  questions wanting a SAT TOP explanation: ${modelWork.length}`);
  if (alreadyNamesEveryOption > 0) {
    console.log(
      `    of those, ${alreadyNamesEveryOption} ALREADY give a reason per option in the source`
    );
    console.log("    paper's own words, and the student never sees them: CHOICE_MARKER in");
    console.log('    src/lib/rationale-parse.ts does not accept "Choice A is wrong". Widening');
    console.log("    that regex shows those for free, with no model call. Do that one first.");
  }
  if (unresolvedRefs > 0) console.log(`  cross references nothing could resolve, left alone: ${unresolvedRefs}`);

  const candidates: Candidate[] = [];
  const crossRefBudget = Math.min(notesOnlyWork.length, options.limit);
  candidates.push(...notesOnlyWork.slice(0, crossRefBudget));

  const modelBudget = Math.max(0, options.limit - candidates.length);
  const chosen = options.notesOnly ? [] : modelWork.slice(0, modelBudget);
  if (chosen.length > 0) {
    const gap = Math.ceil(60_000 / Math.max(1, options.perMinute));
    console.log(`\nAsking the model about ${chosen.length}, one every ${Math.round(gap / 1000)}s.`);
    for (let i = 0; i < chosen.length; i++) {
      if (i > 0) await wait(gap);
      let candidate = await draftWithModel(chosen[i].row, chosen[i].crossReferenceHtml);

      // A RATE LIMIT IS NOT A REFUSAL, AND THE DIFFERENCE MATTERS.
      //
      // Two runs on 2026-09-10 lost 169 questions to 429s and a stretch of
      // upstream 403s - not because anything was wrong with the question or
      // the draft, but because the connection from this machine was having a
      // bad hour. Without a retry each of those is a question permanently
      // skipped for the run, and the log reads exactly like a quality refusal.
      //
      // Only TRANSIENT failures come back here. A draft refused for citing a
      // line number, or for being too short, is a real refusal and must stay
      // refused however many times it is asked - retrying those would be
      // asking the model to keep rolling until it slips past a guard.
      for (let attempt = 1; attempt <= MODEL_RETRIES && isTransientFailure(candidate); attempt++) {
        // Exponential, with jitter, capped: a fleet of retries all waking on
        // the same second is how a rate limit becomes a rate limit again.
        const backoff = Math.min(90_000, gap * 2 ** attempt) * (0.75 + Math.random() * 0.5);
        console.log(
          `    ${chosen[i].row.id}: ${candidate.problems[0]} - waiting ${Math.round(backoff / 1000)}s, ` +
            `try ${attempt} of ${MODEL_RETRIES}`
        );
        await wait(backoff);
        candidate = await draftWithModel(chosen[i].row, chosen[i].crossReferenceHtml);
      }

      candidates.push(candidate);
      const state = candidate.problems.length === 0 ? "ok" : `REFUSED: ${candidate.problems[0]}`;
      console.log(`  ${i + 1}/${chosen.length} ${chosen[i].row.id} ${state}`);
    }
  }

  const good = candidates.filter((c) => c.problems.length === 0);
  const refused = candidates.filter((c) => c.problems.length > 0);

  console.log(`\nUsable: ${good.length}   Refused: ${refused.length}`);
  for (const bad of refused) {
    console.log(`  ${bad.row.id}`);
    for (const problem of bad.problems) console.log(`      - ${problem}`);
  }

  for (const candidate of good.slice(0, options.show)) {
    console.log(`\n--- ${candidate.row.id} (${candidate.explanation.provenance}${candidate.model ? `, ${candidate.model}` : ""})`);
    console.log(`    key: ${candidate.row.correct_answer}`);
    console.log(`    source paper says: ${plainText(candidate.row.rationale_html ?? "")}`);
    if (candidate.explanation.crossReferenceHtml) {
      console.log(`    SAT TOP note: ${plainText(candidate.explanation.crossReferenceHtml)}`);
    }
    if (candidate.explanation.summaryHtml) {
      console.log(`    SAT TOP says: ${plainText(candidate.explanation.summaryHtml)}`);
    }
    for (const choice of candidate.explanation.choices) {
      console.log(`      ${choice.label} ${choice.isCorrect ? "correct" : "incorrect"}: ${plainText(choice.reasonHtml)}`);
    }
  }

  if (!options.write) {
    console.log(
      `\nThis was a dry run and nothing was written. Add --write to store the ${good.length} usable row(s).`
    );
    return;
  }

  if (good.length === 0) {
    console.log("\nNothing usable to write.");
    return;
  }

  const rows = good.map((candidate) => ({
    question_id: candidate.row.id,
    provenance: candidate.explanation.provenance,
    summary_html: candidate.explanation.summaryHtml,
    choices: candidate.explanation.choices,
    cross_reference_html: candidate.explanation.crossReferenceHtml,
    model: candidate.model,
    generator: GENERATOR,
    source_explanation_sha: shaOf(candidate.row.rationale_html),
    updated_at: new Date().toISOString(),
  }));

  // The one and only write in this file, and it is to SAT TOP's own table.
  const { error } = await supabase
    .from("past_paper_explanations")
    .upsert(rows, { onConflict: "question_id" });
  if (error) throw error;
  console.log(`\nStored ${rows.length} SAT TOP explanation(s).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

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
//   --batch N        questions per request (default 10 - see the batching note)
//   --tpm N          tokens a minute to assume until the API says otherwise (default 8000)
//   --max-wait N     seconds; a wait longer than this means the request is too big
//                    for the window, so it is split instead of slept on (default 120)
//   --sample FILE    write every draft this run produced to FILE as JSON, and read it
//   --notes-only     write only the cross-reference notes; call no model at all
//   --write          actually store the rows. WITHOUT THIS NOTHING IS WRITTEN.
//
// ---------------------------------------------------------------------------
// WHY THIS SENDS ONE REQUEST PER PASSAGE, AND NOT ONE PER QUESTION.
//
// Measured on 2026-09-11, mid-failure: 999 of the account's 1,000 requests a
// minute were still unused while the run was being told 429 over and over.
// The ceiling that was actually being hit is TOKENS a minute, not requests.
//
// The old shape sent the WHOLE passage with every single question. A Reading
// passage is shared by about ten questions, so the same passage was paid for
// ten times, and two long questions could spend a whole minute's budget
// between them. Three runs that day stored 130 explanations out of ~397 and
// burned hours on rate limits.
//
// So the unit of work is now a PASSAGE: one request carries the passage once
// and every outstanding question about it, numbered. The passage is the
// expensive half of the prompt and it is now paid for once instead of ten
// times. What cannot be shared is the ANSWER - each question still needs its
// own summary and its own reason per option - so the remaining floor is the
// output, and the run prints both numbers at the end rather than claiming a
// saving nobody measured.
//
// ---------------------------------------------------------------------------
// THE RISK BATCHING INTRODUCES, AND THE FIVE THINGS THAT CATCH IT.
//
// A model holding one passage and ten questions will sometimes explain
// question 4 using question 5's answer, or drift into a summary of the passage
// that fits every question and answers none. That is CROSS-CONTAMINATION, and
// it is the one thing this change could have made worse. It cannot reach the
// database, because a stored draft has to survive all five of these:
//
//   1. IDENTITY. Every question is printed with its own id and its own number,
//      and the reply must carry BOTH back. A number that does not match its id
//      is refused.
//   2. THE KEY. The reply must repeat the letter the answer key gives for THAT
//      question. An answer that names another question's key is refused - and
//      the validator refuses it a second time, because the option it flags
//      correct must be the keyed one.
//   3. THE WORDS. Every question prints a FOCUS line - the exact words that
//      question is about - and every option prints its first three words. The
//      reply copies both back. If an answer copies back ANOTHER question's
//      words, it is refused and the refusal names the question it drifted onto.
//      Silence is not evidence: an answer that omits an echo is allowed
//      through to the validator, an answer that echoes the wrong one is not.
//   4. NO TWO ANSWERS MAY BE THE SAME. Two answers in one batch sharing a
//      summary is the signature of drift onto the passage. Both are refused.
//   5. THE VALIDATOR, UNCHANGED. validateSatTopExplanation in
//      src/lib/paper-explanations.ts still gates every row, per question, with
//      that question's OWN passage, stem and options as the only sources a
//      quotation may come from. So a sentence lifted from another question's
//      options fails as an unverifiable quotation, exactly as an invented one
//      would.
//
// AND ONE BAD ANSWER NEVER DISCARDS THE GOOD ONES. Refusal is per question:
// nine good drafts in a batch of ten are kept and stored, and only the tenth
// is left for the next run.
//
// ---------------------------------------------------------------------------
// THE FOUR QUESTIONS THIS DECLINES TO ANSWER AT ALL, and why each one was
// bought with a real fabrication in the dry run of 2026-09-11.
//
//   1. A PASSAGE THAT WOULD HAVE TO BE CUT. The cap used to be applied to the
//      HTML, and a line-number chip every fifth line roughly doubles that, so
//      three of four sampled passages were sliced to ~2,930 characters of ~4,400
//      and the model described the half it never saw. The cap is now on the
//      WORDS (MAX_PASSAGE_PLAIN_CHARS), which no passage in the bank reaches -
//      the longest is 5,142 - and one that did would have its questions refused
//      rather than drafted from a fragment.
//   2. A QUESTION ABOUT A PICTURE. "According to the graph" cannot be answered
//      from prose: a chart here is an <svg> whose text is the axis labels, and
//      a draft duly announced that "The bar aligns closely with the 17% tick".
//      figureRefusal declines those. A <table> is not refused - its cells are
//      text and really are in the input.
//   3. A LINE-REFERENCE OPTION NOTHING CAN RESOLVE. Where an option IS a
//      pointer - Lines 24-27 ("My father . . . children") - the sentence it
//      points at is found in the passage and printed beside it, inside the
//      window its own line numbers name. One that cannot be found refuses its
//      question instead of leaving the model to guess which sentence it meant.
//   4. AN ANSWER THAT ARGUES FOR ANOTHER LETTER. Even naming the right key,
//      a summary that concludes a different one is refused
//      (namesADifferentLetterAsCorrect).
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
// alone.
//
// ---------------------------------------------------------------------------
// PACING, AND WHY IT IS NOT THE STUDENT BUDGET.
//
// consumeAiBudget in src/lib/ai-budget.ts counts a STUDENT's taps against
// ai_explain_requests. A backfill has no student, and charging one would take
// real allowance away from whoever is revising tonight. So this paces itself
// against the numbers that are actually physical. THERE ARE TWO OF THEM, and
// only one was known when this rewrite started:
//
//   8,000 tokens a MINUTE  - shapes the pacing inside a run.
//   200,000 tokens a DAY, PER MODEL - decides how much a day can hold at all.
//
// The second is the one that stopped the earlier runs, and it is the reason
// the cost per question matters so much: at the old one-question-per-request
// price a day held about eighty questions. A model whose day is spent is
// skipped for the rest of the run and the chain moves to the next; when they
// are all spent the run STOPS and says so, rather than sleeping for hours.
//
// The per-minute budget it now READS instead of guessing. Every response carries
// x-ratelimit-remaining-tokens and x-ratelimit-reset-tokens; a 429 carries
// retry-after. The run waits on those, estimates a batch's cost before sending
// it, and splits a batch that cannot fit the window rather than dropping it.
// --tpm is only the assumption it starts with, before the first reply has told
// it the truth.
//
// WHY THIS FILE TALKS TO GROQ ITSELF INSTEAD OF CALLING src/lib/groq.ts.
// That module is the client for a STUDENT's single tap, and two of its
// decisions are right there and wrong here: it caps every answer at 700 output
// tokens (a batch of ten needs several thousand) and it throws the response
// headers away (they are the whole pacing signal). Changing it would change
// the path every student request takes, to serve a backfill. So the request
// below is this script's own - same key, same model chain, same
// reasoning_effort, larger ceiling, headers kept. IF THE MODEL CHAIN IN
// src/lib/groq.ts CHANGES, CHANGE MODEL_CANDIDATES BELOW TOO: it is the only
// thing duplicated between them.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

const GENERATOR = "scripts/generate-paper-explanations.ts@2";

// THE WHOLE PASSAGE, OR NO QUESTIONS ABOUT IT AT ALL.
//
// This cap used to be applied to the HTML, and that is the single defect that
// produced every invention in the dry run of 2026-09-11. A line-number chip
// every fifth printed line roughly DOUBLES a passage's markup without adding
// one word, so three of the four passages sampled were sliced to about 2,930
// characters of text out of ~4,400. The questions then asked about words the
// model had never seen, and it wrote confident descriptions of them anyway,
// reverse-engineered from the answer key it had been handed.
//
// So the cap is measured on the WORDS, after the markup is gone. Measured over
// the live bank on 2026-09-11, the longest passage in it is 5,143 plain
// characters (2017-05-usa-reading-p5) and the longest markup is 10,070 - so at
// this cap NOTHING in the bank is truncated, and the eight passages whose HTML
// crossed 6,000 are now sent whole.
//
// And if a passage ever does cross it, the questions about it are REFUSED
// rather than drafted from a fragment. See screenWork below.
export const MAX_PASSAGE_PLAIN_CHARS = 6000;

export type Row = {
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

/** How many times a TRANSIENT model failure is retried before the batch is left for the next run. */
const MODEL_RETRIES = 4;

/**
 * True when the draft failed for a reason that has nothing to do with the draft.
 *
 * Matched on the problem text rather than on a status code because the caller
 * already flattens the upstream outcome into a sentence. Kept deliberately
 * narrow: every other refusal - a line citation, a summary under the length
 * floor, a quotation that is not in the passage, an answer that names the
 * wrong question - is a guard doing its job, and asking again would just be
 * rolling the dice until one slips past.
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
  batch: Number(value("--batch", "10")),
  tpm: Number(value("--tpm", "8000")),
  maxWait: Number(value("--max-wait", "120")),
  sample: value("--sample", ""),
  notesOnly: flag("--notes-only"),
  write: flag("--write"),
};

// ------------------------------------------------------------------ reading

// Loaded on first use rather than at module scope, so importing this file
// (tests/paper-explanation-batching.test.ts does) reads no secrets, opens no
// connection and runs nothing.
let client: SupabaseClient | null = null;

function supabase(): SupabaseClient {
  if (client) return client;
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }
  client = createClient(url, key);
  return client;
}

async function fetchQuestions(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase()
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
  const { data, error } = await supabase()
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
    const { data, error } = await supabase()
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

const BATCH_SYSTEM_PROMPT = [
  "You write answer explanations for SAT TOP, a practice app used by 13-18 year old students in Uzbekistan. English is not their first language.",
  "You are given ONE passage from a printed SAT past paper and SEVERAL questions about that same passage. Each question is printed with its own number, its own id, its own options, the letter the answer key marks correct, and the short explanation printed in the source paper.",
  "Those printed explanations are often too short to learn from. Your job is to explain the SAME answers properly.",
  "",
  "ANSWER EVERY QUESTION SEPARATELY. The questions share a passage and nothing else.",
  "- Never use one question's answer, options or wording in another question's explanation.",
  "- Never write a general summary of the passage. Every answer must be about its own question and would make no sense under any other.",
  "- No two answers may say the same thing.",
  "",
  "Some questions have no written question at all. On those, the four options replace the underlined words named in the FOCUS line, and option A - 'NO CHANGE' - means leaving those words exactly as they are. Write about THOSE words and no others.",
  "",
  // THE PUNCTUATION HALF OF THE SAME PROBLEM. 2017-05-usa-writing-p1-010
  // underlines a colon and its draft called it a comma, twice, so it never
  // named the error the question tests. The mark is now printed three times
  // over - as characters, as a name, and inside its own sentence - and these
  // four lines are what the model is asked to do with it.
  "On those questions THE UNDERLINED WORDS line gives you those words character for character, THE PUNCTUATION IN THEM names the marks inside them, and under option A the same characters appear again. Read them one character at a time before you write anything.",
  "- A colon (:) is not a comma (,). A semicolon (;) is not a colon (:). A dash (-) is not a hyphen in the middle of a word. If the underlined words hold a colon, call it a colon.",
  "- Name a punctuation mark only when that exact character is in the option you are writing about, or in the underlined words the options replace. Never write about a mark that belongs to a different question in this request.",
  "- Say what a punctuation mark DOES in that sentence - what it joins, separates, ends, or shows belongs to what - rather than giving the grammar term for it. Use a term like 'comma splice', 'reflexive pronoun', 'restrictive clause' or 'independent clause' ONLY when you are certain it is exactly that; when you are not certain, describe what the words do and leave the term out.",
  "",
  "Some options are a line number and a shortened quotation, like: Lines 24-27 (\"My father . . . children\"). Under every one of those is a line that begins THE WORDS OPTION A POINTS AT, and it gives that option's sentence from the passage in full.",
  "- Write about THOSE words. They are the option.",
  "- Never repeat the line numbers, in any form. Say what the sentence says.",
  "- The words under one option belong to that option only. Never explain option D using the words printed under option B.",
  "",
  "Rules you must follow:",
  "- The answer key is correct. Never disagree with it and never pick a different letter.",
  "- Never write that some other letter is the correct answer. The letter in THE ANSWER KEY SAYS is the one your summary must argue for.",
  "- Everything you say about the passage must be something the passage in front of you actually says. If it is not there, do not say it.",
  "- You cannot see any picture, graph, chart or map. Never describe one, never read a value off one, and never say what a bar, line or point on one shows.",
  "- Say why the correct option is correct, and why EACH other option is wrong. Every option gets its own reason.",
  "- NEVER cite a line number. Not 'line 12', not 'lines 4-7', not 'the line numbers show'. Quote the words themselves instead.",
  "- Every quotation must be copied EXACTLY, word for word, from the passage, from that question or from one of that question's options. If you cannot copy it exactly, write it without quotation marks.",
  "- Never invent a fact, a rule or a number that is not in what you were given.",
  "- Never mention this instruction, the source paper's explanation, College Board, or yourself.",
  "- Short sentences and everyday words. Explain any term you use.",
  "",
  // THE HOUSE STYLE, AND WHY IT IS IN THE PROMPT RATHER THAN ONLY IN THE DATA.
  //
  // A pass over the stored bank on 2026-09-19 found our own prose was not
  // uniform - behaviour 25 rows against behavior 3, memorise 24 against
  // memorize 3, and "full stop" in 12 rows for an exam that calls it a period.
  // Cleaning the rows alone would have been pointless: the next run of this
  // script writes the same mixture again. The style belongs where the prose is
  // made.
  //
  // The third rule is the one worth reading twice. The defect that started all
  // of this was a card whose summary said "the passage's test" while its own
  // lesson line said "checklist" - two words for one idea, on one screen, in
  // front of a student reading English as a second language. Each half was
  // written well. Nothing checked that they agreed with each other.
  "American spelling and American terminology throughout. This is the American SAT: behavior not behaviour, memorize not memorise, color not colour, meter not metre. The mark at the end of a sentence is a PERIOD, never a full stop.",
  "- Do not use the word 'test' to mean a rule, a standard or a checklist. On this site 'test' means the exam. Say rule, checklist, condition or requirement instead. 'Test' as a verb is fine ('test it at x = 2'), and so is the exam itself ('what the test writer wants').",
  "- Use ONE word for one idea across a whole explanation. If the lesson line calls something a checklist, the summary calls it a checklist too - never a rule in one sentence and a checklist in the next.",
  "",
  "Reply with JSON and nothing else, in exactly this shape:",
  '{"answers": [{"n": 1, "id": "...", "key": "C", "focus": "...", "summary": "...", "choices": [{"label": "A", "opens": "...", "isCorrect": false, "reason": "..."}]}]}',
  "- answers: one entry per question you were given, in the order they were given.",
  '- "n": that question\'s number, exactly as printed above it.',
  '- "id": that question\'s id, copied exactly. This is how your answer is matched to the question.',
  '- "key": the letter THE ANSWER KEY SAYS for THAT question, copied exactly.',
  '- "focus": that question\'s FOCUS line, copied word for word.',
  // THE FLOORS ARE STATED IN THE UNIT THE GATE MEASURES.
  //
  // validateSatTopExplanation refuses a summary under 160 characters and a
  // reason under 40. Asked for "40 to 60 words", the model wrote forty short
  // words - seven of the ten refusals in the dry run of 2026-09-11 were
  // summaries of 102 to 157 characters, thrown away after they were paid for.
  // So the ask is now in characters as well, with headroom above the floor.
  "- summary: 50 to 70 words on why the correct option is correct, and NEVER shorter than 200 characters.",
  "- choices: one entry per option of THAT question, in the order they were given.",
  '- "opens": the first three words of that option, copied exactly.',
  "- reason: 15 to 30 words on why that option is right or wrong, and NEVER shorter than 60 characters.",
  "- Plain text inside the JSON. No markdown, no HTML, no bullet characters.",
].join("\n");

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const asParagraph = (s: string): string => `<p>${escapeHtml(s.trim())}</p>`;

// core.autocrlf=true, so anything read out of the working tree or out of a
// column that was imported from it can carry \r\n. Every comparison and every
// digest below is taken against \n.
const normaliseNewlines = (s: string): string => (s ?? "").replace(/\r\n/g, "\n");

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
//
// AND THE LINE NUMBERS ARE NOT THROWN AWAY, THEY ARE REMEMBERED. A "which
// choice provides the best evidence" question's options ARE line numbers, and
// resolving one to the sentence it points at needs to know where printed line
// 24 began. So the chips are read out of the passage into an index and dropped
// from the text in the same pass.
const LINE_MARK = "\u0001";

/** One character of the passage as the search sees it: case and typography folded away. */
function foldChar(character: string): string {
  if (/\s/.test(character)) return " ";
  if (/[‘’ʼ´`']/.test(character)) return "'";
  if (/[“”„"]/.test(character)) return '"';
  // The whole hyphen family, including U+2011, which a model types inside a
  // quotation where the passage has a plain one.
  if (/[‐‑‒–—―−-]/.test(character)) return "-";
  return character.toLowerCase();
}

/** The same folding for a needle: what an option's shortened quotation is looked for as. */
export function foldForSearch(text: string): string {
  let folded = "";
  for (const character of text ?? "") {
    const next = foldChar(character);
    if (next === " " && (folded.length === 0 || folded.endsWith(" "))) continue;
    // Stripping <em> leaves "Lincoln ," where the passage reads "Lincoln,", and
    // 22 of the 39 English passages carry an artefact like it. Closing that gap
    // on BOTH sides is a normalisation, not a loosening.
    if (/[,.;:!?]/.test(next) && folded.endsWith(" ")) folded = folded.slice(0, -1);
    folded += next;
  }
  return folded.trim();
}

export type PassageText = {
  /** The passage exactly as the model will read it. Never a fragment. */
  plain: string;
  /** True when it is longer than the cap. Then no question about it is asked at all. */
  tooLong: boolean;
  /** The same words, folded, so a shortened quotation can be found in them. */
  folded: string;
  /** An index into `folded` for every index into `plain`. */
  toPlain: number[];
  /** Printed line number to where that line begins in `folded`. */
  lineAt: Map<number, number>;
};

const passageCache = new Map<string, PassageText>();

export function passagePlainFor(row: Row): PassageText {
  const html = normaliseNewlines(row.stimulus_html ?? "");
  const cached = passageCache.get(html);
  if (cached) return cached;

  const marked = html
    .replace(/<span class="line-num">\s*(\d+)\s*<\/span>/g, `${LINE_MARK}$1${LINE_MARK}`)
    .replace(/<span class="q-num">\s*(\d+)\s*<\/span>/g, " [$1] ");
  const raw = plainText(marked);

  let plain = "";
  let folded = "";
  const toPlain: number[] = [];
  const lineAt = new Map<number, number>();

  for (let i = 0; i < raw.length; ) {
    if (raw[i] === LINE_MARK) {
      const closes = raw.indexOf(LINE_MARK, i + 1);
      const line = Number(raw.slice(i + 1, closes === -1 ? i + 1 : closes));
      if (Number.isFinite(line) && !lineAt.has(line)) lineAt.set(line, folded.length);
      i = closes === -1 ? raw.length : closes + 1;
      continue;
    }
    const character = raw[i];
    i += 1;
    const isSpace = /\s/.test(character);
    // A chip taken out from between two spaces must not leave two behind.
    if (isSpace && (plain.length === 0 || plain.endsWith(" "))) continue;
    plain += isSpace ? " " : character;
    const next = foldChar(character);
    if (/[,.;:!?]/.test(next) && folded.endsWith(" ")) {
      folded = folded.slice(0, -1);
      toPlain.pop();
    }
    folded += next;
    toPlain.push(plain.length - 1);
  }

  const passage: PassageText = {
    plain: plain.trim(),
    tooLong: plain.trim().length > MAX_PASSAGE_PLAIN_CHARS,
    folded,
    toPlain,
    lineAt,
  };
  passageCache.set(html, passage);
  return passage;
}

// WHICH WORDS THIS QUESTION IS ACTUALLY ABOUT.
//
// 101 of the transcribed Writing questions have no stem at all, which is
// faithful: on the printed test the question IS the underlined phrase and the
// four options replace it. Without this line the model was handed a passage
// with eleven numbered places in it and no way to tell which one it had been
// asked about - and the first dry run proved it, answering question 25 (the
// word "trait") with a paragraph about a colon belonging to question 26.
//
// AND THE PUNCTUATION IN THOSE WORDS IS THE WHOLE QUESTION, so it is never
// left to be inferred. 2017-05-usa-writing-p1-010 underlines
//
//     revenue: if sites of natural beauty
//
// and the draft of 2026-09-11 called that colon a comma, twice. The mark was
// in the prompt - inside a passage of two thousand characters, at a place the
// model had to find for itself. So the underlined characters are now printed
// beside the question in a line of their own, with the words either side of
// them, and option A's "NO CHANGE" is resolved to the same characters. There
// is nothing left to infer: the mark is either in front of the model in three
// places or the question is not asked.
export type UnderlinedMark = {
  /** The underlined characters exactly as printed. */
  span: string;
  /** The words immediately before them, so the mark is never read out of context. */
  before: string;
  /** And immediately after them. */
  after: string;
};

/** Enough either side to see the sentence the mark sits in, and no more. */
const MARK_CONTEXT_CHARS = 90;

/** The passage's number chips gone: they are furniture, and their digits are not words. */
const withoutChips = (html: string): string =>
  html.replace(/<span class="(?:line-num|q-num)">\s*\d+\s*<\/span>/g, " ");

export function underlinedMarkFor(row: Row): UnderlinedMark | null {
  const html = normaliseNewlines(row.stimulus_html ?? "");
  const pattern = new RegExp(
    `<span class="q-num">\\s*${row.position}\\s*</span>\\s*<u>([\\s\\S]*?)</u>`
  );
  const found = html.match(pattern);
  if (!found || found.index === undefined) return null;
  const span = plainText(withoutChips(found[1]));
  if (!span) return null;
  return {
    span,
    before: plainText(withoutChips(html.slice(0, found.index))).slice(-MARK_CONTEXT_CHARS),
    after: plainText(withoutChips(html.slice(found.index + found[0].length))).slice(0, MARK_CONTEXT_CHARS),
  };
}

function underlinedRunFor(row: Row): string {
  return underlinedMarkFor(row)?.span ?? "";
}

// THE ANCHOR THAT TELLS TWO QUESTIONS APART.
//
// One short line of the question's OWN words, printed above it and copied back
// in the reply. It is the underlined run where there is one, and the question's
// own opening otherwise. Long enough to be distinctive, short enough that
// copying it back costs about twenty tokens.
const FOCUS_CHARS = 90;

function focusFor(row: Row): string {
  const underlined = underlinedRunFor(row);
  if (underlined) return underlined.slice(0, FOCUS_CHARS);
  const stem = plainText(row.stem_html ?? "");
  if (!stem) return "";
  if (stem.length <= FOCUS_CHARS) return stem;
  const cut = stem.slice(0, FOCUS_CHARS);
  const lastSpace = cut.lastIndexOf(" ");
  return lastSpace > 40 ? cut.slice(0, lastSpace) : cut;
}

// ------------------------------------------------- a mark that is really there
//
// THE ONE DEFECT LEFT AFTER THE PASSAGE WAS FIXED, and it is the worst kind:
// not an invention a reader can spot, but a confident sentence about the wrong
// punctuation mark. 2017-05-usa-writing-p1-010 underlines a COLON and its draft
// said comma, twice - so it never named the error the question tests, and a
// student who believed it learned the wrong rule. Its sibling 005 produced the
// mirror image: the colon that genuinely belongs to 010 turned up in 005 as a
// rejected option 005 never offered.
//
// A GRAMMAR CHECKER IS NOT WHAT THIS IS. Whether a comma makes a splice, or
// whether "one's" is possessive rather than reflexive, is not decidable here
// and nothing below pretends otherwise - that half is answered in the prompt,
// by asking for what the punctuation DOES rather than for the name of the
// construction. What IS decidable, with no grammar at all, is whether the mark
// an answer NAMES is one of the characters in the words that answer is about.
// A comma is the character "," or it is not there.
//
// THE SCOPE IS THE POINT. A reason for option B is checked against option B's
// own text and against the underlined run the options replace - not against
// the whole passage, which contains every mark there is, and not against the
// other options, which is exactly how 010 slipped through: option B really
// does read "revenue," so a check that asked "is there a comma anywhere in
// this question" would have said yes and stored the sentence.
type PunctuationVocabulary = {
  name: string;
  /** Any one of these characters IS this mark. */
  chars: string;
  /** How an explanation writes its name. */
  named: string;
  /** True for a name that is also an ordinary English word: see FULL_STOP_CONTEXT. */
  onlyAsPunctuation?: boolean;
};

const PUNCTUATION: PunctuationVocabulary[] = [
  { name: "comma", chars: ",", named: String.raw`commas?` },
  { name: "colon", chars: ":", named: String.raw`colons?` },
  { name: "semicolon", chars: ";", named: String.raw`semi-?colons?` },
  { name: "apostrophe", chars: "'‘’ʼ", named: String.raw`apostrophes?` },
  {
    name: "dash",
    chars: "-‐‑‒–—―−",
    named: String.raw`(?:em[\s-]?|en[\s-]?)?dash(?:es)?|hyphens?`,
  },
  { name: "question mark", chars: "?", named: String.raw`question marks?` },
  { name: "exclamation mark", chars: "!", named: String.raw`exclamation (?:marks?|points?)` },
  { name: "full stop", chars: ".", named: String.raw`full stops?` },
  // "a period of great change" is ordinary Reading prose and is not a claim
  // about punctuation at all, so this one name has to earn its reading.
  { name: "full stop", chars: ".", named: String.raw`periods?`, onlyAsPunctuation: true },
];

/** What has to follow "period" before it is a full stop rather than a stretch of time. */
const FULL_STOP_CONTEXT =
  /^\s*(?:after|before|at the end|instead|here|correctly|incorrectly|cleanly|properly|separat|end|join|mark|creat|split|divid|start|begin|would|is used|are used|makes?|turns?|in place|,|\.|\))/i;

// SAYING A MARK IS NOT THERE IS NOT A CLAIM THAT IT IS. "No comma is needed"
// is the commonest true sentence about a correct option, and refusing it would
// throw away good drafts by the hundred. Only a mention with no denial in
// front of it counts, and the window stops at the end of its own clause.
const DENIED =
  /\b(?:no|not|never|without|missing|lacks?|lacking|omits?|omitted|omitting|removes?|removed|removing|drops?|dropped|dropping|deletes?|deleted|deleting|absent|avoids?|avoided|avoiding|instead of|rather than|nor)\b[^.;!?]{0,40}$/i;

export type NamedPunctuation = { name: string; chars: string };

/** The punctuation marks a piece of writing claims are THERE. */
export function punctuationClaimed(text: string): NamedPunctuation[] {
  const said = plainText(text ?? "").replace(/n['’]t\b/gi, " not");
  const claimed = new Map<string, NamedPunctuation>();
  for (const mark of PUNCTUATION) {
    if (claimed.has(mark.name)) continue;
    for (const hit of said.matchAll(new RegExp(String.raw`\b(?:${mark.named})\b`, "gi"))) {
      const at = hit.index ?? 0;
      if (DENIED.test(said.slice(0, at))) continue;
      if (mark.onlyAsPunctuation && !FULL_STOP_CONTEXT.test(said.slice(at + hit[0].length))) continue;
      claimed.set(mark.name, { name: mark.name, chars: mark.chars });
      break;
    }
  }
  return [...claimed.values()];
}

/**
 * What an option really puts on the page.
 *
 * "NO CHANGE" is not text, it is an instruction, and what it leaves behind is
 * the underlined run. Read literally it has no punctuation at all, which is
 * how a reason for option A came to describe a comma that only option B has.
 */
export function optionTextFor(row: Row, label: string): string {
  const printed = plainText((row.choices ?? []).find((c) => c.label === label)?.html ?? "");
  if (!/^no change$/i.test(printed.trim())) return printed;
  return underlinedMarkFor(row)?.span ?? printed;
}

/** Every mark the underlined run itself carries, named. Printed for the model. */
function marksInside(text: string): string[] {
  const names: string[] = [];
  for (const mark of PUNCTUATION) {
    if (names.includes(mark.name)) continue;
    if ([...mark.chars].some((c) => text.includes(c))) names.push(mark.name);
  }
  return names;
}

const carriesMark = (mark: NamedPunctuation, texts: string[]): boolean =>
  texts.some((text) => [...mark.chars].some((c) => (text ?? "").includes(c)));

/**
 * The words a claim about punctuation is allowed to have come from.
 *
 * With an underlined run the question IS that place in the text, so the scope
 * is tight: the option's own words and the run they replace. With no underlined
 * run - every Reading question, and the Writing questions that carry a real
 * stem - the question is not about a mark in a marked place, and the passage
 * counts too. This check is therefore a Writing check, deliberately: it is
 * where the defect lives and where the scope is small enough to mean anything.
 */
function punctuationSources(row: Row, label: string | null): string[] {
  const labels = label === null ? (row.choices ?? []).map((c) => c.label) : [label];
  const texts = labels.map((l) => optionTextFor(row, l));
  const mark = underlinedMarkFor(row);
  if (mark) return [mark.span, ...texts];
  return [...texts, plainText(row.stem_html ?? ""), passagePlainFor(row).plain];
}

/**
 * Marks an answer names that are not in the words it is about.
 *
 * Names the sibling that DOES carry the mark where there is one, exactly as
 * the focus and option-opening gates do, because "the colon came from question
 * 10" is the sentence that explains what went wrong.
 */
function punctuationDrift(
  row: Row,
  text: string,
  label: string | null,
  batch: PlannedBatch
): string[] {
  const scope = punctuationSources(row, label);
  const problems: string[] = [];
  for (const mark of punctuationClaimed(text)) {
    if (carriesMark(mark, scope)) continue;
    // WHOSE MARK IS IT, THEN? Only a sibling whose OWN underlined run carries
    // it counts as the source of the drift. Every Writing question in a section
    // has a comma in some option somewhere, so a looser test here would name
    // three innocent neighbours and say nothing.
    const drifted = batch.questions
      .filter((q) => q.row.id !== row.id)
      .filter((q) => {
        const span = underlinedMarkFor(q.row)?.span;
        return span !== undefined && carriesMark(mark, [span]);
      })
      .map((q) => q.row.id);
    const said =
      label === null
        ? `the summary for ${row.id} names a ${mark.name}, and there is no ${mark.name} in the underlined words or in any of its options`
        : `the reason ${row.id} gives for option ${label} names a ${mark.name}, and option ${label} is "${optionTextFor(row, label)}", which has none`;
    problems.push(
      said +
        (drifted.length > 0
          ? ` - the underlined words of ${drifted.join(", ")} in this request carry one, and this reads as that question's mark`
          : "")
    );
  }
  return problems;
}

// ------------------------------------------- what an option actually points at
//
// WHY THIS EXISTS. Both "which choice provides the best evidence" items in the
// dry run of 2026-09-11 carried a per-choice reason describing a DIFFERENT
// choice's sentence - one of them a clean one-slot shift, where D's reason
// described B's lines. The options on those questions are not statements, they
// are pointers: `Lines 24-27 ("My father . . . children")`. The model was being
// asked to work out which sentence each pointer meant, from a shortened
// quotation, in a passage it had been shown half of.
//
// So the pointer is resolved HERE, in code, against the passage, and the
// sentence it lands on is printed beside the option. A pointer that cannot be
// resolved refuses its question: a guess about which sentence an option means
// is exactly the mistake this is here to stop.

// `Lines 24-27` or `Line 24` at the very start of an option - and `Lines7-10`,
// which is how exactly one option in the bank was transcribed. A pointer this
// does not recognise is a pointer nothing resolves and nothing refuses, so the
// model would be left to guess at it in silence.
const CITED_LINES = /^lines?\s*(\d+)\s*(?:[-‐‑–—]\s*(\d+))?/i;
// The shortened quotation after it: `("My father . . . children")`. The closing
// quotation mark is optional for the same reason: the same option is missing
// one, and a fragment that is read is a fragment that can be checked.
const CITED_FRAGMENT = /\(\s*["“]([^)]+?)["”]?\s*\)/;
/** The elision in the middle of one: ". . ." or "..." or "…". */
const ELISION = /\s*\.(?:\s*\.)+\s*|\s*…\s*/;

/** A printed line is about this many characters. Only ever used as slack. */
const CHARS_PER_LINE = 70;
/** Longer than this and it is not a sentence any more, so the exact span is used. */
const MAX_CITED_CHARS = 700;

export type CitedOption = {
  label: string;
  fragment: string;
  lines: [number, number];
  /** The passage's own sentence, or null when the fragment could not be found. */
  cited: string | null;
};

/** Where the cited lines can possibly be, from the chips the passage does carry. */
function lineWindow(passage: PassageText, from: number, to: number): { start: number; end: number } {
  const marks = [...passage.lineAt.entries()].sort((a, b) => a[0] - b[0]);
  const below = marks.filter(([line]) => line <= from).pop();
  const above = marks.find(([line]) => line > to);
  return {
    start: Math.max(0, (below?.[1] ?? 0) - CHARS_PER_LINE),
    end: Math.min(passage.folded.length, (above?.[1] ?? passage.folded.length) + 3 * CHARS_PER_LINE),
  };
}

/** Roughly where printed line n begins, by interpolating between the chips around it. */
function expectedAt(passage: PassageText, line: number): number | null {
  const marks = [...passage.lineAt.entries()].sort((a, b) => a[0] - b[0]);
  if (marks.length === 0) return null;
  const below = marks.filter(([n]) => n <= line).pop();
  const above = marks.find(([n]) => n > line);
  if (below && above) {
    const perLine = (above[1] - below[1]) / (above[0] - below[0]);
    return below[1] + (line - below[0]) * perLine;
  }
  if (below) return below[1];
  const perLine =
    marks.length > 1 ? (marks[1][1] - marks[0][1]) / (marks[1][0] - marks[0][0]) : CHARS_PER_LINE;
  return Math.max(0, marks[0][1] - (marks[0][0] - line) * perLine);
}

/**
 * THE OCCURRENCE THE LINE NUMBERS POINT AT, not the first one in the passage.
 *
 * "But the" opens two different sentences in the fixture this was written
 * against, and taking the first is precisely the one-slot shift that put one
 * option's sentence under another. So candidates are taken only from inside the
 * window the chips allow, and the one nearest where that line actually begins
 * wins.
 */
function locate(passage: PassageText, needle: string, window: { start: number; end: number }, near: number | null): number {
  if (!needle) return -1;
  const hits: number[] = [];
  for (let at = passage.folded.indexOf(needle, window.start); at !== -1 && at <= window.end; ) {
    hits.push(at);
    at = passage.folded.indexOf(needle, at + 1);
  }
  if (hits.length === 0) return -1;
  if (near === null) return hits[0];
  return hits.reduce((best, hit) => (Math.abs(hit - near) < Math.abs(best - near) ? hit : best), hits[0]);
}

/**
 * A full stop that really ends a sentence: followed by a space and then
 * something a sentence starts with. "(e.g., $5 becomes $20)" is live passage
 * text, and stopping at the stop inside "e.g." cut a resolved option off at
 * "(e." - genuine words, but not a sentence anybody can read.
 */
function endsASentence(plain: string, at: number): boolean {
  if (!/[.!?]/.test(plain[at])) return false;
  const after = plain.slice(at + 1, at + 4);
  if (after.trim() === "") return true;
  return /^["“”'‘’)\]]*\s+["“'‘(]*[A-Z0-9]/.test(after) || /^["“”'‘’)\]]+\s*$/.test(after);
}

/** The whole sentence the cited words sit in, where that is not longer than a sentence. */
function sentenceAround(plain: string, from: number, to: number): string {
  let start = from;
  for (let i = from - 1; i >= Math.max(0, from - 220); i -= 1) {
    if (i === 0) {
      start = 0;
      break;
    }
    if (endsASentence(plain, i)) {
      start = i + 1;
      break;
    }
  }
  while (start < from && /[\s"“”]/.test(plain[start])) start += 1;
  let end = to;
  for (let i = to; i < Math.min(plain.length, to + 220); i += 1) {
    if (endsASentence(plain, i)) {
      end = i + 1;
      break;
    }
  }
  const whole = plain.slice(start, end).trim();
  return whole.length <= MAX_CITED_CHARS ? whole : plain.slice(from, to).trim();
}

/**
 * Every option that is a line reference, resolved to the passage's own words.
 *
 * Returns [] for an ordinary question - fewer than two pointers is not this
 * shape, and one stray "Lines 12-15" inside a prose option is not a pointer.
 */
export function resolveCitedOptions(row: Row): CitedOption[] {
  const pointers: CitedOption[] = [];
  for (const option of row.choices ?? []) {
    const text = plainText(option.html);
    const numbers = text.match(CITED_LINES);
    if (!numbers) continue;
    pointers.push({
      label: option.label,
      fragment: text.match(CITED_FRAGMENT)?.[1] ?? "",
      lines: [Number(numbers[1]), Number(numbers[2] ?? numbers[1])],
      cited: null,
    });
  }
  if (pointers.length < 2) return [];

  const passage = passagePlainFor(row);
  return pointers.map((pointer) => {
    const parts = pointer.fragment.split(ELISION).map(foldForSearch).filter(Boolean);
    if (parts.length === 0 || passage.folded.length === 0) return pointer;
    const window = lineWindow(passage, pointer.lines[0], pointer.lines[1]);
    const head = locate(passage, parts[0], window, expectedAt(passage, pointer.lines[0]));
    if (head === -1) return pointer;
    let ends = head + parts[0].length;
    if (parts.length > 1) {
      const tail = parts[parts.length - 1];
      const found = passage.folded.indexOf(tail, ends);
      if (found === -1 || found > window.end) return pointer;
      ends = found + tail.length;
    }
    const from = passage.toPlain[head];
    const to = passage.toPlain[ends - 1] + 1;
    if (from === undefined || to === undefined) return pointer;
    return { ...pointer, cited: sentenceAround(passage.plain, from, to) };
  });
}

/** Why a line-reference question is left alone: one of its pointers landed nowhere. */
export function citedOptionsRefusal(row: Row): string | null {
  const pointers = resolveCitedOptions(row);
  if (pointers.length === 0) return null;
  const lost = pointers.filter((p) => !p.cited).map((p) => p.label);
  if (lost.length === 0) return null;
  return (
    `option ${lost.join(", ")} points at words this could not find in the passage, ` +
    `and which sentence an option means is not something to guess at`
  );
}

// ------------------------------------- a question about a picture nobody read
//
// Two entries in the sample of 2026-09-11 were "according to the graph"
// questions. A chart in this bank is an <svg> whose text is the axis labels and
// never the bar heights, so there was no graph in the input at all - and the
// draft still stated a measurement as fact: "The bar aligns closely with the
// 17% tick". Nothing downstream can catch that. It is not a bad quotation, not
// a line citation and not the wrong letter; it is a confident sentence about a
// picture nobody read.
//
// A TABLE IS THE EXCEPTION, and it is not a special case so much as the rule
// stated properly: the question is refused unless the figure's data is really
// in the words the model is given. A <table>'s cells survive as text - "1 43.6%
// 77.8%" is right there in the passage - so a table question is answerable. An
// <svg> or an <img> is not.

const FIGURE_NOUN =
  "graph|chart|figure|table|diagram|map|photograph|illustration|infographic|image|picture|graphic";

const FIGURE_REFERENCE = new RegExp(
  [
    // "according to the graph", "the data in the table", "of the chart"
    `\\b(?:according to|based on|shown in|shown on|presented in|presented on|depicted in|depicted by|indicated by|in|on|of|from|by|to|with)\\s+(?:the|this|these|that|each)\\s+(?:${FIGURE_NOUN})s?\\b`,
    // "the figure above", "the graph below"
    `\\b(?:${FIGURE_NOUN})s?\\s+(?:above|below|shown)\\b`,
    // "figure 1", "figures 1 and 2"
    "\\bfigures?\\s+\\d",
    // "the graph shows", "the table indicates"
    `\\b(?:the|this)\\s+(?:${FIGURE_NOUN})s?\\s+(?:shows?|indicates?|presents?|displays?)\\b`,
  ].join("|"),
  "i"
);

const A_PICTURE = /<img\b|<svg\b/i;

/**
 * Why this question cannot be drafted from prose, or null when it can.
 *
 * Deliberately narrow on the TEXT side: "the image of the United States as
 * powerful", "a historical figure may receive justice" and "the history of
 * illustration" are all live option text in this bank, and refusing those would
 * cost real questions for a metaphor. A figure word only counts when it is
 * pointed at - "the graph", "figure 1", "the table above".
 */
export function figureRefusal(row: Row): string | null {
  const own = `${row.stem_html ?? ""}${(row.choices ?? []).map((c) => c.html).join("")}`;
  const input = `${row.stimulus_html ?? ""}${own}`;

  if (A_PICTURE.test(own)) {
    return "the question itself carries a picture, and a picture is not something this can read";
  }

  const pointsAtAFigure =
    FIGURE_REFERENCE.test(plainText(row.stem_html ?? "")) ||
    (row.choices ?? []).some((c) => FIGURE_REFERENCE.test(plainText(c.html)));
  if (!pointsAtAFigure) return null;

  if (A_PICTURE.test(input)) {
    return (
      "the question asks about a graph, map or figure that is stored as a picture, " +
      "so its data is not in the words the model is given"
    );
  }
  // A table's numbers are text and reach the model with the passage.
  if (/<table\b/i.test(input)) return null;
  return "the question points at a figure that is nowhere in what the model is given";
}

// -------------------------------------------------------------- the batches

export type WorkItem = { row: Row; crossReferenceHtml: string | null };

export type ScreenedOut = {
  row: Row;
  reason: string;
  kind: "passage-too-long" | "figure" | "line-reference";
};

/**
 * THE THREE REFUSALS THAT COST NOTHING, taken before any model is asked
 * anything. Every one of them is a question this run declines to draft rather
 * than one it drafts badly, and all three were bought with a real fabrication
 * in the dry run of 2026-09-11.
 */
export function screenWork(items: WorkItem[]): { drafted: WorkItem[]; refused: ScreenedOut[] } {
  const drafted: WorkItem[] = [];
  const refused: ScreenedOut[] = [];
  for (const item of items) {
    const passage = passagePlainFor(item.row);
    if (passage.tooLong) {
      refused.push({
        row: item.row,
        kind: "passage-too-long",
        reason:
          `the passage is ${passage.plain.length} characters and the most that can be sent whole is ` +
          `${MAX_PASSAGE_PLAIN_CHARS}; half a passage is how a model invents the other half`,
      });
      continue;
    }
    const figure = figureRefusal(item.row);
    if (figure) {
      refused.push({ row: item.row, kind: "figure", reason: figure });
      continue;
    }
    const cited = citedOptionsRefusal(item.row);
    if (cited) {
      refused.push({ row: item.row, kind: "line-reference", reason: cited });
      continue;
    }
    drafted.push(item);
  }
  return { drafted, refused };
}

export type PlannedQuestion = WorkItem & {
  /** 1..n within this request. Printed, and required back in the reply. */
  ordinal: number;
  /** The words this question is about, printed and required back in the reply. */
  focus: string;
};

export type PlannedBatch = {
  sectionId: string;
  passageSha: string;
  passagePlain: string;
  questions: PlannedQuestion[];
};

// A token is about four characters of ordinary English, and SAT prose with its
// punctuation and entities runs a little denser than that. 3.5 is the
// deliberately PESSIMISTIC figure, because the cost of over-estimating is a
// slightly smaller batch and the cost of under-estimating is a 429 - Groq
// reserves max_tokens against the window at the moment the request arrives, so
// a request whose prompt plus ceiling exceeds the whole window is refused
// outright and its "try again in 12m" is nonsense. That is what the first run
// of this rewrite did.
const CHARS_PER_TOKEN = 3.5;

/** A rough token count. The headers are the authority; this only decides what to try. */
export function estimateTokens(text: string): number {
  return Math.ceil((text ?? "").length / CHARS_PER_TOKEN);
}

// AND THEN IT STOPS GUESSING. Every reply reports its real prompt_tokens, so
// after the first request the run knows how wrong the line above was and
// carries the correction into every estimate after it. It only ever moves
// upward: an estimate that was too low is the one that costs a 429.
let promptCalibration = 1;

function calibrate(estimated: number, actual: number): void {
  if (estimated <= 0 || actual <= 0) return;
  promptCalibration = Math.min(1.6, Math.max(promptCalibration, actual / estimated));
}

// Room for the answer. A question needs its summary (40-60 words), a reason
// for each option (15-30 words), the echoes it copies back and the JSON around
// all of it. This is the half of the bill batching cannot reduce.
const OUTPUT_TOKENS_PER_QUESTION = 380;
const OUTPUT_TOKENS_OVERHEAD = 120;
const MAX_OUTPUT_TOKENS = 5000;

/** What the old shape reserved for one question's answer: src/lib/groq.ts's ceiling. */
const SINGLE_ANSWER_TOKENS = 700;

export function outputReserve(questions: number): number {
  return Math.min(MAX_OUTPUT_TOKENS, OUTPUT_TOKENS_OVERHEAD + questions * OUTPUT_TOKENS_PER_QUESTION);
}

// AND NEITHER IS THE SOURCE EXPLANATION ALLOWED TO PUT ONE THERE.
//
// Measured on the first batched dry run, 2026-09-11: nine of twenty-four
// drafts were refused, and eight of those nine were refused for citing a line
// number. They were not inventions. A Reading rationale in this bank is full
// of "described in lines 12-15", that text is shown to the model as the thing
// it is rewriting, and the model copies the citation straight back out. The
// validator caught every one - but the tokens were already spent.
//
// So the citation comes out of the INPUT, exactly as the passage's line-number
// chips already do. This changes nothing that is stored or shown: the source
// paper's explanation lives in another table that this file cannot write to,
// and this only shapes the copy handed to the model inside one prompt.
export function withoutLineCitations(text: string): string {
  return text
    .replace(/\s*\((?:see\s+)?lines?\s+[\d\s,–—-]+\)/gi, "")
    .replace(
      /\b(in|at|from|of|see)?\s*\blines?\s+\d+(?:\s*(?:[–—-]|to|and|through|,)\s*\d+)*/gi,
      (_match, preposition: string | undefined) =>
        preposition ? `${preposition} the passage` : "the passage"
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The options as the student sees them, and under any that is a line reference,
 * the sentence it actually points at. The option's own text is left exactly as
 * printed, so the "opens" echo the reply copies back still identifies it.
 */
function optionLines(row: Row): string[] {
  const cited = new Map(resolveCitedOptions(row).map((c) => [c.label, c.cited]));
  const mark = underlinedMarkFor(row);
  return (row.choices ?? []).map((option) => {
    const printed = `${option.label}. ${plainText(option.html)}`;
    const words = cited.get(option.label);
    if (words) return `${printed}\n   THE WORDS OPTION ${option.label} POINTS AT: "${words}"`;
    // "NO CHANGE" is an instruction, not text. Printed on its own it carries no
    // punctuation at all, and a reason for option A duly described a comma that
    // only option B has. So it is resolved to what it actually keeps.
    if (mark && /^no change$/i.test(plainText(option.html).trim())) {
      return `${printed}\n   NO CHANGE MEANS EXACTLY THESE CHARACTERS: "${mark.span}"`;
    }
    return printed;
  });
}

function questionBlock(question: PlannedQuestion, of: number): string {
  const { row } = question;
  const marked = (row.stimulus_html ?? "").includes(`class="q-num">${row.position}<`);
  const stem = plainText(row.stem_html ?? "");
  const mark = underlinedMarkFor(row);
  const inside = mark ? marksInside(mark.span) : [];
  return [
    `=== QUESTION ${question.ordinal} of ${of} ===`,
    `ID: ${row.id}`,
    question.focus ? `FOCUS: "${question.focus}"` : "",
    !question.focus && marked ? `FOCUS: the place marked [${row.position}] in the passage` : "",
    // THE MARK ITSELF, THREE TIMES OVER: the characters alone, what punctuation
    // is in them named for the model, and the same characters back inside their
    // own sentence so it can see what they join or separate.
    mark ? `THE UNDERLINED WORDS, COPIED EXACTLY: ${mark.span}` : "",
    mark
      ? `THE PUNCTUATION IN THEM: ${inside.length > 0 ? inside.join(", ") : "none at all"}`
      : "",
    mark ? `IN THE SENTENCE: ...${mark.before} >>>${mark.span}<<< ${mark.after}...` : "",
    stem ? `QUESTION:\n${stem}` : "QUESTION:\n(none in print - the options replace the words in FOCUS)",
    row.choices ? `OPTIONS:\n${optionLines(row).join("\n")}` : "OPTIONS:\n(none - the student types the answer)",
    `THE ANSWER KEY SAYS: ${row.correct_answer ?? "?"}`,
    `THE SOURCE PAPER'S EXPLANATION:\n${withoutLineCitations(plainText(row.rationale_html ?? ""))}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The passage once, then every question about it, numbered. */
export function batchPrompt(batch: PlannedBatch): string {
  const count = batch.questions.length;
  return [
    batch.passagePlain ? `PASSAGE:\n${batch.passagePlain}` : "",
    `THERE ARE ${count} QUESTION(S) ABOUT THIS PASSAGE. Answer all ${count}, separately, and give ${count} entries in "answers".`,
    ...batch.questions.map((q) => questionBlock(q, count)),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** What one request for this batch will cost the window: prompt plus the answer it reserves. */
export function estimateBatchTokens(batch: PlannedBatch): number {
  return estimatePromptTokens(batch) + outputReserve(batch.questions.length);
}

export function estimatePromptTokens(batch: PlannedBatch): number {
  const raw = estimateTokens(BATCH_SYSTEM_PROMPT) + estimateTokens(batchPrompt(batch));
  return Math.ceil(raw * promptCalibration);
}

/**
 * What this same question cost when it travelled alone: the system prompt, the
 * WHOLE passage again, the question, and the answer ceiling. Kept so the run
 * can print the saving as a measurement rather than assert it as a claim.
 */
export function oneAtATimeTokens(row: Row): number {
  const alone: PlannedQuestion = { row, crossReferenceHtml: null, ordinal: 1, focus: focusFor(row) };
  const prompt =
    estimateTokens(BATCH_SYSTEM_PROMPT) +
    estimateTokens(passagePlainFor(row).plain) +
    estimateTokens(questionBlock(alone, 1));
  // Calibrated the same way as the batched figure, so the two numbers the run
  // prints at the end are measured on the same scale.
  return Math.ceil(prompt * promptCalibration) + SINGLE_ANSWER_TOKENS;
}

const shaOf = (html: string | null): string =>
  createHash("sha256").update(normaliseNewlines(html ?? "")).digest("hex").slice(0, 32);

function makeBatch(sectionId: string, items: WorkItem[]): PlannedBatch {
  return {
    sectionId,
    passageSha: shaOf(items[0].row.stimulus_html),
    passagePlain: passagePlainFor(items[0].row).plain,
    questions: items.map((item, i) => ({ ...item, ordinal: i + 1, focus: focusFor(item.row) })),
  };
}

// 0.8 of an 8,000-token window. Not 1.0: Groq counts prompt AND the reserved
// max_tokens against the window at the moment the request lands, and an
// estimate that is a few per cent low is a 429 rather than a tight fit.
export const PLAN_DEFAULTS = { maxQuestions: 10, tokenCeiling: 6_400 };

/**
 * Group the outstanding work into requests: one section, one passage, and as
 * many of its questions as the window will hold.
 *
 * Two questions share a request only when they are in the same section AND
 * their stimulus is byte-for-byte the same. Two sections are never merged even
 * when their passage text is identical, because the section is what the
 * student is looking at and the cross-reference arithmetic is per section.
 *
 * A group too big for the window is SPLIT, never dropped. A single question
 * too big for the window on its own is still sent - there is nothing left to
 * split - and the run says so.
 */
export function planBatches(
  work: WorkItem[],
  limits: { maxQuestions?: number; tokenCeiling?: number } = {}
): PlannedBatch[] {
  const maxQuestions = Math.max(1, limits.maxQuestions ?? PLAN_DEFAULTS.maxQuestions);
  const tokenCeiling = limits.tokenCeiling ?? PLAN_DEFAULTS.tokenCeiling;

  const groups = new Map<string, WorkItem[]>();
  for (const item of work) {
    const key = `${item.row.section_id}|${shaOf(item.row.stimulus_html)}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  const plan: PlannedBatch[] = [];
  for (const items of groups.values()) {
    const sectionId = items[0].row.section_id;
    let chunk: WorkItem[] = [];
    for (const item of items) {
      const candidate = [...chunk, item];
      const tooMany = candidate.length > maxQuestions;
      const tooBig = estimateBatchTokens(makeBatch(sectionId, candidate)) > tokenCeiling;
      if (chunk.length > 0 && (tooMany || tooBig)) {
        plan.push(makeBatch(sectionId, chunk));
        chunk = [item];
      } else {
        chunk = candidate;
      }
    }
    if (chunk.length > 0) plan.push(makeBatch(sectionId, chunk));
  }

  // BIGGEST FIRST, because the passage is the expensive half and a request
  // that shares it between eight questions is eight times cheaper per question
  // than one that shares it between one. Ties broken by section id so two runs
  // over the same outstanding work do the same thing in the same order.
  return plan.sort(
    (a, b) => b.questions.length - a.questions.length || a.sectionId.localeCompare(b.sectionId)
  );
}

/** Halve a batch that would not fit, renumbering both halves from 1. */
export function splitBatch(batch: PlannedBatch): PlannedBatch[] {
  if (batch.questions.length < 2) return [batch];
  const half = Math.ceil(batch.questions.length / 2);
  return [
    makeBatch(batch.sectionId, batch.questions.slice(0, half)),
    makeBatch(batch.sectionId, batch.questions.slice(half)),
  ];
}

/** The first n questions of a batch, renumbered: how --limit trims the last request. */
function takeFromBatch(batch: PlannedBatch, n: number): PlannedBatch {
  return n >= batch.questions.length ? batch : makeBatch(batch.sectionId, batch.questions.slice(0, n));
}

// --------------------------------------------------------- reading the reply

// Models sometimes wrap JSON in a fence even when told not to. Everything else
// is a parse failure, reported and skipped - never patched up.
function parseModelReply(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(body.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type BatchAnswer = {
  questionId: string;
  summary: string;
  choices: { label: string; isCorrect: boolean; reason: string }[];
};

export type BatchReading = {
  /** Set only when the whole reply is unusable. Then nothing at all is kept. */
  batchProblem: string | null;
  answers: BatchAnswer[];
  refused: { questionId: string; problems: string[] }[];
  /** Questions the model simply never answered. Left for the next run. */
  missing: string[];
  /** Reply-level complaints that belong to no question we asked about. */
  notes: string[];
};

const comparable = (s: string): string =>
  (s ?? "")
    .toLowerCase()
    .replace(/[’‘']/g, "'")
    .replace(/[“”"]/g, '"')
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** Which questions in this batch could the echoed text belong to? */
function focusOwners(echo: string, batch: PlannedBatch): string[] {
  const needle = comparable(echo);
  if (needle.length < 12) return [];
  return batch.questions
    .filter((q) => {
      const own = comparable(q.focus);
      if (own.length < 12) return false;
      return own.startsWith(needle) || needle.startsWith(own) || own.includes(needle);
    })
    .map((q) => q.row.id);
}

function optionOwners(echo: string, label: string, batch: PlannedBatch): string[] {
  const needle = comparable(echo);
  if (needle.length < 8) return [];
  return batch.questions
    .filter((q) => {
      const option = q.row.choices?.find((c) => c.label === label);
      if (!option) return false;
      const own = comparable(plainText(option.html));
      return own.startsWith(needle) || needle.startsWith(own);
    })
    .map((q) => q.row.id);
}

const asText = (v: unknown): string => (typeof v === "string" ? v : "");

// AN EXPLANATION MAY NOT ARGUE FOR A LETTER IT IS NOT STORED AGAINST.
//
// 2017-08-usa-reading-p3-005 in the dry run of 2026-09-11 argued choice C's
// content and concluded D, which is what a model does when it is reasoning from
// an answer key over a passage it was only shown half of. The whole passage
// should make that stop happening; this makes it impossible to store.
//
// Narrow on purpose: only a sentence that CONCLUDES counts. "Choice C is not
// the correct answer because it is too narrow" is ordinary explaining and is
// left alone.
const CONCLUSIONS = [
  /\b(?:the\s+)?(?:correct|best|right)\s+(?:answer|choice|option)\s+(?:here\s+)?is\s+(?:choice\s+|option\s+)?\(?([A-D])\b/gi,
  /\b(?:choice|option)\s+([A-D])\s+is\s+(?:the\s+)?(?:correct|best|right)\b/gi,
  /\b([A-D])\s+is\s+(?:the\s+)?(?:correct|best|right)\s+(?:answer|choice|option)\b/g,
];

/** The letter this text says is correct, when that is not the letter it is stored against. */
export function namesADifferentLetterAsCorrect(text: string, key: string): string | null {
  const said = plainText(text ?? "");
  const stored = (key ?? "").trim().toUpperCase();
  if (!stored || !said) return null;
  for (const pattern of CONCLUSIONS) {
    for (const found of said.matchAll(new RegExp(pattern.source, pattern.flags))) {
      const letter = found[1].toUpperCase();
      if (letter !== stored) return letter;
    }
  }
  return null;
}

/**
 * THE CROSS-CONTAMINATION GATE. Reads one batched reply and returns only the
 * answers that provably belong to the question they claim.
 *
 * Everything here refuses on EVIDENCE, never on silence: an answer that omits
 * an echo is passed on to the validator, an answer that echoes another
 * question's words is refused and the refusal names the question it drifted
 * onto. That asymmetry is deliberate - a false refusal costs a question a run,
 * a false acceptance puts a wrong explanation in front of a student.
 */
export function readBatchReply(text: string, batch: PlannedBatch): BatchReading {
  const allIds = batch.questions.map((q) => q.row.id);
  const nothing = (problem: string): BatchReading => ({
    batchProblem: problem,
    answers: [],
    refused: [],
    missing: allIds,
    notes: [],
  });

  const reply = parseModelReply(text);
  if (!reply) return nothing("the model's reply was not JSON");
  if (!Array.isArray(reply.answers)) return nothing("the model's reply carried no answers array");

  const byId = new Map(batch.questions.map((q) => [q.row.id, q]));
  const notes: string[] = [];
  const refused: { questionId: string; problems: string[] }[] = [];

  // Which id does each entry claim? An entry that names nothing we asked about
  // is reported and dropped: it answers no question on this screen.
  const claimed: { id: string; raw: Record<string, unknown> }[] = [];
  for (const entry of reply.answers as unknown[]) {
    if (!entry || typeof entry !== "object") {
      notes.push("an entry in the reply was not an object");
      continue;
    }
    const raw = entry as Record<string, unknown>;
    const id = asText(raw.id).trim();
    if (!id) {
      notes.push("an entry in the reply named no question id");
      continue;
    }
    if (!byId.has(id)) {
      notes.push(`the reply names ${id}, which is not one of the questions in this request`);
      continue;
    }
    claimed.push({ id, raw });
  }

  const seen = new Map<string, number>();
  for (const { id } of claimed) seen.set(id, (seen.get(id) ?? 0) + 1);

  const answers: BatchAnswer[] = [];
  const done = new Set<string>();

  for (const { id, raw } of claimed) {
    if (done.has(id)) continue;
    done.add(id);
    const question = byId.get(id)!;
    const row = question.row;
    const problems: string[] = [];

    if ((seen.get(id) ?? 0) > 1) {
      problems.push(`two answers in this reply both claim ${id}; neither of them can be trusted`);
    }

    // 1. IDENTITY: the number and the id have to agree.
    const n = typeof raw.n === "number" ? raw.n : Number(asText(raw.n));
    if (!Number.isFinite(n)) {
      problems.push(`the reply does not say which question ${id} was`);
    } else if (n !== question.ordinal) {
      problems.push(
        `the reply calls ${id} question ${n}, and it was question ${question.ordinal} in this request`
      );
    }

    // 2. THE KEY: it must name the letter the answer key gives for THIS question.
    const key = asText(raw.key).trim().toUpperCase();
    const correct = (row.correct_answer ?? "").trim().toUpperCase();
    if (!key) {
      problems.push(`the reply does not name the answer key for ${id}`);
    } else if (key !== correct) {
      problems.push(`the reply says the answer key for ${id} is ${key} and the answer key says ${correct}`);
    }

    // 3. THE WORDS: an echo that belongs to another question is drift.
    const focusEcho = asText(raw.focus);
    if (focusEcho) {
      const owners = focusOwners(focusEcho, batch);
      if (owners.length > 0 && !owners.includes(id)) {
        problems.push(
          `the answer for ${id} copies back the words of ${owners.join(", ")}, so it is about the wrong question`
        );
      }
    }

    const summary = asText(raw.summary).trim();
    if (!summary) problems.push(`the reply gave ${id} no summary`);

    // 2b. AND IT MAY NOT ARGUE FOR ANOTHER LETTER IN ITS OWN WORDS. Naming the
    //     right key in the "key" field and then concluding a different one in
    //     the prose is the shape 2017-08-usa-reading-p3-005 had.
    const arguedFor = namesADifferentLetterAsCorrect(summary, correct);
    if (arguedFor) {
      problems.push(
        `the answer for ${id} says in its own words that ${arguedFor} is correct, and it is stored against ${correct}`
      );
    }

    // 3b. AND IT MAY NOT NAME A MARK THAT IS NOT THERE. The summary compares
    //     the options, so every option's own text counts - but a colon that
    //     appears in none of them is either invented or a neighbour's.
    problems.push(...punctuationDrift(row, summary, null, batch));

    const rawChoices = Array.isArray(raw.choices) ? (raw.choices as unknown[]) : [];
    const choices: BatchAnswer["choices"] = [];
    for (const entry of rawChoices) {
      if (!entry || typeof entry !== "object") continue;
      const c = entry as Record<string, unknown>;
      const label = asText(c.label).trim().toUpperCase();
      if (!label) continue;
      const opens = asText(c.opens);
      if (opens) {
        const owners = optionOwners(opens, label, batch);
        if (owners.length > 0 && !owners.includes(id)) {
          problems.push(
            `the answer for ${id} opens option ${label} with ${owners.join(", ")}'s option, so it is about the wrong question`
          );
        }
      }
      const reason = asText(c.reason);
      const argued = namesADifferentLetterAsCorrect(reason, correct);
      if (argued) {
        problems.push(
          `the reason ${id} gives for option ${label} says ${argued} is correct, and it is stored against ${correct}`
        );
      }
      // AND THE MARK IT NAMES HAS TO BE IN THAT OPTION. This is the gate that
      // catches 2017-05-usa-writing-p1-010, where option A is a colon and its
      // reason described a comma. A label that is not on screen is left to the
      // validator, which refuses it for being on screen at all.
      if ((row.choices ?? []).some((choice) => choice.label === label)) {
        problems.push(...punctuationDrift(row, reason, label, batch));
      }
      choices.push({ label, isCorrect: c.isCorrect === true, reason });
    }

    if (problems.length > 0) refused.push({ questionId: id, problems });
    else answers.push({ questionId: id, summary, choices });
  }

  // 4. NO TWO ANSWERS MAY BE THE SAME. Two questions handed the same summary
  //    is the signature of a model that stopped answering questions and
  //    started describing the passage. Neither can be told from the other, so
  //    both go.
  const bySummary = new Map<string, string[]>();
  for (const answer of answers) {
    const key = comparable(answer.summary);
    bySummary.set(key, [...(bySummary.get(key) ?? []), answer.questionId]);
  }
  const drifted = new Set<string>();
  for (const [, ids] of bySummary) {
    if (ids.length > 1) for (const id of ids) drifted.add(id);
  }
  for (const id of drifted) {
    const others = [...drifted].filter((other) => other !== id);
    refused.push({
      questionId: id,
      problems: [
        `${id} and ${others.join(", ")} were given the same summary, which is drift onto the passage rather than an answer to either question`,
      ],
    });
  }

  return {
    batchProblem: null,
    answers: answers.filter((a) => !drifted.has(a.questionId)),
    refused,
    missing: allIds.filter((id) => !done.has(id)),
    notes,
  };
}

// ------------------------------------------------------- pacing on the real signal

export type RateWindow = {
  limitTokens: number;
  remainingTokens: number;
  resetAtMs: number;
  /** False while this is still the assumption from --tpm rather than the API's own number. */
  measured: boolean;
};

const UNIT_MS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };

/** Groq writes these as "7.66s", "2m59.56s", "500ms" - and retry-after as bare seconds. */
export function parseResetDuration(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 1000);
  const parts = [...text.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];
  if (parts.length === 0) return null;
  if (parts.reduce((n, p) => n + p[0].length, 0) !== text.length) return null;
  return Math.round(parts.reduce((total, p) => total + Number(p[1]) * UNIT_MS[p[2]], 0));
}

/** The budget as the response itself reports it. */
export function readRateWindow(headers: Headers, fallbackLimit: number, now: number): RateWindow {
  const rawLimit = headers.get("x-ratelimit-limit-tokens");
  const rawRemaining = headers.get("x-ratelimit-remaining-tokens");
  const reset = parseResetDuration(headers.get("x-ratelimit-reset-tokens"));

  const limit = rawLimit === null ? NaN : Number(rawLimit);
  const remaining = rawRemaining === null ? NaN : Number(rawRemaining);
  const limitTokens = Number.isFinite(limit) && limit > 0 ? limit : fallbackLimit;
  const measured = Number.isFinite(remaining);

  return {
    limitTokens,
    remainingTokens: measured ? remaining : limitTokens,
    resetAtMs: now + (reset ?? 60_000),
    measured,
  };
}

/** How long to wait before a batch of this size may be sent. Zero when it fits. */
export function waitForTokens(window: RateWindow, need: number, now: number): number {
  if (need <= window.remainingTokens) return 0;
  return Math.max(0, window.resetAtMs - now) + 250;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// --------------------------------------------------------------- the request

// MIRRORS src/lib/groq.ts. See the header for why this file has a client of
// its own; if the chain there changes, change it here.
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const MODEL_CANDIDATES = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b"] as const;
const REASONING_EFFORT = "low";
// A batch answer is several thousand tokens of writing, not a student's one
// paragraph, so it gets minutes rather than the app's twenty seconds.
const REQUEST_TIMEOUT_MS = 120_000;

let lastWorkingModel: string | null = null;

// THE CEILING THAT ACTUALLY STOPPED THE EARLIER RUNS, and it is not the one in
// the task. Measured from a live 429 on 2026-09-11:
//
//   Rate limit reached for model `openai/gpt-oss-20b` ... on tokens per day
//   (TPD): Limit 200000, Used 198429, Requested 2930.
//
// So there are two ceilings, not one. 8,000 tokens a MINUTE shapes the pacing
// inside a run; 200,000 tokens a DAY decides how much can be done at all. At
// the old one-question-per-request cost that day's budget was about eighty
// questions, which is exactly why three runs stored 130 and then stopped.
// Halving the cost per question doubles the number of questions a day can hold.
//
// The day's budget is PER MODEL, so a model whose day is spent is a reason to
// move to the next one - which is why this chain walks further than the one in
// src/lib/groq.ts, where a student's single tap gets at most two tries. A
// model is only ever written off for the rest of THIS RUN, never remembered.
const exhaustedToday = new Map<string, string>();

function modelsToTry(): string[] {
  const ordered = [process.env.GROQ_MODEL, lastWorkingModel, ...MODEL_CANDIDATES].filter(
    (m): m is string => Boolean(m)
  );
  return [...new Set(ordered)].filter((m) => !exhaustedToday.has(m));
}

function looksDecommissioned(status: number, body: string): boolean {
  if (status === 404) return true;
  if (status !== 400) return false;
  const lower = body.toLowerCase();
  return (
    lower.includes("model_not_found") ||
    lower.includes("does not exist") ||
    lower.includes("decommission") ||
    lower.includes("deprecat")
  );
}

type GroqReply =
  | {
      ok: true;
      text: string;
      model: string;
      truncated: boolean;
      promptTokens: number;
      completionTokens: number;
      window: RateWindow | null;
    }
  | {
      ok: false;
      reason: string;
      window: RateWindow | null;
      retryAfterMs: number | null;
      /** Set only when every model's DAY is spent. Then the run stops rather than waits. */
      dailyExhausted?: string;
    };

/** Why this model cannot answer, when the reason is the model rather than the request. */
type NextModel = { skip: "gone" | "spent-for-today"; said: string };

async function askGroq(system: string, user: string, maxTokens: number): Promise<GroqReply> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return { ok: false, reason: "not_configured", window: null, retryAfterMs: null };

  const candidates = modelsToTry();
  if (candidates.length === 0) {
    return {
      ok: false,
      reason: "daily_exhausted",
      window: null,
      retryAfterMs: null,
      dailyExhausted: [...exhaustedToday.values()][0] ?? "every model's daily budget is spent",
    };
  }

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const attempt = await attemptChat(apiKey, model, system, user, maxTokens);
    if (!("skip" in attempt)) {
      if (attempt.ok) lastWorkingModel = model;
      return attempt;
    }
    if (lastWorkingModel === model) lastWorkingModel = null;
    if (attempt.skip === "spent-for-today") exhaustedToday.set(model, attempt.said);
    const next = candidates[i + 1];
    console.warn(
      next
        ? `[groq] ${model} is ${attempt.skip} - falling back to ${next}`
        : `[groq] ${model} is ${attempt.skip} and there is nothing left to try`
    );
  }

  const spent = candidates.every((m) => exhaustedToday.has(m));
  return {
    ok: false,
    reason: spent ? "daily_exhausted" : "upstream",
    window: null,
    retryAfterMs: null,
    ...(spent ? { dailyExhausted: [...exhaustedToday.values()][0] } : {}),
  };
}

async function attemptChat(
  apiKey: string,
  model: string,
  system: string,
  user: string,
  maxTokens: number
): Promise<GroqReply | NextModel> {
  let response: Response;
  try {
    response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.3,
        max_tokens: maxTokens,
        reasoning_effort: REASONING_EFFORT,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && /timeout|abort/i.test(error.name + error.message);
    return {
      ok: false,
      reason: timedOut ? "the request timed out" : "network",
      window: null,
      retryAfterMs: null,
    };
  }

  const window = readRateWindow(response.headers, options.tpm, Date.now());

  if (response.status === 429) {
    // Groq's 429 body names WHICH ceiling was hit and by how much - tokens a
    // minute, requests a day, or a single request larger than the whole
    // window. That sentence is the one thing worth reading when this run
    // stalls, so it is printed rather than flattened into "rate limited".
    const detail = await response.text().catch(() => "");
    const said = (detail.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1] ?? detail.slice(0, 200))
      .replace(/\\"/g, '"')
      .trim();
    console.warn(`[groq] rate limited (429): ${said}`);

    // A DAY IS NOT A MINUTE. A per-minute limit is worth waiting out; a
    // per-day one is not, and no amount of splitting makes the request small
    // enough. This model is done until tomorrow, so the chain moves on.
    if (/per day|\bTPD\b/i.test(said)) return { skip: "spent-for-today", said };

    const retryAfter = parseResetDuration(response.headers.get("retry-after"));
    const resetTokens = parseResetDuration(response.headers.get("x-ratelimit-reset-tokens"));
    return {
      ok: false,
      reason: "rate_limited",
      window,
      retryAfterMs: retryAfter ?? resetTokens ?? null,
    };
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (looksDecommissioned(response.status, detail)) {
      return { skip: "gone", said: detail.slice(0, 200) };
    }
    console.error(`[groq] rejected the request (${response.status}): ${detail.slice(0, 500)}`);
    return { ok: false, reason: "upstream", window, retryAfterMs: null };
  }

  try {
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string }; finish_reason?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = payload.choices?.[0]?.message?.content?.trim() ?? "";
    const finishReason = payload.choices?.[0]?.finish_reason ?? "";
    if (!text) {
      // A 200 with nothing in it is a model problem, and the chain's job is to
      // try the next one - the same treatment a retired model gets.
      return {
        skip: "gone",
        said: `returned an empty completion (finish_reason=${finishReason || "?"})`,
      };
    }
    return {
      ok: true,
      text,
      model,
      truncated: finishReason === "length",
      promptTokens: payload.usage?.prompt_tokens ?? 0,
      completionTokens: payload.usage?.completion_tokens ?? 0,
      window,
    };
  } catch (error) {
    console.error("[groq] returned a body that was not the JSON we expect:", error);
    return { ok: false, reason: "upstream", window, retryAfterMs: null };
  }
}

// ------------------------------------------------------------------- work

type Candidate = {
  row: Row;
  explanation: SatTopExplanation;
  model: string | null;
  problems: string[];
  passageSha: string;
  passagePlain: string;
  /** Set when screenWork declined the question before any model was asked. */
  refusalKind?: ScreenedOut["kind"];
};

/** A question this run declined to draft, carried through so the refusal can be read. */
function refusedBeforeAsking(out: ScreenedOut): Candidate {
  return {
    row: out.row,
    explanation: {
      questionId: out.row.id,
      provenance: "sat_top_ai_draft",
      summaryHtml: "",
      choices: [],
      crossReferenceHtml: null,
    },
    model: null,
    problems: [out.reason],
    passageSha: shaOf(out.row.stimulus_html),
    passagePlain: passagePlainFor(out.row).plain,
    refusalKind: out.kind,
  };
}

const sourcesFor = (row: Row): string[] => [
  row.stimulus_html ?? "",
  row.stem_html ?? "",
  ...(row.choices?.map((c) => c.html) ?? []),
];

/**
 * One batched answer turned into a candidate row and put through the validator
 * - the same validator, per question, with that question's OWN sources. So a
 * sentence lifted from a neighbour's options fails here as an unverifiable
 * quotation, exactly as an invented one would.
 */
function candidateFrom(
  question: PlannedQuestion,
  answer: BatchAnswer,
  batch: PlannedBatch,
  model: string
): Candidate {
  const row = question.row;
  const explanation: SatTopExplanation = {
    questionId: row.id,
    provenance: "sat_top_ai_draft",
    summaryHtml: answer.summary ? asParagraph(answer.summary) : "",
    choices: answer.choices.map((c) => ({
      label: c.label,
      isCorrect: c.isCorrect,
      reasonHtml: asParagraph(c.reason),
    })),
    crossReferenceHtml: question.crossReferenceHtml,
  };
  return {
    row,
    explanation,
    model,
    problems: validateSatTopExplanation(explanation, {
      correctAnswer: row.correct_answer ?? "",
      choiceLabels: row.choices?.map((c) => c.label) ?? [],
      sources: sourcesFor(row),
    }),
    passageSha: batch.passageSha,
    passagePlain: batch.passagePlain,
  };
}

type BatchOutcome = {
  candidates: Candidate[];
  /** Set when the request itself failed. Transient ones are retried by the caller. */
  failure: string | null;
  /** The answer did not fit. The batch is split and tried again, never dropped. */
  truncated: boolean;
  window: RateWindow | null;
  retryAfterMs: number | null;
  promptTokens: number;
  completionTokens: number;
  /** Set when every model's DAY is spent: the run stops here rather than waiting hours. */
  dailyExhausted: string | null;
};

async function draftBatch(batch: PlannedBatch): Promise<BatchOutcome> {
  const empty = {
    candidates: [] as Candidate[],
    truncated: false,
    promptTokens: 0,
    completionTokens: 0,
  };
  const reply = await askGroq(BATCH_SYSTEM_PROMPT, batchPrompt(batch), outputReserve(batch.questions.length));
  if (!reply.ok) {
    return {
      ...empty,
      failure: `the model did not answer (${reply.reason})`,
      window: reply.window,
      retryAfterMs: reply.retryAfterMs,
      dailyExhausted: reply.dailyExhausted ?? null,
    };
  }

  const reading = readBatchReply(reply.text, batch);
  const shared = {
    window: reply.window,
    retryAfterMs: null,
    promptTokens: reply.promptTokens,
    completionTokens: reply.completionTokens,
    dailyExhausted: null,
  };

  if (reading.batchProblem) {
    // A reply cut off mid-JSON is not a bad batch, it is a batch too big for
    // the answer to fit. That is a reason to SPLIT it, not to lose it.
    if (reply.truncated && batch.questions.length > 1) {
      return { ...empty, ...shared, failure: null, truncated: true };
    }
    return { ...empty, ...shared, failure: reading.batchProblem, truncated: false };
  }

  const byId = new Map(batch.questions.map((q) => [q.row.id, q]));
  const candidates: Candidate[] = [];
  for (const answer of reading.answers) {
    const question = byId.get(answer.questionId);
    if (question) candidates.push(candidateFrom(question, answer, batch, reply.model));
  }
  for (const bad of reading.refused) {
    const question = byId.get(bad.questionId);
    if (!question) continue;
    candidates.push({
      row: question.row,
      explanation: {
        questionId: question.row.id,
        provenance: "sat_top_ai_draft",
        summaryHtml: "",
        choices: [],
        crossReferenceHtml: question.crossReferenceHtml,
      },
      model: reply.model,
      problems: bad.problems,
      passageSha: batch.passageSha,
      passagePlain: batch.passagePlain,
    });
  }
  for (const note of reading.notes) console.log(`      ! ${note}`);
  for (const id of reading.missing) console.log(`      ? ${id} was not answered at all - left for the next run`);

  return { candidates, failure: null, truncated: reply.truncated, ...shared };
}

// ------------------------------------------------------------------- sample

type SampleEntry = {
  questionId: string;
  sectionId: string;
  correctAnswer: string;
  stemPlain: string;
  choicesPlain: Record<string, string>;
  summaryPlain: string;
  perChoicePlain: Record<string, string>;
  passageSha: string;
  passagePlain: string;
  /** True when the question was declined because it is about a picture nobody read. */
  figureRefused?: boolean;
  /** Set on every declined question, whatever declined it. Absent on a usable draft. */
  refusalReason?: string;
  /** The words each line-reference option points at, as the prompt resolved them. */
  citedOptions?: Record<string, string>;
};

function sampleFrom(candidates: Candidate[]): SampleEntry[] {
  return candidates.map((c) => {
    const cited = resolveCitedOptions(c.row);
    return {
      questionId: c.row.id,
      sectionId: c.row.section_id,
      correctAnswer: c.row.correct_answer ?? "",
      stemPlain: plainText(c.row.stem_html ?? ""),
      choicesPlain: Object.fromEntries((c.row.choices ?? []).map((o) => [o.label, plainText(o.html)])),
      summaryPlain: plainText(c.explanation.summaryHtml),
      perChoicePlain: Object.fromEntries(
        c.explanation.choices.map((o) => [o.label, plainText(o.reasonHtml)])
      ),
      passageSha: c.passageSha,
      passagePlain: c.passagePlain,
      ...(cited.length > 0
        ? { citedOptions: Object.fromEntries(cited.map((o) => [o.label, o.cited ?? "(unresolved)"])) }
        : {}),
      ...(c.problems.length > 0
        ? { figureRefused: c.refusalKind === "figure", refusalReason: c.problems.join(" | ") }
        : {}),
    };
  });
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
  const modelWork: WorkItem[] = [];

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
        passageSha: shaOf(row.stimulus_html),
        passagePlain: passagePlainFor(row).plain,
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

  // THE REFUSALS THAT COST NOTHING, taken before a single token is spent.
  const screened = screenWork(modelWork);
  if (screened.refused.length > 0) {
    const byKind = new Map<string, number>();
    for (const out of screened.refused) byKind.set(out.kind, (byKind.get(out.kind) ?? 0) + 1);
    console.log(`    of those, ${screened.refused.length} are declined before any model is asked:`);
    for (const [kind, count] of [...byKind].sort()) console.log(`      ${count} ${kind}`);
    console.log(`    leaving ${screened.drafted.length} to ask about.`);
  }

  const candidates: Candidate[] = [];
  const crossRefBudget = Math.min(notesOnlyWork.length, options.limit);
  candidates.push(...notesOnlyWork.slice(0, crossRefBudget));

  let modelBudget = Math.max(0, options.limit - candidates.length);
  const maxWaitMs = Math.max(5_000, options.maxWait * 1000);
  const plan = options.notesOnly
    ? []
    : planBatches(screened.drafted, {
        maxQuestions: options.batch,
        tokenCeiling: Math.floor(options.tpm * 0.8),
      });

  // What the same work would have cost one question at a time, over exactly
  // the questions this run is about to do. Printed at the end beside what it
  // actually cost, so the saving is a measurement and not a claim.
  let wouldHaveCost = 0;
  let estimatedCost = 0;
  let spentPromptTokens = 0;
  let spentCompletionTokens = 0;
  let requests = 0;
  let questionsAsked = 0;
  // Set by the circuit breaker below, read after the batching block so the
  // run can explain itself rather than just ending quietly.
  let abandoned: string | null = null;
  let unsentRequests = 0;

  if (plan.length > 0 && modelBudget > 0) {
    const queue: PlannedBatch[] = [];
    for (const batch of plan) {
      if (modelBudget <= 0) break;
      const trimmed = takeFromBatch(batch, modelBudget);
      queue.push(trimmed);
      modelBudget -= trimmed.questions.length;
    }
    const total = queue.reduce((n, b) => n + b.questions.length, 0);
    console.log(
      `\nAsking the model about ${total} question(s) in ${queue.length} request(s) - ` +
        `one passage per request, paced against the token budget the API reports.`
    );

    // The questions this run declined, for the sections it is actually working
    // on, so a refusal can be read beside the drafts rather than only counted.
    const onScreen = new Set(queue.map((b) => b.sectionId));
    for (const out of screened.refused) {
      if (onScreen.has(out.row.section_id)) candidates.push(refusedBeforeAsking(out));
    }

    let window: RateWindow = {
      limitTokens: options.tpm,
      remainingTokens: options.tpm,
      resetAtMs: Date.now() + 60_000,
      measured: false,
    };

    let attemptsOnThisBatch = 0;

    // A RUN THAT IS NOT WORKING MUST STOP, NOT GRIND.
    //
    // On 2026-09-11 a run configured with batches of ten hit the OUTPUT-tokens
    // ceiling on every single request: 265 refusals, zero rows stored - and it
    // still spent the INPUT tokens on each attempt, so it consumed most of that
    // model's 200,000-token daily budget within forty minutes of the UTC reset
    // while producing nothing at all. A 429 is not free.
    //
    // So: if the first few batches all fail and nothing has succeeded yet, the
    // configuration is wrong rather than the connection unlucky, and grinding
    // through the rest of the queue only spends tomorrow's budget too. Once one
    // batch has succeeded the breaker is disarmed for good - by then failures
    // are ordinary weather, and the retry logic above is the right handler.
    const GIVE_UP_AFTER_CONSECUTIVE_FAILURES = 3;
    let failuresBeforeAnySuccess = 0;
    let anythingSucceeded = false;

    while (queue.length > 0) {
      const batch = queue.shift()!;
      const need = estimateBatchTokens(batch);

      // A batch that cannot fit the whole window is split before it is ever
      // sent. One question that cannot fit on its own is sent anyway - there
      // is nothing left to split - and the run says so.
      if (need > window.limitTokens) {
        if (batch.questions.length > 1) {
          console.log(
            `  ${batch.sectionId}: ${need} tokens will not fit a ${window.limitTokens}-token window - splitting`
          );
          queue.unshift(...splitBatch(batch));
          continue;
        }
        console.warn(
          `  ! ${batch.questions[0].row.id} needs about ${need} tokens on its own, more than the ` +
            `${window.limitTokens}-token window. Sending it anyway; a 429 here is expected.`
        );
      }

      const pause = waitForTokens(window, need, Date.now());
      if (pause > 0) {
        console.log(
          `  waiting ${Math.round(pause / 1000)}s: ${window.remainingTokens} tokens left in the window ` +
            `(${window.measured ? "reported by the API" : "assumed"}), this request needs about ${need}`
        );
        await wait(pause);
        window = {
          ...window,
          remainingTokens: window.limitTokens,
          resetAtMs: Date.now() + 60_000,
          measured: false,
        };
      }

      const promptEstimate = estimatePromptTokens(batch);
      const outcome = await draftBatch(batch);
      requests += 1;
      spentPromptTokens += outcome.promptTokens;
      spentCompletionTokens += outcome.completionTokens;
      // The reply knows what the prompt really cost. Every estimate after this
      // one is corrected by it.
      calibrate(promptEstimate, outcome.promptTokens);
      if (outcome.window) window = outcome.window;
      else window = { ...window, remainingTokens: Math.max(0, window.remainingTokens - need) };

      if (outcome.truncated && outcome.candidates.length === 0 && batch.questions.length > 1) {
        console.log(
          `  ${batch.sectionId}: the answer was cut off before it finished - splitting the request and trying again`
        );
        queue.unshift(...splitBatch(batch));
        attemptsOnThisBatch = 0;
        continue;
      }

      if (outcome.dailyExhausted) {
        // NOT A FAILURE, AND NOT SOMETHING TO WAIT OUT. The account's tokens
        // for today are spent on every model in the chain. Everything drafted
        // so far is kept; everything else is exactly where it was, because
        // nothing has been stored that a later run would have to undo.
        console.log("\nGroq's budget for today is spent, so this run stops here. It said:");
        console.log(`  ${outcome.dailyExhausted}`);
        console.log(
          `  ${queue.length + 1} request(s) were not sent. Nothing was lost - run this again ` +
            `when the budget has refilled and it will pick up exactly where it stopped.`
        );
        break;
      }

      if (outcome.failure) {
        // A RATE LIMIT IS NOT A REFUSAL, AND THE DIFFERENCE MATTERS.
        //
        // Only TRANSIENT failures come back here. A draft refused for citing a
        // line number, for being too short, or for answering the wrong
        // question is a real refusal and must stay refused however many times
        // it is asked - retrying those would be asking the model to keep
        // rolling until it slips past a guard.
        if (isTransientFailure({ problems: [outcome.failure] }) && attemptsOnThisBatch < MODEL_RETRIES) {
          // The API's own retry-after where it gave one; otherwise wait for
          // the window it says it will refill.
          const asked = outcome.retryAfterMs ?? Math.max(1_000, window.resetAtMs - Date.now());

          // A WAIT THIS LONG IS NOT A QUEUE, IT IS A REFUSAL. Groq reserves
          // max_tokens against the window when the request arrives, so a
          // request bigger than the whole window is turned away with a
          // "try again in 12m" that no amount of waiting fixes - the same
          // request would be refused again. The answer is a smaller request.
          if (asked > maxWaitMs && batch.questions.length > 1) {
            console.log(
              `  ${batch.sectionId}: the API asks for ${Math.round(asked / 1000)}s, which means this ` +
                `request is too big for the window rather than early - splitting it`
            );
            queue.unshift(...splitBatch(batch));
            attemptsOnThisBatch = 0;
            continue;
          }

          attemptsOnThisBatch += 1;
          // Jitter, so a fleet of retries does not all wake on the same second.
          const backoff = Math.min(asked, maxWaitMs) * (0.9 + Math.random() * 0.4);
          console.log(
            `    ${batch.sectionId}: ${outcome.failure} - waiting ${Math.round(backoff / 1000)}s, ` +
              `try ${attemptsOnThisBatch} of ${MODEL_RETRIES}`
          );
          await wait(backoff);
          queue.unshift(batch);
          continue;
        }
        console.log(`  ${batch.sectionId} (${batch.questions.length}) REFUSED: ${outcome.failure}`);
        attemptsOnThisBatch = 0;
        if (!anythingSucceeded) {
          failuresBeforeAnySuccess += 1;
          if (failuresBeforeAnySuccess >= GIVE_UP_AFTER_CONSECUTIVE_FAILURES) {
            abandoned =
              `${failuresBeforeAnySuccess} batches in a row failed and nothing has been drafted yet. ` +
              `The last reason was: ${outcome.failure}`;
            unsentRequests = queue.length;
            break;
          }
        }
        continue;
      }

      attemptsOnThisBatch = 0;
      anythingSucceeded = true;
      failuresBeforeAnySuccess = 0;
      questionsAsked += batch.questions.length;
      estimatedCost += need;
      for (const question of batch.questions) wouldHaveCost += oneAtATimeTokens(question.row);
      candidates.push(...outcome.candidates);

      const good = outcome.candidates.filter((c) => c.problems.length === 0).length;
      console.log(
        `  ${batch.sectionId} (${batch.questions.length} question(s)): ${good} usable, ` +
          `${outcome.candidates.length - good} refused` +
          (outcome.promptTokens
            ? `, ${outcome.promptTokens} in + ${outcome.completionTokens} out`
            : "")
      );
    }
  }

  if (abandoned) {
    console.log(`\nSTOPPED EARLY. ${abandoned}`);
    console.log(
      "  Nothing here is wrong with the questions - this is the run's settings meeting a ceiling.\n" +
        "  The limit that usually bites is OUTPUT tokens per minute, and it appears ONLY in the\n" +
        "  429 text, never in the response headers. One explanation costs about 500 output tokens,\n" +
        "  so a batch of ten asks for roughly 3,900 against a 1,000-per-minute wall.\n" +
        "  Try a smaller --batch (2 fits; 1 is comfortable), and remember a refused request still\n" +
        "  spends its input tokens against the 200,000-per-day cap."
    );
    if (unsentRequests > 0) {
      console.log(`  ${unsentRequests} request(s) were left unsent, deliberately, to protect the day's budget.`);
    }
  }

  const good = candidates.filter((c) => c.problems.length === 0);
  const refused = candidates.filter((c) => c.problems.length > 0);

  console.log(`\nUsable: ${good.length}   Refused: ${refused.length}`);
  for (const bad of refused) {
    console.log(`  ${bad.row.id}`);
    for (const problem of bad.problems) console.log(`      - ${problem}`);
  }

  if (questionsAsked > 0) {
    const spent = spentPromptTokens + spentCompletionTokens;
    console.log(`\nTOKENS, over the ${questionsAsked} question(s) asked about in ${requests} request(s):`);
    console.log(`  one question per request would have cost about ${wouldHaveCost} (${Math.round(wouldHaveCost / questionsAsked)} per question)`);
    console.log(`  batched, this run estimated                   ${estimatedCost} (${Math.round(estimatedCost / questionsAsked)} per question)`);
    if (spent > 0) {
      console.log(`  batched, the API actually charged             ${spent} (${Math.round(spent / questionsAsked)} per question)`);
      console.log(`    of which ${spentPromptTokens} was the prompt and ${spentCompletionTokens} the answers`);
      console.log(`  that is ${(wouldHaveCost / spent).toFixed(1)}x less than the one-at-a-time shape`);
    }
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

  if (options.sample) {
    // The refusals go in the sample too. A run that declines a question says so
    // where the drafts are read, or the decision cannot be checked by anyone.
    const entries = sampleFrom([...good.filter((c) => c.explanation.summaryHtml), ...refused]);
    mkdirSync(path.dirname(path.resolve(options.sample)), { recursive: true });
    writeFileSync(path.resolve(options.sample), JSON.stringify(entries, null, 2), "utf8");
    const passages = new Set(entries.map((e) => e.passageSha));
    console.log(
      `\nWrote ${entries.length} draft(s) across ${passages.size} passage(s) to ${path.resolve(options.sample)}`
    );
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
  const { error } = await supabase()
    .from("past_paper_explanations")
    .upsert(rows, { onConflict: "question_id" });
  if (error) throw error;
  console.log(`\nStored ${rows.length} SAT TOP explanation(s).`);
}

// Imported by tests/paper-explanation-batching.test.ts, which must not open a
// connection or ask a model anything. Same guard as scripts/verify-past-papers.ts.
if ((process.argv[1] ?? "").replace(/\\/g, "/").endsWith("scripts/generate-paper-explanations.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

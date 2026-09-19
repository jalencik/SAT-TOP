// THE SAT TOP EXPLANATION LAYER FOR PAST PAPERS - one place to look.
//
// THE PROBLEM THIS EXISTS FOR, in the owner's own words: "explanations are not
// long and comprehensive enough, it doesn't include why one choice is correct
// or incorrect".
//
// Measured against the live past_paper_questions table on 2026-09-10, over all
// 571 rows: Reading explanations run a median of 55 words, Writing 26, and the
// per-choice cards on the Past Papers screen render for 91 Math questions and
// for not one of the 397 English ones. Ninety-four Writing explanations are
// under 30 words and eighteen carry the signature of machine translation -
// "Fixed match. Correlate with is about something." is live text a fifteen
// year old reads today.
//
// THE RULE THAT SHAPES EVERYTHING BELOW, and it is the owner's, verbatim:
// never present a generated or re-written explanation as official, as College
// Board wording, or as source wording, and do NOT alter official rationale
// content.
//
// So the design is fixed:
//
//   * Where the source paper wrote an explanation, it wins and is shown first,
//     untouched. Nothing here can edit it - a SAT TOP explanation lives in its
//     OWN table (past_paper_explanations) keyed to the question. There is no
//     code path from this feature to past_paper_questions.rationale_html, and
//     that is a property of the schema, not a promise in a comment.
//   * A SAT TOP explanation may only ADD to it, or fill a gap where the source
//     paper left one.
//   * Everything SAT TOP wrote is badged as SAT TOP's own, in words, next to
//     the text itself, so a student skimming cannot mistake one for the other.
//
// WHY PROVENANCE IS A STORED VALUE AND NOT SOMETHING A READER WORKS OUT. The
// tempting shape is "official is the non-null rationale_html, ours is the
// other column" - provenance by inference. That is exactly the shape that goes
// wrong the first time somebody backfills a column, copies a row, or adds a
// third source. Every row in past_paper_explanations carries `provenance`, it
// is `not null`, and the check constraint's vocabulary contains only values
// that begin sat_top_. The database itself cannot hold a row in this table
// that claims to be the source paper's.
//
// WHY THIS FILE IS PURE. It has no imports at all. That is deliberate: it is
// read by a "use client" component (PaperSectionView), by a CLI script, and by
// tests running under --conditions=react-server. A single server-side import
// here would break the first of those at build time.

// --------------------------------------------------------------- provenance

// The complete vocabulary. Adding "official" here would be the one line that
// breaks the owner's rule, so the migration's check constraint carries the
// same list and tests/paper-explanations.test.ts asserts the two are equal.
//
//   sat_top_ai_draft  - drafted by the model chain in src/lib/groq.ts against
//                       the source paper's own explanation, validated by
//                       validateSatTopExplanation below, and stored with the
//                       model that produced it.
//   sat_top_editor    - written by this codebase with no model involved. The
//                       cross-reference notes are these: pure arithmetic over
//                       the paper's own numbering.
export const SAT_TOP_PROVENANCE = ["sat_top_ai_draft", "sat_top_editor"] as const;
export type SatTopProvenance = (typeof SAT_TOP_PROVENANCE)[number];

export type SatTopChoiceReason = {
  label: string;
  isCorrect: boolean;
  reasonHtml: string;
};

export type SatTopExplanation = {
  questionId: string;
  provenance: SatTopProvenance;
  // Why the keyed answer is the answer. Empty string when the row exists only
  // to carry a cross-reference note.
  summaryHtml: string;
  // One entry per lettered option on screen, or none at all. Never a subset:
  // a partial set is the defect this whole layer exists to fix.
  choices: SatTopChoiceReason[];
  // The one sentence that turns the printed paper's question number into the
  // number printed on this screen. Null when the source text names none.
  crossReferenceHtml: string | null;
  // "WHAT THE SAT IS TESTING": the one transferable lesson, so a student gains
  // something for the NEXT question of this type rather than only for this one.
  // The owner calls this the most valuable line on the screen.
  //
  // Optional rather than merely nullable, and that is deliberate: only the
  // three-role pipeline writes one, every row stored before it has none, and a
  // row that carries nothing here is the ordinary case rather than a defect.
  // Anything reading it must treat absent and null the same way.
  lessonHtml?: string | null;
};

// ------------------------------------------------------------------- badging

// Short enough to sit in a chip beside the text at 375px.
export const SAT_TOP_BADGE_LABEL = "SAT TOP";

// The sentence under it. It has to do two jobs in one line a 13-18 year old
// reading English as a second language will actually read: say who wrote this,
// and say who did not.
export const SAT_TOP_BADGE_NOTE =
  "Written by SAT TOP — not the source paper's words and not College Board's.";

// And the other half of the same honesty. This screen used to print "The
// official explanation does not discuss this option separately" over text that
// is the source PDF's own third-party analysis - src/app/app/past-papers/
// page.tsx records that its authors describe themselves as "an elite of Sat
// teachers from the whole world". Calling that official was the app making a
// claim nobody could support, on the surface whose whole job is fidelity.
export const SOURCE_PAPER_HEADING = "From the source paper";

// THE HEADING OVER THE TAKEAWAY, in the owner's own plain English.
//
// It sits at the very end of the SAT TOP block, under the per-choice reasons,
// because it is the thing a student carries to the next question rather than
// one more remark about this one. Kept here beside the other two strings, not
// inline in the component: this file is the one place the screen's own words
// live, it is the only one a test running under --conditions=react-server can
// import, and a heading that drifts from what the owner asked for is exactly
// the kind of thing nobody notices in a 1,300-line component.
export const SAT_TOP_LESSON_HEADING = "What the SAT is testing";

// THE TWO DOORS ON THE PAST-PAPER EXPLANATION, in the owner's own plain
// English, kept here for the same reason the heading above is.
//
// WHY THERE IS A DOOR AT ALL. His words: "that SAT TOP explanation should
// basically not get open by itself, but you gotta open it with clicking
// another button called 'Explanation by SAT TOP mentors'". The source paper's
// explanation still opens the moment a question is checked - nothing about
// that changed, and nothing here can change it. What used to come with it,
// unasked, was a second block of a different voice, and a student who only
// wanted to see whether they had got it right had to scroll past all of it.
//
// SAT_TOP_OPEN_LABEL IS DICTATION, NOT COPY. It is the owner's sentence,
// word for word, and tests/paper-explanation-disclosure.test.ts asserts the
// exact string rather than a pattern - a label that drifts from what he asked
// for is precisely the kind of thing nobody notices in a 1,400-line component.
export const SAT_TOP_OPEN_LABEL = "Explanation by SAT TOP mentors";

// AND THE WAY OUT, AT THE BOTTOM. "at the end of the explanation there should
// be kinda button where it basically closes all of the explanation you know it
// will be more comfortable for the student to go to the next question solve it
// and analyze it". ALL of it: the source paper's half and SAT TOP's together,
// so the card is back to the state it had before the answer was checked.
//
// At the END, because that is where a student finishes reading. A control only
// at the top of a block is a control you have to scroll back up to reach, on a
// phone, having just read six hundred words.
export const EXPLANATION_CLOSE_LABEL = "Close explanation";

// The same button, the other way round. A closed explanation still holds the
// correct answer and both sets of reasoning, so the press that closes it has to
// be undoable by the press that follows it - a mis-tap must not cost a student
// the only explanation of a question they just got wrong.
export const EXPLANATION_REOPEN_LABEL = "Show the explanation again";

// ------------------------------------------------------------ reading HTML

const ENTITIES: [RegExp, string][] = [
  [/&nbsp;/gi, " "],
  [/&#8217;|&rsquo;|&#39;|&apos;/gi, "'"],
  [/&#8216;|&lsquo;/gi, "'"],
  [/&#8220;|&ldquo;/gi, '"'],
  [/&#8221;|&rdquo;/gi, '"'],
  [/&#8212;|&mdash;/gi, "—"],
  [/&#8211;|&ndash;/gi, "–"],
  [/&amp;/gi, "&"],
  [/&lt;/gi, "<"],
  [/&gt;/gi, ">"],
];

/** The words a student actually reads: markup gone, entities decoded, spaces collapsed. */
export function plainText(html: string): string {
  let text = (html ?? "").replace(/<[^>]*>/g, " ");
  for (const [pattern, replacement] of ENTITIES) text = text.replace(pattern, replacement);
  return text.replace(/\s+/g, " ").trim();
}

export function wordCount(html: string): number {
  const text = plainText(html);
  return text ? text.split(" ").length : 0;
}

// ------------------------------------------------- the line-number guarantee

// THE OWNER'S HARDEST REQUIREMENT: "you gotta make sure to include 100 percent
// correct lines for the passages as well ... as students will be using that to
// actually find answer to some question".
//
// SO NOTHING SAT TOP WRITES CITES A LINE NUMBER. Not "we try not to" - it
// cannot, and here is why that is the right answer rather than a cop-out.
//
// A past-paper passage carries <span class="line-num">N</span> at the word
// where printed line N began, and breakAtLineNumbers (src/lib/mathml.ts) forces
// a rendered break before each one. Those markers were transcribed by hand from
// a scanned PDF. scripts/fix-line-markers-2017.ts is the record of what that is
// worth: 129 markers were re-read off the scan by two independent readers and
// EIGHTEEN of them were sitting beside the wrong line. They have since been
// moved, but the markers are every fifth line at best - the app knows where
// line 5, 10 and 15 begin and has no idea where line 7 does, because the source
// never printed it. A generated "line 7" would therefore be a guess dressed as
// a citation, and a wrong line number is worse than no line number: the student
// trusts it, hunts for it, and cannot find the answer. That is precisely the
// failure the owner is describing.
//
// WHAT REPLACES IT. A SAT TOP explanation QUOTES the passage's own words
// instead, and unverifiableQuotes() below refuses any candidate whose quotation
// is not a literal substring of the passage, the stem or a choice. A quotation
// is checkable by machine before it is stored and findable by eye afterwards;
// a line number is neither.
//
// The rule is enforced three times over, because one enforcement is a habit and
// three is a property: the prompt forbids it, validateSatTopExplanation refuses
// it, and the table's check constraint refuses it. Only the last of those still
// works when somebody writes a row by hand at 2am.
const LINE_CITATION = /\blines?\s+\d/i;

// The same rule as the table states it. Postgres ARE, not JavaScript: \m is a
// word start and [[:space:]] is \s. Exported so the test can assert the
// migration really carries it rather than something that looks similar.
export const LINE_CITATION_SQL = String.raw`'\mlines?[[:space:]]+[0-9]'`;

export function citesALineNumber(text: string): boolean {
  return LINE_CITATION.test(plainText(text));
}

// ------------------------------------------------ is the source text usable?

// The floor under a source explanation before SAT TOP adds anything of its own.
//
// Deliberately not the audit's "under 30 words": a terse grammar explanation
// can be perfectly adequate, and the real problem is not length. It is 40
// because at 40 words the p10 of the Reading bank (30 words) is still caught
// while the Reading median (55) is not, and because the Writing median is 26 -
// that section needs help almost everywhere and this says so honestly rather
// than pretending a threshold discovered it.
export const MIN_USABLE_WORDS = 40;

// THE MACHINE-TRANSLATION SIGNATURE, measured rather than listed.
//
// Run over all 571 live rows these four signals fire on 18 Writing rows and on
// ZERO Reading and ZERO Math rows. That specificity is the point: a detector
// that also flags real prose would push good explanations into the generation
// queue and spend the owner's Groq budget rewriting text that was already fine.
//
// Each signal is a shape, not a string, so the next badly-converted paper is
// caught too:
//   glued-punct  "meticulous,super-rigorous: strict,C:precise" - a comma or
//                colon with letters hard against both sides, twice or more.
//   repeated     "third-person sing sing number", "usually usually" - a word
//                immediately repeated.
//   doubled      'the [3] ""vastity of the them"' - a doubled quotation mark.
//   glued-period "sth.be done by something" - a full stop with no space.
export function garbleSignals(text: string): string[] {
  const signals: string[] = [];
  const glued = [...text.matchAll(/[A-Za-z][,:][A-Za-z]/g)].length;
  if (glued >= 2) signals.push(`glued-punctuation:${glued}`);
  const repeated = [...text.matchAll(/\b([A-Za-z]{2,})\s+\1\b/gi)].length;
  if (repeated >= 1) signals.push(`repeated-word:${repeated}`);
  if (/['’]{2}|["”]{2}/.test(text)) signals.push("doubled-quote");
  const gluedPeriod = [...text.matchAll(/[a-z]\.[a-z]{2,}/g)].length;
  if (gluedPeriod >= 1) signals.push(`glued-period:${gluedPeriod}`);
  return signals;
}

export function looksGarbled(text: string): boolean {
  return garbleSignals(text).length > 0;
}

// DOES THE SOURCE TEXT ALREADY GIVE A REASON FOR EVERY OPTION?
//
// This does NOT decide whether anything is generated - what a student SEES is
// what matters, and on this screen they see one undifferentiated paragraph.
// It exists so the generator can report a number the owner should act on
// before spending anything: measured over the live bank, a large minority of
// Reading explanations already say "Choice A is wrong because...", and the only
// reason those sentences never reach the screen as cards is that CHOICE_MARKER
// in src/lib/rationale-parse.ts accepts "is incorrect" and "is the best answer"
// but not "is wrong". Widening that regex would show material that is already
// paid for, already the source paper's own words, and costs no model call at
// all. That is a cheaper fix than this whole layer, for those questions, and
// the run says so out loud rather than quietly generating over the top of them.
export function namesEveryOption(rationaleHtml: string, choiceLabels: string[]): boolean {
  if (choiceLabels.length === 0) return false;
  const text = plainText(rationaleHtml);
  const mentioned = new Set<string>();
  // "Choices A, B, and C are incorrect" is one reference to three options and
  // is the commonest shape in the bank, so the connector has to swallow the
  // "and" before the next letter is looked for - otherwise the A of "and" is
  // read as an option letter and the real C is dropped.
  for (const match of text.matchAll(
    /\b(?:choice|option|select|answer)s?\s+([A-D](?:(?:\s*,\s*(?:and\s+)?|\s+(?:and|or)\s+)[A-D])*)\b/gi
  )) {
    for (const letter of match[1].match(/[A-D]/gi) ?? []) mentioned.add(letter.toUpperCase());
  }
  return choiceLabels.every((label) => mentioned.has(label.toUpperCase()));
}

// Does this question need SAT TOP to write anything at all?
//
// `perChoiceSegmented` is the caller's answer to "did parseRationale manage to
// cut this into a card per option?" - passed in rather than computed here so
// this file stays free of imports, and because it is the one input that is
// genuinely about the renderer rather than about the text.
export function needsSatTopExplanation({
  rationaleHtml,
  perChoiceSegmented,
}: {
  rationaleHtml: string;
  perChoiceSegmented: boolean;
}): boolean {
  // The owner's complaint in one line: no reason per option. This is true of
  // every English past-paper question in the bank.
  if (!perChoiceSegmented) return true;
  if (wordCount(rationaleHtml) < MIN_USABLE_WORDS) return true;
  return looksGarbled(plainText(rationaleHtml));
}

// -------------------------------------------------------- cross references

// "Select A — explained in detail under question 29." A student on that screen
// is looking at questions 1 to 10, and question 29 is nowhere.
//
// It is not a typo. The printed Reading Test numbers all 52 of its questions in
// one run across five passages; this screen numbers each passage from 1,
// because a passage is what it shows. So "question 29" is the booklet's number
// for a question that is on the screen, under a different number.
//
// The translation is arithmetic, and it is CHECKED rather than trusted: the
// offset comes from the paper's own section order, and a reference is only ever
// rewritten when the number it lands on is a position that actually exists in
// that section. Anything else is reported unresolved and nothing is written.
// Fourteen references in the live bank need this; all fourteen resolve.

export type BookletSection = {
  id: string;
  sourcePageStart: number;
  positions: number[];
};

/**
 * How much to add to a position on screen to get the printed booklet's number.
 *
 * Zero for every section of a subject whose positions already run through the
 * paper - which is what the Writing sections do (p1 1-11, p2 12-22, p3 23-33,
 * p4 34-44), so they need no translation and get none.
 */
export function bookletOffsets(sections: BookletSection[]): Map<string, number> {
  const offsets = new Map<string, number>();
  const ordered = [...sections].sort((a, b) => a.sourcePageStart - b.sourcePageStart);
  // If any section starts somewhere other than 1, the positions are already the
  // booklet's own numbers and shifting them would invent a second numbering.
  const renumberedPerSection = ordered.every((s) => Math.min(...s.positions) === 1);
  let running = 0;
  for (const section of ordered) {
    offsets.set(section.id, renumberedPerSection ? running : 0);
    running += Math.max(...section.positions);
  }
  return offsets;
}

export type CrossReference = { booklet: number; onScreen: number };

export function resolveCrossReferences({
  rationaleHtml,
  offset,
  positionsOnScreen,
}: {
  rationaleHtml: string;
  offset: number;
  positionsOnScreen: number[];
}): { resolved: CrossReference[]; unresolved: number[] } {
  const text = plainText(rationaleHtml);
  // "(for questions 14 and 15)" is one reference to two numbers, and an
  // expression that stopped at the first digit found the 14 and silently left
  // the 15 dangling on the screen - which is the whole defect, half fixed.
  const named = [
    ...new Set(
      [...text.matchAll(/\bquestions?\s+(\d+(?:\s*(?:,|and)\s*\d+)*)/gi)].flatMap((m) =>
        m[1].split(/\s*(?:,|and)\s*/).map(Number)
      )
    ),
  ];
  const onScreen = new Set(positionsOnScreen);
  const resolved: CrossReference[] = [];
  const unresolved: number[] = [];
  for (const booklet of named) {
    // Already a number the student can see. Nothing to say.
    if (onScreen.has(booklet)) continue;
    const mapped = booklet - offset;
    if (offset > 0 && onScreen.has(mapped)) resolved.push({ booklet, onScreen: mapped });
    else unresolved.push(booklet);
  }
  return { resolved, unresolved };
}

/**
 * The note itself. Names BOTH numbers - the one printed above it and the one
 * printed on the card - because a student who has already started hunting for
 * "29" needs to be met where they are.
 */
export function crossReferenceNoteHtml(refs: CrossReference[]): string | null {
  if (refs.length === 0) return null;
  const list = (values: number[]): string =>
    values.length === 1
      ? String(values[0])
      : `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
  const ordered = [...refs].sort((a, b) => a.booklet - b.booklet);
  const said =
    ordered.length === 1
      ? `question ${ordered[0].booklet} is question ${ordered[0].onScreen} here`
      : `questions ${list(ordered.map((r) => r.booklet))} are questions ${list(
          ordered.map((r) => r.onScreen)
        )} here`;
  return (
    `<p>The explanation above uses the printed paper's own question numbers, which run ` +
    `straight through all of its passages. This screen numbers each passage from 1, so ${said}.</p>`
  );
}

// ------------------------------------------------------------- quotations

// A quotation is the substitute for a line number, so it has to be real.
// Everything between quotation marks in a SAT TOP explanation is checked
// against the passage, the stem and the choices before the row is stored.
const QUOTE = /["“]([^"”]{4,})["”]/g;

// THE MARKERS ARE FURNITURE, NOT WORDS.
//
// A passage carries <span class="q-num">23</span> at the place question 23 is
// about and <span class="line-num">5</span> where printed line 5 began. Both
// are drawn as small chips, and a student reading the sentence reads straight
// through them. Strip the tags naively and the digits are left standing in the
// middle of the prose - "Scientists 23 are long believing" - so a perfectly
// honest quotation of "Scientists are long believing" fails to match its own
// passage. That is not a bad quotation; it is a bad haystack, and it refused
// two of the first three real drafts before this existed.
const PASSAGE_MARKER = /<span class="(?:line-num|q-num)">\s*\d+\s*<\/span>/g;

/** The passage with its number chips taken out: the sentence as it reads. */
export function withoutPassageMarkers(html: string): string {
  return (html ?? "").replace(PASSAGE_MARKER, "");
}

// WHAT IS FOLDED HERE, AND WHY IT IS NOT A LOOSENING.
//
// Every fold below is applied to BOTH sides - the quotation and the passage -
// so a quotation still has to be genuinely in the source to survive. It only
// stops the check failing on typography, and two of the refusals in the dry run
// of 2026-09-11 were exactly that:
//
//   U+2011, the non-breaking hyphen. The bank contains none; a model types one
//   inside a quotation where the passage has a plain hyphen, and the whole
//   hyphen family is now one character here.
//
//   "Lincoln ,". Stripping <em> leaves a space in front of the comma, because
//   plainText replaces a tag with a space. 22 of the 39 English passages carry
//   an artefact like it - "drama <em>Lincoln</em>, a film" is live text - so an
//   honest quotation across it was refused. The gap in front of punctuation is
//   closed on both sides.
const forComparison = (s: string): string =>
  plainText(withoutPassageMarkers(s))
    .toLowerCase()
    .replace(/[‘’ʼ´`']/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();

export function unverifiableQuotes(html: string, sources: string[]): string[] {
  // Joined with a NEWLINE, and that is load-bearing rather than cosmetic.
  // forComparison collapses every run of whitespace to a single space, so
  // nothing it returns - neither side of the comparison - can contain one.
  // A quotation therefore cannot be "verified" by straddling the join
  // between two sources, which is the only thing this separator has to do.
  //
  // It used to be a raw 0x00 byte, which worked and was invisible: the line
  // read as join("   ") in every editor, and grep called this whole file
  // BINARY and skipped it - so the file holding the rules of this layer was
  // the one file a search of the codebase could never find. tests/paper-
  // explanations.test.ts now fails on any control byte in it.
  const haystack = sources.map(forComparison).join("\n");
  const bad: string[] = [];
  for (const match of plainText(html).matchAll(QUOTE)) {
    const quoted = match[1].trim();
    // Punctuation at either END belongs to the sentence around the quotation,
    // not to the words being quoted - a comma tucked inside the closing
    // quotation mark is the commonest of them. The words themselves are
    // untouched, so an invented quotation is refused exactly as before.
    const needle = forComparison(quoted)
      .replace(/^[.,;:!?'"\s]+/, "")
      .replace(/[.,;:!?'"\s]+$/, "");
    if (!needle) continue;
    if (!haystack.includes(needle)) bad.push(quoted);
  }
  return bad;
}

// ------------------------------------------------------------- validation

// The floor under SAT TOP's own summary. A SAT TOP explanation that is as thin
// as the one it was written to make up for has no reason to exist, and would
// spend the owner's Groq budget to add a second short paragraph under a short
// paragraph. 160 characters is roughly 28 words - above the Writing bank's
// 26-word median, which is the bar being cleared.
export const MIN_SAT_TOP_SUMMARY_CHARS = 160;

// And under each option's reason. "Wrong." is not a reason.
export const MIN_SAT_TOP_REASON_CHARS = 40;

export type SatTopContext = {
  correctAnswer: string;
  // The options actually printed on screen. Empty for a grid-in.
  choiceLabels: string[];
  // The passage, the stem and the choices: everything a quotation is allowed
  // to have come from.
  sources: string[];
};

/**
 * THE ONE GATE. Every row written by scripts/generate-paper-explanations.ts
 * passes through here first, and an empty array is the only thing that lets it
 * through. Returns human sentences rather than codes because the owner is the
 * one who reads the run's output.
 */
export function validateSatTopExplanation(
  candidate: SatTopExplanation,
  context: SatTopContext
): string[] {
  const problems: string[] = [];

  if (!candidate.questionId) problems.push("the row names no question");

  if (!(SAT_TOP_PROVENANCE as readonly string[]).includes(candidate.provenance)) {
    problems.push(
      `provenance "${candidate.provenance}" is not one SAT TOP may claim (${SAT_TOP_PROVENANCE.join(", ")})`
    );
  }

  const written: [string, string][] = [
    ["summary", candidate.summaryHtml],
    ...(candidate.crossReferenceHtml ? ([["cross-reference note", candidate.crossReferenceHtml]] as [string, string][]) : []),
    // The lesson is SAT TOP's words like every other line here, so it answers to
    // the same two rules: it may not cite a line number, and every quotation in
    // it has to be really in the passage. A takeaway is the sentence a student
    // is most likely to memorise, which makes it the worst place to be wrong.
    ...(candidate.lessonHtml ? ([["lesson", candidate.lessonHtml]] as [string, string][]) : []),
    ...candidate.choices.map((c) => [`reason for ${c.label}`, c.reasonHtml] as [string, string]),
  ];

  for (const [where, html] of written) {
    if (citesALineNumber(html)) {
      problems.push(
        `the ${where} cites a line number, and SAT TOP never does - quote the passage's words instead`
      );
    }
    const invented = unverifiableQuotes(html, context.sources);
    for (const quote of invented) {
      problems.push(`the ${where} quotes "${quote}", which is not in the passage, the question or the options`);
    }
  }

  if (candidate.summaryHtml) {
    const length = plainText(candidate.summaryHtml).length;
    if (length < MIN_SAT_TOP_SUMMARY_CHARS) {
      problems.push(
        `the summary is ${length} characters; a SAT TOP explanation must reach ${MIN_SAT_TOP_SUMMARY_CHARS}`
      );
    }
  }

  if (context.choiceLabels.length > 0 && candidate.choices.length > 0) {
    const given = candidate.choices.map((c) => c.label);
    const missing = context.choiceLabels.filter((l) => !given.includes(l));
    const extra = given.filter((l) => !context.choiceLabels.includes(l));
    if (missing.length > 0) {
      problems.push(`no reason was given for ${missing.join(", ")}; every option on screen gets one or none does`);
    }
    if (extra.length > 0) problems.push(`a reason was given for ${extra.join(", ")}, which is not on screen`);

    const flagged = candidate.choices.filter((c) => c.isCorrect).map((c) => c.label);
    if (flagged.length !== 1 || flagged[0] !== context.correctAnswer) {
      problems.push(
        `SAT TOP calls ${flagged.join(", ") || "nothing"} correct and the answer key says ${context.correctAnswer}`
      );
    }
    for (const choice of candidate.choices) {
      const length = plainText(choice.reasonHtml).length;
      if (length < MIN_SAT_TOP_REASON_CHARS) {
        problems.push(
          `the reason for ${choice.label} is ${length} characters; each option needs at least ${MIN_SAT_TOP_REASON_CHARS}`
        );
      }
    }
  } else if (context.choiceLabels.length > 0 && !candidate.crossReferenceHtml) {
    problems.push("no reason was given for any option, which is the whole point of this layer");
  }

  if (!candidate.summaryHtml && candidate.choices.length === 0 && !candidate.crossReferenceHtml) {
    problems.push("the row says nothing at all");
  }

  return problems;
}

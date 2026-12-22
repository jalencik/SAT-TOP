// Turns the ONE official rationale each question already carries into the
// pieces the explanation panel draws: a card per answer choice, and numbered
// steps for the correct one.
//
// CLAUDE.md is absolute about this: "Official rationales already exist for 100%
// of questions. Show them. AI never replaces them." So every string this file
// produces is a SLICE of the official rationale HTML - never a paraphrase,
// never generated, never reordered in a way that changes meaning. If the shape
// of a rationale is not recognised, `parsed` comes back false and the caller
// shows the whole official text exactly as it always did. Failing to segment
// costs a nicer layout; it never costs the student the explanation.
//
// This runs in the browser, on data the question screen already has. It makes
// no network call, needs no API key and cannot be rate limited - which is why
// the panel keeps working perfectly when the AI ceiling is spent.
//
// WHY REGEX AND NOT A MODEL
//
// Measured against all 2,880 multiple-choice questions in the live bank:
//   99.8% of Math rationales open with "Choice <X> is correct."
//   99.9% of R&W rationales open with "Choice <X> is the best answer"
//   95.6% carry at least one "Choice <X> is incorrect" segment
//   92.5% carry one for every distractor
// That is a machine-written corpus with a fixed grammar, not prose. A parser
// is exact, free and instant on it; a model would be approximate, costly and
// slow, and would occasionally invent a reason the College Board never gave.

export type ChoiceExplanation = {
  label: string;
  isCorrect: boolean;
  // The official rationale's own sentence about this choice, minus the
  // "Choice A is incorrect" preamble the card's heading already says. Null when
  // the rationale never singled this choice out - the card then says so rather
  // than inventing a reason.
  reasonHtml: string | null;
};

// A highlighted quotation from the question stem: the sentence the step is
// working on, split so the caller can mark the middle part.
export type StepQuote = { before: string; match: string; after: string };

export type ExplanationStep = {
  number: number;
  title: string;
  bodyHtml: string;
  quote: StepQuote | null;
};

export type ParsedRationale = {
  choices: ChoiceExplanation[];
  steps: ExplanationStep[];
  // True when the "Choice X is correct" grammar was found. False means the
  // caller must fall back to rendering the whole rationale untouched.
  parsed: boolean;
  // TWO ROWS IN THE BANK NAME A DIFFERENT LETTER AS CORRECT THAN THE KEY DOES.
  //
  // 610781bd-312c-4ee8-b488-02beef6bb456 (key A) opens "Choice D is correct"
  // and closes "Choices A, B, and C are incorrect";
  // b77ba45d-6acc-4b11-b5f2-81b7b6546fd9 (key B) opens "Choice C is correct".
  //
  // Both keys are RIGHT and both rationales are RIGHT: only the letters are
  // stale, left over from an option ordering the bank no longer uses. 610781bd
  // says in prose "the point (-4, 0)", which is exactly what choice A shows on
  // screen; b77ba45d derives "b = 5", and choice B is 5. So neither the answer
  // key nor the rationale text may be touched - and the student must not be
  // shown, under the words "Official explanation", a letter that contradicts
  // the tick they just got.
  //
  // `parsed: false` alone could not say this: it is also what an unrecognised
  // grammar returns, and the caller cannot tell the two apart. This flag does,
  // so the caller can print the official prose with a line about its letters
  // instead of printing a flat contradiction.
  letterMismatch: boolean;
};

// Does the caller still have to print the whole official rationale itself?
//
// It always did whenever `steps` was empty, and that quietly doubled the sheet
// on 449 bank questions: their working is a single sentence, which is below
// MIN_STEPS, so `steps` came back empty even though the parse SUCCEEDED and the
// correct answer's card had already shown that very sentence. The student read
// the card, scrolled, and met the same words again inside a longer paragraph.
//
// The rule is about content, not layout, which is why it lives here beside the
// parse rather than in a component: print the official text whole exactly when
// nothing else on the panel is carrying it.
export function needsWholeRationale(parsed: ParsedRationale): boolean {
  // Numbered steps already are the official text, in order. This covers
  // student-produced-response questions too, which get steps with parsed:false.
  if (parsed.steps.length > 0) return false;
  // Nothing was recognised - the whole rationale is all there is to show.
  if (!parsed.parsed) return true;
  // Parsed, but too short to number. The choice cards carry it, as long as the
  // correct answer actually got a reason; if it did not, a blank panel would be
  // the alternative, and the official paragraph beats a blank every time.
  return !parsed.choices.some((choice) => choice.isCorrect && choice.reasonHtml);
}

// CLAUDE.md: "Yellow appears at most twice per screen." The owner asked for the
// key phrase of each step's quotation highlighted in yellow, and a six-step
// explanation would put six on screen. Two it is - and the first steps are
// where the quotation earns its place anyway, because that is where a student
// is still working out which part of the question matters.
const MAX_HIGHLIGHTED_STEPS = 2;

// Fewer steps than this and numbering them adds nothing over the paragraph the
// rationale already is.
const MIN_STEPS = 2;

// More than this and the panel stops being a set of steps and becomes a wall
// with numbers down the side. The longest rationale in the live bank splits
// into 24 sentences; past the ceiling, adjacent sentences are grouped under one
// number. Nothing is dropped or rewritten - the same official text is shown,
// with fewer headings over it.
const MAX_STEPS = 8;

// A "quoted sentence of the question" has to be readable at a glance. Figure
// questions carry a paragraph-long alt description as one sentence, and
// highlighting a phrase in the middle of 400 characters helps nobody.
const MAX_QUOTE_CHARS = 260;

// A SPACE IN THIS CORPUS IS NOT ALWAYS A SPACE.
//
// findMarkers runs on the RAW rationale HTML, and JS `\s` matches the character
// U+00A0 but not the six literal characters `&nbsp;`. Six live rows spell a
// space inside the marker itself as that entity, measured over all 3,287 rows:
//   "Choice&nbsp;B is incorrect"        56a86147, c344bb34
//   "Choice C&nbsp;is incorrect"        35add8a9 (and its D marker)
//   "Choices A and B are&nbsp;incorrect" 84c39d57
//   "Choice A&nbsp;is the best answer"  20ab53a7
//   "Choice A is&nbsp;the best answer"  cea5f5ab
// On 35add8a9 that cost a student the truth: C's and D's markers were invisible,
// so their reasons were welded onto the end of B's card and the panel told the
// student the official explanation gave no reason for C - which it plainly did.
//
// One further row, 351701f2, writes "Choice B incorrect" with no verb at all,
// so `is|are` is optional. That widening is only safe because of the trailing
// \b: without it "Choice A correctly identifies..." would be read as a marker
// saying A is correct, and the sentence would be eaten as a reason.
//
// Matching happens on the untouched HTML, never on a normalised copy, so every
// index this yields still points into the original string and every slice taken
// from it is byte-identical to the official rationale.
//
// Measured before and after over the whole bank: 0 markers lost, 7 gained -
// exactly the seven above.
//
// AND ONE MORE VERDICT WORD: "wrong".
//
// The past papers are a different corpus from the digital bank and they say it
// differently. Measured over all 571 live past_paper_questions rows on
// 2026-09-10: 52 rationales write "Choice A is wrong" rather than "Choice A is
// incorrect", 156 markers in all, and not one of them was visible here. Over
// all 3,287 digital-bank rows the spelling does not occur once, which is why
// this widening cannot move that surface - measured, not assumed: every one of
// those 3,287 parses is byte-identical before and after.
//
// The trap it brings with it is "wrongly", and it is in the live data:
// 2017-10-usa-reading-p1 question 2 writes "Choice C wrongly turns the lesson
// into one about material reward." The trailing \b is what keeps that out, the
// same way it keeps out "correctly" and "incorrectly" - the verdict has to end
// where the word ends.
//
// The OTHER half of adding it is NOT_CORRECT below. A verdict word that is not
// listed there is read as a verdict of CORRECT, and "Choice A is wrong" read as
// "A is the answer" would be the worst bug this file could carry.
const MARKER_SPACE = String.raw`(?:\s|&nbsp;|&#160;|&#xa0;)`;
const CHOICE_MARKER = new RegExp(
  `Choices?${MARKER_SPACE}+([A-D])` +
    `(?:${MARKER_SPACE}*,${MARKER_SPACE}*([A-D]))?` +
    `(?:${MARKER_SPACE}*,?${MARKER_SPACE}*and${MARKER_SPACE}+([A-D]))?` +
    `${MARKER_SPACE}+(?:(?:is|are)${MARKER_SPACE}+)?` +
    `(the best answer|correct|incorrect|wrong)\\b`,
  "gi"
);

// The verdicts that REJECT an option. Everything else CHOICE_MARKER can match
// endorses it. Kept as a list beside the regex rather than as a comparison
// buried in findMarkers, because the two must be edited together: a verdict
// word added to the regex and forgotten here silently becomes an endorsement.
const NOT_CORRECT = new Set(["incorrect", "wrong"]);

// ------------------------------------------------------------ html plumbing

// Void elements never need closing, so they must not go on the open-tag stack.
const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

// Slicing an HTML string at a sentence boundary lands in the middle of a
// paragraph as often as not, which leaves a fragment opening with a stray
// </p> and closing with an unclosed <em>. Browsers paper over some of that and
// mangle the rest, so every fragment is repaired before it is rendered:
// unmatched closing tags at the front are dropped, and anything still open at
// the end is closed in order.
function balanceHtml(fragment: string): string {
  const open: string[] = [];
  let out = "";
  let cursor = 0;
  const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(fragment)) !== null) {
    const [full, closing, rawName, , selfClose] = match;
    const name = rawName.toLowerCase();
    out += fragment.slice(cursor, match.index);
    cursor = match.index + full.length;

    if (closing) {
      const at = open.lastIndexOf(name);
      // A closing tag whose opener was sliced away belongs to the previous
      // fragment. Dropping it is the only repair that cannot corrupt what
      // follows.
      if (at === -1) continue;
      // Close anything left dangling inside it, innermost first.
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }

    out += full;
    if (!selfClose && !VOID_TAGS.has(name)) open.push(name);
  }
  out += fragment.slice(cursor);
  while (open.length > 0) out += `</${open.pop()}>`;
  return out.trim();
}

// Plain text for matching and scoring only - never for display. <math> is
// replaced by its alttext, which is the human-readable form College Board
// already ships ("StartFraction 4 Over 5 EndFraction"), so a step about
// four-fifths does not degrade to the string "4 5".
export function htmlToPlainText(html: string): string {
  return html
    // <style> and <script> hold code, not prose, and stripping only their tags
    // leaves the code behind as text. Found by running this parser over the
    // whole live bank: figure questions ship an inline stylesheet, and the
    // quotation under Step 1 was reading
    // "*{stroke-linecap:butt;stroke-linejoin:round;} For the first line...".
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<math[^>]*alttext="([^"]*)"[\s\S]*?<\/math>/gi, " $1 ")
    .replace(/<math[\s\S]*?<\/math>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'")
    // Anything left is a named or numeric entity this matcher has no use for
    // (&mdash;, &hellip;, &#8203;). Left in place they become content words -
    // "rsquo" scored as a shared keyword between a step and the stem, which is
    // how a quotation gets highlighted for the wrong reason.
    .replace(/&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// A FULL STOP THAT ENDS NO SENTENCE: "Mr. Ely", "Arturo A. Schomburg", "A.D.
// Carson". Cutting there showed half a name as a step of its own.
//
// "the area of square B. Therefore ..." looks the same up to the full stop, so a
// single letter is judged by what comes after it: a name goes on with a name, a
// new sentence starts with one of the words below. Getting it wrong the other
// way only leaves two sentences in one step.
const TITLE = /(?:^|[^A-Za-z])(?:Mr|Mrs|Ms|Dr|St|Prof)$/;
const INITIAL = /(?:^|[^A-Za-z])[A-Z]$/;
const OPENS_A_SENTENCE =
  /^(?:[A-Z][a-z]+ing|A|An|According|Additionally|As|Because|But|By|For|From|Furthermore|Hence|However|If|In|It|Let|Moreover|Next|Nothing|On|Only|Since|So|Some|That|The|Then|There|Therefore|These|This|Thus|To|When|Which|While)(?![A-Za-z.])/;

function isInsideName(before: string, after: string): boolean {
  const text = before.replace(/<[^>]*>/g, "");
  if (TITLE.test(text)) return true;
  return INITIAL.test(text) && !OPENS_A_SENTENCE.test(after);
}

// Sentence boundaries in HTML, found without a DOM. A full stop only counts
// when it is outside every tag, outside every <math> block (where "3.5" and
// "x sub 1." are everywhere), and followed by whitespace and something that
// starts a sentence.
function splitHtmlSentences(html: string): string[] {
  const cuts: number[] = [];
  let inTag = false;
  let mathDepth = 0;
  for (let i = 0; i < html.length; i++) {
    const ch = html[i];
    if (ch === "<") {
      inTag = true;
      if (/^<math[\s>]/i.test(html.slice(i, i + 6))) mathDepth++;
      else if (/^<\/math>/i.test(html.slice(i, i + 7))) mathDepth = Math.max(0, mathDepth - 1);
      continue;
    }
    if (ch === ">") {
      inTag = false;
      continue;
    }
    if (inTag || mathDepth > 0 || ch !== ".") continue;

    // Skip the whitespace and any tags sitting between this stop and the next
    // real character, then insist that character opens a sentence.
    let j = i + 1;
    if (j >= html.length) break;
    if (!/[\s]/.test(html[j])) continue;
    while (j < html.length && (/\s/.test(html[j]) || html[j] === "<")) {
      if (html[j] === "<") {
        const close = html.indexOf(">", j);
        if (close === -1) break;
        j = close + 1;
      } else j++;
    }
    if (j >= html.length) break;
    if (!/[A-Z]/.test(html[j])) continue;
    if (isInsideName(html.slice(Math.max(0, i - 40), i), html.slice(j, j + 40))) continue;
    cuts.push(i + 1);
  }

  const out: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    out.push(html.slice(start, cut));
    start = cut;
  }
  out.push(html.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

// ------------------------------------------------------------- step titles

// A step is LABELLED from the verb the rationale already used, never described
// in words the College Board did not write. "Substituting 8 for x..." becomes
// "Substitute", which is a heading for their sentence, not a replacement of it.
const VERB_LABELS: [RegExp, string][] = [
  [/^substitut/i, "Substitute the values"],
  [/^add/i, "Add to both sides"],
  [/^subtract/i, "Subtract from both sides"],
  [/^multiply|^multiplying/i, "Multiply both sides"],
  [/^divid/i, "Divide both sides"],
  [/^solv/i, "Solve for the variable"],
  [/^simplif/i, "Simplify"],
  [/^factor/i, "Factor the expression"],
  [/^expand/i, "Expand the expression"],
  [/^combin/i, "Combine like terms"],
  [/^squar/i, "Square both sides"],
  [/^appl/i, "Apply the rule"],
  [/^tak/i, "Take the value"],
  [/^let\b/i, "Set it up"],
  [/^(therefore|thus|so\b|it follows|hence)/i, "Reach the answer"],
  [/^(since|because)\b/i, "Use what is given"],
  [/^(note|notice|observe)/i, "Notice this"],
  [/^it(?:'|&#39;|&apos;)?s given/i, "Use what is given"],
  [/^(one of )?the (line|graph|figure|table|point|curve)/i, "Read the figure"],
  [/^(when|if)\b/i, "Consider the case"],
];

// The first step is nearly always the rationale stating the rule or formula it
// is about to use, which is exactly the owner's "Step 1: Identify the equation".
const SETUP_HINT = /\b(equation|formula|form|defined by|represents|where|expression|function)\b/i;

function titleForStep(plain: string, index: number): string {
  for (const [pattern, label] of VERB_LABELS) {
    if (pattern.test(plain)) return label;
  }
  if (index === 0 && SETUP_HINT.test(plain)) return "Identify the equation";
  if (index === 0) return "Start from the question";
  return "Work it through";
}

// ------------------------------------------------------------ the quotation

// Words too common to prove two sentences are about the same thing.
const STOPWORDS = new Set([
  "the", "and", "that", "this", "with", "from", "have", "has", "was", "were",
  "for", "are", "which", "what", "when", "where", "then", "than", "into",
  "each", "such", "used", "using", "given", "gives", "shown", "there", "their",
  "value", "values", "following", "above", "below", "both", "also", "will",
  "would", "could", "does", "been", "being", "them", "they", "some", "more",
  "most", "must", "only", "other", "over", "same", "these", "those", "very",
  "equation", "equations", "expression", "number", "numbers",
]);

function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []).filter((w) => !STOPWORDS.has(w));
}

// Finds the sentence of the question the step is working on, and the longest
// run of words inside it that the step also uses. Both come straight out of the
// question - nothing here is written, only located.
function quoteFor(stepPlain: string, stemSentences: string[]): StepQuote | null {
  const stepWords = new Set(contentWords(stepPlain));
  if (stepWords.size === 0) return null;

  let best: { sentence: string; score: number } | null = null;
  for (const sentence of stemSentences) {
    if (sentence.length > MAX_QUOTE_CHARS) continue;
    const words = contentWords(sentence);
    if (words.length === 0) continue;
    const score = words.filter((w) => stepWords.has(w)).length;
    if (!best || score > best.score) best = { sentence, score };
  }
  // Two shared content words is the floor. One is a coincidence, and a
  // coincidence highlighted in yellow reads as the app misunderstanding the
  // question - worse than showing no quotation at all.
  if (!best || best.score < 2) return null;

  // The key phrase is the longest unbroken run of shared words in that
  // sentence, located by walking its tokens with their offsets.
  const tokens = [...best.sentence.matchAll(/[A-Za-z][A-Za-z-]*/g)];
  let runStart = -1;
  let runEnd = -1;
  let bestStart = -1;
  let bestEnd = -1;
  for (const token of tokens) {
    const word = token[0].toLowerCase();
    const shared = stepWords.has(word) && !STOPWORDS.has(word) && word.length > 3;
    if (shared) {
      if (runStart === -1) runStart = token.index!;
      runEnd = token.index! + token[0].length;
      if (bestStart === -1 || runEnd - runStart > bestEnd - bestStart) {
        bestStart = runStart;
        bestEnd = runEnd;
      }
    } else if (runEnd !== -1 && token.index! - runEnd > 24) {
      // A long gap ends the run; a short one (a couple of connecting words) is
      // allowed to sit inside the highlight so it reads as a phrase.
      runStart = -1;
      runEnd = -1;
    }
  }
  if (bestStart === -1) return null;

  return {
    before: best.sentence.slice(0, bestStart),
    match: best.sentence.slice(bestStart, bestEnd),
    after: best.sentence.slice(bestEnd),
  };
}

// --------------------------------------------------------------- the parser

// Keeps every sentence and every word, just under fewer numbers. Evenly sized
// groups rather than "first 8 then a lump", because the last third of a
// rationale is where the actual answer lands and burying it under one heading
// would be the worst possible place to compress.
function groupSentences(sentences: string[], maxGroups: number): string[] {
  if (sentences.length <= maxGroups) return sentences;
  const perGroup = Math.ceil(sentences.length / maxGroups);
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += perGroup) {
    out.push(sentences.slice(i, i + perGroup).join(" "));
  }
  return out;
}

type Marker = { index: number; length: number; letters: string[]; correct: boolean };

function findMarkers(html: string): Marker[] {
  const markers: Marker[] = [];
  CHOICE_MARKER.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CHOICE_MARKER.exec(html)) !== null) {
    const letters = [match[1], match[2], match[3]].filter(Boolean).map((l) => l.toUpperCase());
    markers.push({
      index: match.index,
      length: match[0].length,
      letters,
      correct: !NOT_CORRECT.has(match[4].toLowerCase()),
    });
  }
  return markers;
}

// Trims the connective the marker left behind, so the card reads as a reason
// rather than a fragment: "and may result from a calculation error." becomes
// "may result from a calculation error."
//
// ONLY FOR TEXT THAT STARTS RIGHT AFTER A MARKER. Any other sentence is whole,
// and its first word is part of the official explanation: "Since 2x = 6, x = 3."
// is not "2x = 6, x = 3."
function tidyReason(fragment: string): string {
  const trimmed = fragment
    .replace(/^\s*(?:<[^>]+>\s*)*(?:and|but|because|since|as)\b\s*/i, (m) =>
      m.replace(/(?:and|but|because|since|as)\b\s*$/i, "")
    )
    .replace(/^[\s.,;:]+/, "");
  return balanceHtml(trimmed);
}

// Text cut out after "Choice B is incorrect and" starts in the middle of a
// sentence. The slice stays the official one, letter for letter, and the screens
// DRAW its first letter as a capital when this says so. Only a word gets one: an
// "x" is a variable, and a capital X would be a different one.
export function startsMidSentence(html: string): boolean {
  return /^(?:<p[^>]*>\s*)*(?:a\s|[a-z][a-z])/.test(html);
}

export function parseRationale(args: {
  rationaleHtml: string;
  correctAnswer: string;
  choiceLabels: string[];
  stemHtml: string;
}): ParsedRationale {
  const { rationaleHtml, correctAnswer, choiceLabels, stemHtml } = args;

  const stemSentencesForQuote = splitHtmlSentences(stemHtml)
    .map((s) => htmlToPlainText(s))
    .filter((s) => s.length > 12);

  // Student-produced-response questions have no lettered choices, so the
  // "Choice A is correct" grammar CHOICE_MARKER looks for never appears in
  // their rationale - there is nothing to choose between, only a value to
  // find. That used to mean findMarkers() always came back empty, correctMarker
  // was always undefined, and every SPR question fell straight to the
  // "parsed: false" branch below, which is why they only ever showed one flat
  // paragraph while multiple-choice questions got numbered steps from the
  // exact same kind of rationale text.
  //
  // The fix is not a new code path so much as skipping the one step that
  // does not apply: there is no correct choice to slice the "working" out
  // from between markers, so the whole rationale IS the working, and it gets
  // the same sentence-split-and-group treatment the MCQ branch below applies
  // to its slice.
  if (choiceLabels.length === 0) {
    const sentences = splitHtmlSentences(rationaleHtml)
      .map((s) => balanceHtml(s))
      .filter(Boolean);

    let highlightedSpr = 0;
    const sprSteps: ExplanationStep[] = groupSentences(sentences, MAX_STEPS).map((bodyHtml, i) => {
      const plain = htmlToPlainText(bodyHtml);
      const quote = highlightedSpr < MAX_HIGHLIGHTED_STEPS ? quoteFor(plain, stemSentencesForQuote) : null;
      if (quote) highlightedSpr++;
      return { number: i + 1, title: titleForStep(plain, i), bodyHtml, quote };
    });

    return {
      choices: [],
      steps: sprSteps.length >= MIN_STEPS ? sprSteps : [],
      // No "Choice X is correct" grammar applies to a typed answer, so there
      // is no per-choice card to show - only the caller's plain fallback or
      // the steps above ever render for this question.
      parsed: false,
      // There are no letters to disagree about.
      letterMismatch: false,
    };
  }

  const markers = findMarkers(rationaleHtml);
  const correctMarker = markers.find((m) => m.correct && m.letters.includes(correctAnswer));

  // THE ANSWER NAMED BY ELIMINATION, WHEN THE SOURCE NEVER MARKS IT.
  //
  // Widening CHOICE_MARKER to accept "wrong" adds 156 markers to the live
  // past-paper bank and, on its own, frees EXACTLY ZERO questions - measured
  // over all 571 rows, before and after. That is not a disappointment, it is
  // the corpus telling us its shape: these papers explain the answer in prose
  // ("That matches choice D:", "matching choice C") and use the marker grammar
  // only on the options they are REJECTING. So findMarkers found three markers,
  // none of them said "correct", and every one of those rationales fell out of
  // the line below as an unrecognised shape.
  //
  // The rule that opens them is arithmetic over the markers, not a second guess
  // at the prose - which is the part that matters, because guessing at "matching
  // choice C" is how a student ends up reading the word "Correct" over the
  // wrong letter. When every option on screen EXCEPT the key carries a marker
  // rejecting it, and the key carries none, and nothing anywhere claims a
  // letter is correct, the paper has named its answer by elimination and the
  // arithmetic agrees with the key by construction.
  //
  // Every clause below is a way this could name the wrong letter:
  //   no correct marker anywhere  - a paper that DOES name one and names a
  //                                 different letter than the key is a
  //                                 contradiction to report (letterMismatch),
  //                                 never a gap to fill in.
  //   the key is on screen        - a grid-in's "12" is not an option letter.
  //   the key is never rejected   - if the paper calls the key wrong, it and
  //                                 the answer key disagree; nothing is shown.
  //   every other option rejected - two unaccounted letters is not elimination.
  //
  // Measured over the live banks: 441 past-paper MCQs did not parse before,
  // 358 after - 83 freed, none lost - and 0 of the 3,287 digital-bank questions
  // change at all, because 99.8% of them name their answer outright.
  const rejected = new Set(markers.filter((m) => !m.correct).flatMap((m) => m.letters));
  const namedByElimination =
    !correctMarker &&
    !markers.some((m) => m.correct) &&
    choiceLabels.length > 1 &&
    choiceLabels.includes(correctAnswer) &&
    !rejected.has(correctAnswer) &&
    choiceLabels.every((label) => label === correctAnswer || rejected.has(label));

  // No recognisable grammar, or a rationale that names a different letter as
  // correct than the answer key does. Either way this parser has misread it,
  // and a misread explanation is worse than an unsegmented one.
  if (!correctMarker && !namedByElimination) {
    return {
      choices: [],
      steps: [],
      parsed: false,
      // The difference between the two cases: some marker in this rationale
      // declares a letter correct, and it is not the one the key names. That is
      // a contradiction the caller has to warn about, not a shape nobody
      // recognised. A rationale that only ever says which choices are INCORRECT
      // contradicts nothing, so it is not flagged.
      letterMismatch: markers.some((m) => m.correct),
    };
  }

  const reasons = new Map<string, string>();
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i];
    const from = marker.index + marker.length;
    const to = i + 1 < markers.length ? markers[i + 1].index : rationaleHtml.length;
    const segment = tidyReason(rationaleHtml.slice(from, to));
    if (!segment) continue;
    for (const letter of marker.letters) {
      // Several markers can name the same letter ("Choices A and B are
      // incorrect" plus a later note). The first one is the rationale's own
      // primary statement about it.
      if (!reasons.has(letter)) reasons.set(letter, segment);
    }
  }

  // The elected letter has no marker of its own, so the reason the paper gave
  // it is everything printed above the first rejection - which is where these
  // papers put it. Without this the one card the student most needs would say
  // "the source paper's explanation does not discuss this option separately"
  // over a paragraph that discusses nothing else.
  if (namedByElimination) {
    const beforeFirstRejection = tidyReason(rationaleHtml.slice(0, markers[0].index));
    if (beforeFirstRejection) reasons.set(correctAnswer, beforeFirstRejection);
  }

  const choices: ChoiceExplanation[] = choiceLabels.map((label) => ({
    label,
    isCorrect: label === correctAnswer,
    reasonHtml: reasons.get(label) ?? null,
  }));

  // The correct answer's working is everything between its marker and the next
  // one - which, in this corpus, is the whole derivation before the distractors
  // are dealt with at the end.
  //
  // When the answer was named by elimination there is no marker to start from,
  // so the working is everything above the first rejection - the same slice the
  // elected letter's card carries, exactly as the marked branch already puts
  // its slice in both places.
  const afterCorrect = correctMarker
    ? markers.find((m) => m.index > correctMarker.index)
    : markers[0];
  const workingHtml = rationaleHtml.slice(
    correctMarker ? correctMarker.index + correctMarker.length : 0,
    afterCorrect ? afterCorrect.index : rationaleHtml.length
  );

  const sentences = splitHtmlSentences(workingHtml)
    .map((s, i) => (i === 0 ? tidyReason(s) : balanceHtml(s)))
    .filter(Boolean);

  let highlighted = 0;
  const steps: ExplanationStep[] = groupSentences(sentences, MAX_STEPS).map((bodyHtml, i) => {
    const plain = htmlToPlainText(bodyHtml);
    const quote = highlighted < MAX_HIGHLIGHTED_STEPS ? quoteFor(plain, stemSentencesForQuote) : null;
    if (quote) highlighted++;
    return { number: i + 1, title: titleForStep(plain, i), bodyHtml, quote };
  });

  return {
    choices,
    // One sentence is a paragraph, not a set of steps. Below the floor the
    // correct answer's card carries it instead - see needsWholeRationale.
    steps: steps.length >= MIN_STEPS ? steps : [],
    parsed: true,
    // The marker that was found names the same letter the key does.
    letterMismatch: false,
  };
}

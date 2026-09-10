// WHAT KIND OF READING PASSAGE IS THIS? PROPOSED, WITH ITS REASONS, FOR A
// PERSON TO CHECK.
//
// Usage:
//     npm exec tsx scripts/classify-reading-passages.ts            (proposes, prints, writes NOTHING)
//     npm exec tsx scripts/classify-reading-passages.ts --apply    (writes what it just printed)
//
// THE OWNER ASKED FOR FIVE TYPES - Literature, History, Social Science,
// Science, Paired passages - and for the Reading filter to narrow as more are
// ticked. That filter is only as good as this file, so this file is written to
// be READ rather than trusted: every proposal below prints the exact words in
// the passage that produced it, and a passage whose evidence is thin comes out
// UNCLASSIFIED and is listed separately at the end.
//
// REFUSING TO GUESS IS THE FEATURE, NOT A SHORTFALL. A passage forced into a
// bucket does not look wrong on screen - it looks like a passage. It turns up
// under a heading it does not belong to, a student practising Science reads a
// history speech, and nothing anywhere reports a problem. An unclassified
// passage, by contrast, is visible: it shows no chip, it drops out the moment a
// type is ticked, and it is printed at the bottom of this report every time
// this runs. So the thresholds below are deliberately set to abstain rather
// than to fill in the table.
//
// WHERE THE EVIDENCE COMES FROM. Every past-paper Reading passage stores its
// source note as an italic first paragraph - <p><i>...</i></p> - exactly as the
// printed test prints it, and that line is the single highest-signal sentence
// in the passage:
//
//     "This passage is from Carlos Ruiz Zafon, <i>The Angel's Game</i>. (c)2008
//      by Dragonworks, S.L. ... The narrator, a writer, recalls his childhood"
//     "These passages are adapted from the Lincoln-Douglas debates. Passage 1
//      is from a statement by Stephen Douglas..."
//     "This passage is adapted from Michael Balter, "Dinosaur Metabolism
//      neither Hot nor Cold, but Just Right." (c)2014 by American Association
//      for the Advancement of Science."
//
// It names the author, the work, the publisher and often the genre outright.
// The body is read too, because the intro alone cannot tell a novel from a
// popular-science book: "Daniel Chamovitz, What a Plant Knows" and "Amy Tan,
// The Bonesetter's Daughter" are the same shape of sentence, and only the prose
// underneath separates them.
//
// PAIRED IS DECIDED SEPARATELY AND STRUCTURALLY, because it is not a genre. It
// is a property a passage has on top of its genre - the Lincoln-Douglas debates
// are History AND paired - and the printed test says so in the plainest
// possible way: the intro opens "These passages" or names both Passage 1 and
// Passage 2, and the body carries the two headings. There is nothing to infer.
//
// THE SCRIPT NEVER OVERWRITES A HUMAN. --apply skips any row whose
// reading_passage_types_source is not this script's own, so a correction the
// owner makes in Supabase survives every future re-run. Migration
// 20260910180000 is what makes that possible, and must be applied first.

import { createClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// THE FIVE TYPES
// ---------------------------------------------------------------------------

type PassageType = "literature" | "history" | "social_science" | "science" | "paired";

// The four GENRES. "paired" is not among them on purpose: a passage gets
// exactly one genre and may also be paired, which is why the genres compete for
// a single winner below and paired is decided on its own.
const GENRES = ["literature", "history", "social_science", "science"] as const;
type Genre = (typeof GENRES)[number];

// ---------------------------------------------------------------------------
// READING THE PASSAGE
// ---------------------------------------------------------------------------

// The line-number gutter is markup, not prose: <span class="line-num">5</span>
// sits in the middle of a sentence and would otherwise glue two words together
// and leave stray digits in the text every rule below matches against.
function toText(html: string): string {
  return html
    .replace(/<span class="line-num">\d+<\/span>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8217;|&rsquo;|&#8216;|&lsquo;/g, "'")
    .replace(/&#8212;|&mdash;/g, " - ")
    .replace(/&#169;|&copy;/g, "(c)")
    .replace(/&amp;/g, "&")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The italic source note the printed test puts above every passage. Returned
// separately from the body because it is worth several times as much evidence:
// it names the work and the publisher outright, where the body only implies
// them.
function introOf(html: string): string {
  const m = html.match(/<p><i>([\s\S]*?)<\/i><\/p>/);
  return m ? toText(m[1]) : "";
}

function bodyOf(html: string): string {
  const intro = html.match(/<p><i>[\s\S]*?<\/i><\/p>/);
  return toText(intro ? html.slice(intro.index! + intro[0].length) : html);
}

// A work title set in italics INSIDE the italic intro. The transcription writes
// it two ways - a nested <i>...</i>, and the inverted </i>...<i> that an italic
// run inside an italic run collapses into - and both mean the same thing: this
// passage is from a BOOK, not from an article. It is the single strongest
// separator between the Literature and History passages (books, speeches,
// letters) and the Science and Social Science ones (articles in quotation
// marks).
function hasItalicWorkTitle(html: string): boolean {
  const m = html.match(/<p><i>([\s\S]*?)<\/i><\/p>/);
  if (!m) return false;
  return /<i>|<\/i>/.test(m[1]);
}

// ---------------------------------------------------------------------------
// THE VOCABULARIES
// ---------------------------------------------------------------------------
//
// Plain word lists rather than a model, for the reason CLAUDE.md gives about
// every other decision on this project: the owner cannot read code, and when a
// passage lands in the wrong place he has to be able to see WHY in one screen.
// A score he can add up beats an embedding he cannot.
//
// Each entry is [regex, weight, what it means in English]. The English is not a
// comment - it is printed in the report as the evidence for that passage.

type Rule = [RegExp, number, string];

// PUBLISHERS. Who printed it is close to a declaration of genre: AAAS prints
// Science, the Economist and Harvard Magazine print social and behavioural
// research, a novelist's own copyright line prints fiction.
const SCIENCE_PUBLISHERS: Rule[] = [
  [/American Association for the Advancement of Science/i, 3, "published by AAAS (Science)"],
  [/Society for Science/i, 3, "published by Society for Science"],
  [/Sigma Xi|Scientific Research Society/i, 3, "published by Sigma Xi"],
  [/Smithsonian/i, 2, "published by Smithsonian"],
  [/Nature Publishing|Scientific American|New Scientist/i, 3, "published by a science title"],
];

// THERE IS NO SOCIAL-SCIENCE PUBLISHER LIST, AND THAT IS A CORRECTION.
//
// There was one - Harvard Magazine and The Economist - and it put "Memory in
// Plants" (The Economist, 2014, a passage about plants learning) into Social
// Science. A general-interest magazine publishes on everything, so its name
// says nothing about the passage underneath it, and a rule that is right by
// coincidence is worse than no rule: it is right until the day it is
// confidently wrong. AAAS and Sigma Xi are kept because they publish ONE thing.
//
// Social Science is decided on its own vocabulary below, which is what actually
// distinguishes it.

// GENRE VOCABULARY IN THE BODY.
//
// Weighted low individually and counted with a cap, so that one stray word
// cannot decide a passage and a passage saturated with a vocabulary is not
// scored as if it were fifty times as certain as one that merely uses it.
const SCIENCE_WORDS: Rule[] = [
  [/\b(species|organism|organisms|bacteria|bacterial|microb\w+|antibiotic\w*)\b/i, 2, "biology vocabulary"],
  [/\b(cells?|molecul\w+|atoms?|nanowires?|crystall?\w*|chemical\w*)\b/i, 2, "physical-science vocabulary"],
  [/\b(planets?|exoplanets?|astronom\w+|orbit\w*|telescope)\b/i, 2, "astronomy vocabulary"],
  [/\b(DNA|genome|genetic\w*|evolution\w*|dinosaurs?|fossil\w*)\b/i, 2, "evolutionary-biology vocabulary"],
  [/\b(plants?|leaf|leaves|photosynth\w+|seedlings?|roots?)\b/i, 2, "botany vocabulary"],
  [/\b(canyon|volcan\w+|landslides?|geolog\w+|sediment\w*|rocks?)\b/i, 2, "earth-science vocabulary"],
  [/\b(metabolis\w+|ectotherm\w*|endotherm\w*|physiolog\w+)\b/i, 2, "physiology vocabulary"],
];

const SOCIAL_WORDS: Rule[] = [
  [/\bpsycholog\w+/i, 3, "psychology named"],
  [/\b(economist|economics|econometric\w*)\b/i, 3, "economics named"],
  [/\b(sociolog\w+|anthropolog\w+)\b/i, 3, "sociology or anthropology named"],
  [/\bpolitical scientist\w*/i, 3, "a political scientist is quoted"],
  [/\b(behaviou?ral sciences?|social sciences?|social and behaviou?ral)\b/i, 3, "the social sciences named"],
  [/\b(participants|respondents|subjects were|survey|questionnaire)\b/i, 2, "human-subject research method"],
  [/\b(memory|memories|remember\w*|cognitive|cognition)\b/i, 1, "cognition vocabulary"],
  [/\b(altruism|trustworthiness|cynic\w+|generos\w+|attitudes)\b/i, 2, "social-attitude vocabulary"],
  [/\bsocial polic\w+|public polic\w+/i, 2, "policy vocabulary"],
];

const HISTORY_WORDS: Rule[] = [
  [/\b(suffrage|franchise|the right to vote|electors?)\b/i, 3, "voting-rights vocabulary"],
  [/\b(slavery|slave states?|abolition\w*|anti-slavery)\b/i, 3, "slavery debate vocabulary"],
  [/\b(constitution|constitutional)\b/i, 2, "constitutional vocabulary"],
  [/\b(liberty|tyrann\w+|despotis\w+|freemen|subjects of)\b/i, 2, "civic-liberty vocabulary"],
  [/\b(parliament|congress|senate|legislature|convention)\b/i, 2, "legislative vocabulary"],
  [/\b(colonies|colonists|great britain|the crown)\b/i, 2, "colonial vocabulary"],
  [/\b(my countrymen|fellow citizens|gentlemen|Mr\. (Lincoln|Douglas))\b/i, 2, "address to an audience"],
];

// LITERATURE IS FOUND IN THE PROSE, NOT IN THE SUBJECT MATTER, and that is the
// whole difficulty: a novel can be about plants. What separates it is HOW it is
// written - somebody is telling a story, and people speak.
const LITERATURE_WORDS: Rule[] = [
  [
    /"[^"]{1,300}"\s*[,.]?\s*(he|she|they|I)\s+(said|says|asked|replied|answered|shouted|cried|whispered|would shout)/i,
    4,
    "dialogue with a speech tag",
  ],
  [/\b(he|she)\s+(said|replied|answered|murmured|laughed)\b/i, 2, "a speech tag"],
  [/\b(my (father|mother|uncle|aunt|childhood|friends|only friends))\b/i, 3, "first-person family narration"],
  [/\bthe narrator\b/i, 3, "the intro names a narrator"],
  [/\b(chapter|novel|short story)\b/i, 1, "names itself as fiction"],
];

// A WORK OF POLITICAL ARGUMENT, RECOGNISED BY THE SHAPE OF ITS TITLE.
//
// The History slot on a printed SAT Reading Test is filled from what College
// Board calls the "great global conversation" - founding documents, speeches,
// and the pamphlet literature around them - and that literature names itself in
// a form nothing else uses:
//
//     "A Letter to the Women of England, on the Injustice of Mental Subordination"
//     "A Full Vindication of the Measures of Congress"
//     "A View of the Controversy between Great Britain and Her Colonies"
//
// Article: a noun of argument: what it argues about. No novel, and no science
// book, is titled this way - checked against all 23 passages in this bank, on
// which this rule fires three times and never on a Literature or Science one.
const POLITICAL_WORK_TITLE =
  /\b(?:A|An|The)\s+(?:(?:Full\s+)?Vindication|Letter\s+to|View\s+of\s+the|Essay\s+on|Treatise|Defen[cs]e\s+of|Appeal\s+to|Address\s+to|Declaration\s+of|Discourse\s+on|En?quiry\s+into|Inquiry\s+into)\b/i;

// SUSTAINED PERSONAL NARRATION - THE ONE THING ONLY FICTION DOES.
//
// A novel can be about plants, so subject matter cannot separate it from a
// popular-science book. HOW it is written can: somebody is telling a story
// about people, so personal pronouns saturate the prose in a way nothing else
// in this bank approaches.
//
// Measured on all 23 passages in the live bank (2026-09-10), personal pronouns
// as a percentage of body words, and the count of first-person pronouns:
//
//     the five Literature passages   5.00 - 12.24%,   9 to 61 first-person
//     the other eighteen             0.00 -  4.58%,   0 to  8 first-person
//
// The nearest miss on the ratio is Mary Robinson's 1799 letter at 4.58% - which
// is about women in the third person and uses NO first person at all - and the
// nearest miss on first-person count is the Lincoln-Douglas debates at 8, whose
// ratio is 1.62%. So neither number is safe on its own and BOTH are required,
// and every passage in the bank clears or fails them by a real margin.
//
// If a future import narrows that gap, this rule should abstain rather than be
// nudged: an unclassified passage is visible in this report, a misfiled one is
// not.
const NARRATIVE_PRONOUN_PERCENT = 4.8;
const NARRATIVE_FIRST_PERSON = 9;

function narrationEvidence(body: string): Evidence[] {
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words === 0) return [];
  const third = (body.match(/\b(he|she|him|her|his|hers)\b/gi) ?? []).length;
  const first = (body.match(/\b(I|my|me|mine)\b/g) ?? []).length;
  const percent = ((third + first) / words) * 100;
  if (percent < NARRATIVE_PRONOUN_PERCENT || first < NARRATIVE_FIRST_PERSON) return [];
  return [
    {
      for: "literature",
      points: 4,
      why: `sustained personal narration (${percent.toFixed(1)}% of words are personal pronouns, ${first} first-person)`,
    },
  ];
}

// WHAT A PASSAGE IS NOT. Research prose and fiction are close to mutually
// exclusive, and saying so out loud is what stops a popular-science BOOK - same
// italic title as a novel - being read as Literature.
const RESEARCH_PROSE: Rule[] = [
  [/\b(researchers?|scientists?|study|studies|experiment\w*)\b/i, 3, "reports research"],
  [/\b(professor|biologist|zoologist|biochemist|university of|at Harvard|team)\b/i, 2, "quotes an academic"],
  [/\b(percent|per cent|\d+\s?%|data|results|findings)\b/i, 2, "reports figures or findings"],
];

// ---------------------------------------------------------------------------
// SCORING
// ---------------------------------------------------------------------------

type Evidence = { for: Genre | "paired"; points: number; why: string };

// Capped so that a passage using one vocabulary forty times is not scored as
// forty times more certain than one using it twice. What matters is BREADTH of
// evidence, which is what the distinct-rule count measures.
function scoreRules(text: string, rules: Rule[], genre: Genre, cap: number): Evidence[] {
  const hits: Evidence[] = [];
  for (const [re, points, why] of rules) {
    if (re.test(text)) hits.push({ for: genre, points, why });
  }
  hits.sort((a, b) => b.points - a.points);
  return hits.slice(0, cap);
}

// PAIRED. Structural and stated outright, so it is decided on the intro's own
// words and the body's headings rather than scored.
function pairedEvidence(html: string, intro: string): Evidence[] {
  const out: Evidence[] = [];
  if (/^\s*(these|both)\s+passages\b/i.test(intro)) {
    out.push({ for: "paired", points: 5, why: 'the intro opens "These passages"' });
  }
  if (/\bpassages?\s*1\b/i.test(intro) && /\bpassage\s*2\b/i.test(intro)) {
    out.push({ for: "paired", points: 5, why: "the intro introduces Passage 1 and Passage 2 separately" });
  }
  if (/>\s*Passage\s*1\s*</i.test(html) && /Passage\s*2\s*</i.test(html)) {
    out.push({ for: "paired", points: 3, why: "the body carries both Passage 1 and Passage 2 headings" });
  }
  return out;
}

type Proposal = {
  sectionId: string;
  paperId: string;
  types: PassageType[];
  genre: Genre | null;
  margin: number;
  totals: Record<Genre, number>;
  evidence: Evidence[];
  introSnippet: string;
};

// THE TWO THRESHOLDS THAT DECIDE WHETHER THIS SCRIPT SPEAKS OR ABSTAINS.
//
// MIN_GENRE_SCORE: a winner scoring under this has essentially one weak word
// behind it, which is not a classification, it is a coincidence. Four means at
// least two independent rules agreed, or one strong one did.
// MIN_MARGIN: a winner that only just beat the runner-up is a coin toss between
// two genres, and a coin toss is exactly what must not be written into a column
// students filter on. This is the number doing the real work - a total mostly
// measures how long a passage is, whereas a gap measures how sure the evidence
// is.
//
// Both are set high enough that the script abstains readily. Every abstention
// is printed; none is silent.
const MIN_GENRE_SCORE = 4;
const MIN_MARGIN = 3;

function classify(sectionId: string, paperId: string, html: string): Proposal {
  const intro = introOf(html);
  const body = bodyOf(html);

  // THE COPYRIGHT CLAUSE IS NOT WHAT THE PASSAGE IS ABOUT.
  //
  // "(c)2014 by The Economist Newspaper Limited" put "Memory in Plants" - an
  // article about plants remembering - into Social Science, because the word
  // "Economist" is in the economics vocabulary. The publisher's NAME is an
  // imprint, not a topic, and it is already scored separately by the publisher
  // rules, which read the intro untouched.
  //
  // Only the "(c)YYYY by ...." clause is removed, not the whole tail: the
  // sentence AFTER it is often the scene-setting note the printed test adds to
  // its fiction passage and nothing else ("The narrator, a writer, recalls his
  // childhood in early twentieth-century Barcelona"), which is real evidence.
  const introSubject = intro.replace(/\(c\)\s*\d{4}\s+by[^.]*\./g, " ");
  const whole = `${introSubject} ${body}`;

  const evidence: Evidence[] = [];

  // Publishers, from the intro only: "American Association for the Advancement
  // of Science" in the body would be a quotation, not an imprint.
  evidence.push(...scoreRules(intro, SCIENCE_PUBLISHERS, "science", 1));

  evidence.push(...scoreRules(whole, SCIENCE_WORDS, "science", 3));
  evidence.push(...scoreRules(whole, SOCIAL_WORDS, "social_science", 3));
  evidence.push(...scoreRules(whole, HISTORY_WORDS, "history", 3));
  evidence.push(...scoreRules(whole, LITERATURE_WORDS, "literature", 3));

  // A BOOK, NOT AN ARTICLE. Worth points to Literature and to History - novels,
  // speeches, letters and treatises are all published as works - and worth
  // NEGATIVE points to the two research genres, whose passages in this bank are
  // without exception articles named in quotation marks.
  if (hasItalicWorkTitle(html)) {
    evidence.push({ for: "literature", points: 2, why: "the intro cites a book, not an article" });
    evidence.push({ for: "history", points: 1, why: "the intro cites a work, not an article" });
  }

  // Pre-1900 publication is a real signal for the "great global conversation"
  // slot the paper SAT always fills - but only alongside civic vocabulary,
  // because The Portrait of a Lady was published in 1881 too. So it is worth a
  // point, never enough to carry a passage on its own.
  if (/\b1[5-8]\d{2}\b/.test(intro)) {
    evidence.push({ for: "history", points: 1, why: "published before 1900" });
  }
  if (/\b(speech|speeches|debates?|address|convention|delivered (in|to)|statement by)\b/i.test(intro)) {
    evidence.push({ for: "history", points: 4, why: "the intro calls it a speech, debate or address" });
  }
  if (POLITICAL_WORK_TITLE.test(intro)) {
    evidence.push({ for: "history", points: 4, why: "the title is a work of political argument" });
  }

  evidence.push(...narrationEvidence(body));

  // Research prose is evidence AGAINST fiction, and for nothing in particular.
  // Applied as a penalty rather than as points for a genre because it does not
  // distinguish Science from Social Science at all.
  const research = scoreRules(body, RESEARCH_PROSE, "literature", 3);
  for (const hit of research) {
    evidence.push({ for: "literature", points: -hit.points, why: `not fiction: ${hit.why}` });
  }

  const totals: Record<Genre, number> = {
    literature: 0,
    history: 0,
    social_science: 0,
    science: 0,
  };
  for (const e of evidence) {
    if (e.for !== "paired") totals[e.for] += e.points;
  }

  const ranked = GENRES.map((g) => ({ genre: g, score: totals[g] })).sort(
    (a, b) => b.score - a.score
  );
  const winner = ranked[0];
  const margin = winner.score - ranked[1].score;
  const genre: Genre | null =
    winner.score >= MIN_GENRE_SCORE && margin >= MIN_MARGIN ? winner.genre : null;

  const paired = pairedEvidence(html, intro);
  evidence.push(...paired);

  const types: PassageType[] = [];
  if (genre) types.push(genre);
  // PAIRED IS NEVER WRITTEN ALONE. A row storing only ["paired"] would say "we
  // know these are two passages and we have no idea what about" - which is true
  // but useless, and it would show a chip on a card whose genre the filter
  // cannot answer for. If the genre could not be established, the whole row is
  // unclassified and gets reported.
  if (genre && paired.length > 0) types.push("paired");

  return {
    sectionId,
    paperId,
    types,
    genre,
    margin,
    totals,
    evidence,
    introSnippet: intro.slice(0, 150),
  };
}

// ---------------------------------------------------------------------------
// THE REPORT
// ---------------------------------------------------------------------------

const TYPE_LABEL: Record<PassageType, string> = {
  literature: "Literature",
  history: "History",
  social_science: "Social Science",
  science: "Science",
  paired: "Paired",
};

function supabase() {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }
  return createClient(url, key);
}

const SOURCE = `classify-reading-passages@${new Date().toISOString().slice(0, 10)}`;

async function main() {
  const apply = process.argv.includes("--apply");
  const sb = supabase();

  const { data: sections, error } = await sb
    .from("past_paper_sections")
    .select("id, past_paper_id, subject")
    .eq("subject", "reading")
    .order("id");
  if (error) throw error;

  const proposals: Proposal[] = [];
  for (const s of (sections ?? []) as { id: string; past_paper_id: string }[]) {
    // The passage is repeated on every question in the section (see the
    // stimulus_html migration), so the first question carries all of it.
    const { data: qs, error: qErr } = await sb
      .from("past_paper_questions")
      .select("stimulus_html")
      .eq("section_id", s.id)
      .order("position")
      .limit(1);
    if (qErr) throw qErr;
    const html = (qs?.[0]?.stimulus_html ?? "") as string;
    if (!html) {
      proposals.push({
        sectionId: s.id,
        paperId: s.past_paper_id,
        types: [],
        genre: null,
        margin: 0,
        totals: { literature: 0, history: 0, social_science: 0, science: 0 },
        evidence: [],
        introSnippet: "(no passage stored)",
      });
      continue;
    }
    proposals.push(classify(s.id, s.past_paper_id, html));
  }

  console.log("");
  console.log("PROPOSED READING PASSAGE TYPES");
  console.log("==============================");
  console.log(`${proposals.length} Reading passages read from the live database.`);
  console.log("Nothing has been written. Re-run with --apply to store what is below.");
  console.log("");

  let lastPaper = "";
  for (const p of proposals) {
    if (p.paperId !== lastPaper) {
      console.log("");
      console.log(`--- ${p.paperId} ---`);
      lastPaper = p.paperId;
    }
    const label =
      p.types.length > 0 ? p.types.map((t) => TYPE_LABEL[t]).join(" + ") : "UNCLASSIFIED";
    console.log(`  ${p.sectionId.padEnd(28)} ${label}`);
    console.log(`      intro: ${p.introSnippet}`);
    // --verbose prints the losing side too: the negatives, and the totals every
    // genre reached. That is the view to open when a passage lands somewhere
    // surprising, because the interesting number is almost always the one that
    // came SECOND.
    const verbose = process.argv.includes("--verbose");
    if (verbose) {
      console.log(`      totals: ${JSON.stringify(p.totals)}`);
    }
    const shown = verbose
      ? p.evidence.slice().sort((a, b) => b.points - a.points)
      : p.evidence
          .filter((e) => e.points > 0)
          .sort((a, b) => b.points - a.points)
          .slice(0, 5);
    for (const e of shown) {
      console.log(`      + ${String(e.points).padStart(2)} ${e.for.padEnd(15)} ${e.why}`);
    }
    if (p.genre) console.log(`      margin over the runner-up: ${p.margin}`);
  }

  // THE STRUCTURAL CHECK, PRINTED FOR A PERSON TO EYEBALL.
  //
  // A real printed SAT Reading Test is one Literature passage, one or two
  // History / Social Science, two Science, and exactly one paired set. A
  // sitting that comes out of this script with two Literature passages and no
  // Science has been misclassified even if every individual proposal looked
  // reasonable, and this table is where that shows up.
  console.log("");
  console.log("SHAPE OF EACH SITTING (a real Reading Test is 1 Literature, 1-2");
  console.log("History/Social Science, 2 Science, with exactly one paired set)");
  console.log("");
  const papers = [...new Set(proposals.map((p) => p.paperId))];
  for (const paper of papers) {
    const mine = proposals.filter((p) => p.paperId === paper);
    const count = (t: PassageType) => mine.filter((p) => p.types.includes(t)).length;
    console.log(
      `  ${paper.padEnd(14)} ${mine.length} passages | Lit ${count("literature")} | ` +
        `Hist ${count("history")} | Soc ${count("social_science")} | Sci ${count("science")} | ` +
        `Paired ${count("paired")} | unclassified ${mine.filter((p) => p.types.length === 0).length}`
    );
  }

  const unclassified = proposals.filter((p) => p.types.length === 0);
  console.log("");
  console.log(`UNCLASSIFIED: ${unclassified.length} of ${proposals.length}`);
  if (unclassified.length > 0) {
    console.log("These are NOT being guessed at. They will store no type, show no chip,");
    console.log("and drop out of the list the moment a student ticks any type.");
    for (const p of unclassified) {
      console.log(`  ${p.sectionId}`);
      console.log(`      intro: ${p.introSnippet}`);
      console.log(`      closest call was too weak or too close to call (margin ${p.margin})`);
    }
  }

  if (!apply) {
    console.log("");
    console.log("Nothing written. Check the list above, then run:");
    console.log("    npm exec tsx scripts/classify-reading-passages.ts --apply");
    return;
  }

  // ---------------------------------------------------------------------------
  // WRITING, WHICH ONLY HAPPENS ON --apply
  // ---------------------------------------------------------------------------
  //
  // A HUMAN CORRECTION OUTRANKS THIS SCRIPT, ALWAYS. Any row whose
  // reading_passage_types_source is not a classify-reading-passages stamp was
  // put there by a person, and is left exactly as it is. That is the entire
  // reason the provenance column exists.
  console.log("");
  console.log("APPLYING...");
  const { data: existing, error: exErr } = await sb
    .from("past_paper_sections")
    .select("id, reading_passage_types, reading_passage_types_source")
    .eq("subject", "reading");
  if (exErr) {
    if ((exErr as { code?: string }).code === "42703") {
      throw new Error(
        "past_paper_sections has no reading_passage_types column yet. Apply " +
          "supabase/migrations/20260910180000_a_reading_passage_says_what_kind_it_is.sql first."
      );
    }
    throw exErr;
  }
  const sourceById = new Map(
    ((existing ?? []) as { id: string; reading_passage_types_source: string | null }[]).map((r) => [
      r.id,
      r.reading_passage_types_source,
    ])
  );

  let written = 0;
  let skippedHuman = 0;
  let skippedUnclassified = 0;
  for (const p of proposals) {
    if (p.types.length === 0) {
      skippedUnclassified += 1;
      continue;
    }
    const source = sourceById.get(p.sectionId);
    if (source && !source.startsWith("classify-reading-passages")) {
      console.log(`  kept the hand-set types on ${p.sectionId} (source: ${source})`);
      skippedHuman += 1;
      continue;
    }
    const { error: upErr } = await sb
      .from("past_paper_sections")
      .update({
        reading_passage_types: p.types,
        reading_passage_types_source: SOURCE,
        reading_passage_types_set_at: new Date().toISOString(),
      })
      .eq("id", p.sectionId);
    if (upErr) throw upErr;
    written += 1;
  }
  console.log("");
  console.log(
    `Written: ${written}. Left alone because a person set them: ${skippedHuman}. ` +
      `Left unclassified: ${skippedUnclassified}.`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

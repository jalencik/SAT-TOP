import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  planBatches,
  splitBatch,
  batchPrompt,
  readBatchReply,
  estimateBatchTokens,
  oneAtATimeTokens,
  parseResetDuration,
  readRateWindow,
  waitForTokens,
  withoutLineCitations,
  passagePlainFor,
  MAX_PASSAGE_PLAIN_CHARS,
  screenWork,
  figureRefusal,
  resolveCitedOptions,
  citedOptionsRefusal,
  namesADifferentLetterAsCorrect,
  underlinedMarkFor,
  optionTextFor,
  punctuationClaimed,
  type Row,
  type PlannedBatch,
} from "../scripts/generate-paper-explanations";
import { citesALineNumber, plainText, unverifiableQuotes } from "@/lib/paper-explanations";

// WHAT THIS FILE IS FOR.
//
// The generator used to send the WHOLE passage with every single question. A
// Reading passage is shared by about ten questions, so the same passage was
// transmitted ten times, and Groq's ceiling is 8,000 TOKENS a minute - not
// requests. Three runs on 2026-09-11 stored 130 explanations out of ~397 and
// spent hours being told 429 while 999 of 1,000 requests still sat unused.
//
// So one request now covers one passage and all of its questions. That trade
// buys back most of the budget and introduces exactly one new way to be wrong:
// CROSS-CONTAMINATION. A model holding one passage and ten questions will
// sometimes explain question 4 using question 5's answer, or slide off into a
// summary of the passage that fits every question and answers none.
//
// Every test under "cross-contamination" below is a way that has been made to
// fail loudly rather than be stored quietly. The rule they all serve: a batch
// that produces one bad explanation stores the nine good ones and refuses only
// the bad one.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so a file read back out of the working tree can carry
// \r\n. Every pattern below is written against \n.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const SCRIPT_PATH = "scripts/generate-paper-explanations.ts";

const PASSAGE_A =
  '<p><span class="line-num">5</span>Inflexible old salt becomes a softy in the nanoworld, ' +
  "stretching like taffy to more than twice its length before it finally snaps.</p>";
const PASSAGE_B =
  "<p>The mynah bird learned to mimic the whistle of the postman and repeated it every " +
  "morning until the whole street woke to it.</p>";

function makeRow(over: Partial<Row> & { id: string }): Row {
  return {
    id: over.id,
    section_id: over.section_id ?? "2017-01-usa-reading-p1",
    position: over.position ?? 1,
    stem_html: over.stem_html ?? "<p>What does the passage suggest about salt?</p>",
    choices:
      over.choices ??
      [
        { label: "A", html: "<p>It is brittle at every scale</p>" },
        { label: "B", html: "<p>It stretches at the nanoscale</p>" },
        { label: "C", html: "<p>It dissolves faster when cold</p>" },
        { label: "D", html: "<p>It cannot be photographed at all</p>" },
      ],
    correct_answer: over.correct_answer ?? "B",
    rationale_html: over.rationale_html ?? "<p>Fixed match. Correlate with is about something.</p>",
    stimulus_html: over.stimulus_html ?? PASSAGE_A,
  };
}

const work = (rows: Row[]) => rows.map((row) => ({ row, crossReferenceHtml: null }));

const roomy = { maxQuestions: 10, tokenCeiling: 1_000_000 };

const idsIn = (plan: PlannedBatch[]): string[] =>
  plan.flatMap((b) => b.questions.map((q) => q.row.id)).sort();

// ---------------------------------------------------------------------------
// 1. ONE REQUEST COVERS ONE PASSAGE AND ALL OF ITS QUESTIONS
// ---------------------------------------------------------------------------

describe("grouping by passage", () => {
  test("ten questions about one passage become ONE request", () => {
    const rows = Array.from({ length: 10 }, (_, i) => makeRow({ id: `q-${i + 1}`, position: i + 1 }));
    const plan = planBatches(work(rows), roomy);
    assert.equal(plan.length, 1, "ten questions about one passage must not become ten requests");
    assert.equal(plan[0].questions.length, 10);
    assert.deepEqual(
      plan[0].questions.map((q) => q.ordinal),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      "the questions in a request are numbered 1..n so the reply can name them"
    );
  });

  test("a different passage is never mixed into the same request", () => {
    const rows = [
      ...Array.from({ length: 3 }, (_, i) => makeRow({ id: `a-${i + 1}`, position: i + 1 })),
      ...Array.from({ length: 2 }, (_, i) =>
        makeRow({ id: `b-${i + 1}`, position: i + 4, stimulus_html: PASSAGE_B })
      ),
    ];
    const plan = planBatches(work(rows), roomy);
    assert.equal(plan.length, 2);
    for (const batch of plan) {
      const shas = new Set(batch.questions.map((q) => q.row.stimulus_html));
      assert.equal(shas.size, 1, "a request may carry exactly one passage");
    }
  });

  test("two sections are never merged, even when their passage text is identical", () => {
    const rows = [
      makeRow({ id: "p1-1", section_id: "2017-01-usa-reading-p1" }),
      makeRow({ id: "p2-1", section_id: "2017-01-usa-reading-p2" }),
    ];
    const plan = planBatches(work(rows), roomy);
    assert.equal(plan.length, 2, "the section is part of the grouping key, not just the passage");
  });

  test("a group larger than the batch size is SPLIT, and nothing is dropped", () => {
    const rows = Array.from({ length: 25 }, (_, i) => makeRow({ id: `q-${i + 1}`, position: i + 1 }));
    const plan = planBatches(work(rows), roomy);
    assert.equal(plan.length, 3);
    assert.equal(idsIn(plan).length, 25, "every question must survive the split");
    assert.equal(new Set(idsIn(plan)).size, 25, "and no question may be asked about twice");
    for (const batch of plan) {
      assert.deepEqual(
        batch.questions.map((q) => q.ordinal),
        batch.questions.map((_, i) => i + 1),
        "each request renumbers its own questions from 1"
      );
    }
  });

  test("a batch too large for the token window is split, never dropped", () => {
    const rows = Array.from({ length: 6 }, (_, i) => makeRow({ id: `q-${i + 1}`, position: i + 1 }));
    const tight = planBatches(work(rows), { maxQuestions: 10, tokenCeiling: 1_500 });
    assert.ok(tight.length > 1, "a window this small cannot hold six questions in one request");
    assert.equal(idsIn(tight).length, 6, "splitting for the window must not lose a question");
    for (const batch of tight) {
      assert.ok(batch.questions.length >= 1, "a batch is never empty");
    }
  });

  test("splitBatch halves a batch and renumbers both halves from 1", () => {
    const rows = Array.from({ length: 8 }, (_, i) => makeRow({ id: `q-${i + 1}`, position: i + 1 }));
    const [batch] = planBatches(work(rows), roomy);
    const halves = splitBatch(batch);
    assert.equal(halves.length, 2);
    assert.equal(halves[0].questions.length + halves[1].questions.length, 8);
    for (const half of halves) {
      assert.deepEqual(
        half.questions.map((q) => q.ordinal),
        half.questions.map((_, i) => i + 1)
      );
    }
    assert.equal(splitBatch(halves[0]).length, 2);
    const single = planBatches(work([makeRow({ id: "only" })]), roomy)[0];
    assert.deepEqual(splitBatch(single), [single], "one question cannot be split any further");
  });
});

// ---------------------------------------------------------------------------
// 2. THE MEASUREMENT THE WHOLE CHANGE EXISTS FOR
// ---------------------------------------------------------------------------

describe("tokens", () => {
  test("one request for the passage costs a fraction of one request per question", () => {
    const rows = Array.from({ length: 10 }, (_, i) => makeRow({ id: `q-${i + 1}`, position: i + 1 }));
    const [batch] = planBatches(work(rows), roomy);
    const batched = estimateBatchTokens(batch);
    const separately = rows.reduce((total, row) => total + oneAtATimeTokens(row), 0);
    assert.ok(
      batched < separately * 0.5,
      `batching must at least halve the bill: ${batched} vs ${separately}`
    );
  });

  test("the passage is paid for once per request, not once per question", () => {
    const long = `<p>${"The nanoscale behaviour of common salt is stranger than it looks. ".repeat(60)}</p>`;
    const one = planBatches(work([makeRow({ id: "q-1", stimulus_html: long })]), roomy)[0];
    const ten = planBatches(
      work(
        Array.from({ length: 10 }, (_, i) =>
          makeRow({ id: `q-${i + 1}`, position: i + 1, stimulus_html: long })
        )
      ),
      roomy
    )[0];
    assert.ok(
      estimateBatchTokens(ten) < estimateBatchTokens(one) * 4,
      "ten questions about one passage must not cost ten times one question"
    );
  });
});

// ---------------------------------------------------------------------------
// 3. THE PROMPT
// ---------------------------------------------------------------------------

describe("the prompt", () => {
  const rows = Array.from({ length: 3 }, (_, i) => makeRow({ id: `q-${i + 1}`, position: i + 1 }));
  const [batch] = planBatches(work(rows), roomy);
  const prompt = batchPrompt(batch);

  test("the passage appears exactly once", () => {
    const hits = [...prompt.matchAll(/stretching like taffy/g)].length;
    assert.equal(hits, 1, "the passage must be sent once for the whole batch");
  });

  test("every question carries its own id and its own number", () => {
    for (const question of batch.questions) {
      assert.ok(prompt.includes(question.row.id), `${question.row.id} is not named in the prompt`);
      assert.match(
        prompt,
        new RegExp(`QUESTION ${question.ordinal} of 3`),
        "each question must be numbered explicitly"
      );
    }
  });

  test("the reply shape is spelled out, and it has to carry the question back", () => {
    const source = read(SCRIPT_PATH);
    assert.match(source, /"answers"/, "the reply shape must be spelled out for the model");
    assert.match(source, /"id"/, "the reply must carry each question's own id back");
  });

  test("no line-number chip reaches the model", () => {
    assert.doesNotMatch(prompt, /line-num/);
    assert.doesNotMatch(prompt, /5 ?Inflexible/, "the chip's digit must not be left standing in the prose");
  });
});

// ---------------------------------------------------------------------------
// 4. CROSS-CONTAMINATION - THE RISK BATCHING INTRODUCES
// ---------------------------------------------------------------------------

describe("cross-contamination", () => {
  const rows = [
    makeRow({
      id: "q-1",
      position: 1,
      correct_answer: "B",
      stem_html: "<p>What does the passage suggest about salt at the nanoscale?</p>",
      choices: [
        { label: "A", html: "<p>It is brittle at every scale</p>" },
        { label: "B", html: "<p>It stretches at the nanoscale</p>" },
        { label: "C", html: "<p>It dissolves faster when cold</p>" },
        { label: "D", html: "<p>It cannot be photographed at all</p>" },
      ],
    }),
    makeRow({
      id: "q-2",
      position: 2,
      correct_answer: "D",
      stem_html: "<p>The author mentions taffy mainly in order to do what?</p>",
      choices: [
        { label: "A", html: "<p>Introduce a competing theory</p>" },
        { label: "B", html: "<p>Question an earlier measurement</p>" },
        { label: "C", html: "<p>Praise an unnamed laboratory</p>" },
        { label: "D", html: "<p>Make an unfamiliar behaviour easy to picture</p>" },
      ],
    }),
    makeRow({
      id: "q-3",
      position: 3,
      correct_answer: "A",
      stem_html: "<p>Which choice best describes the tone of the final sentence?</p>",
      choices: [
        { label: "A", html: "<p>Plainly descriptive</p>" },
        { label: "B", html: "<p>Openly hostile</p>" },
        { label: "C", html: "<p>Gently mocking</p>" },
        { label: "D", html: "<p>Deeply nostalgic</p>" },
      ],
    }),
  ];
  const [batch] = planBatches(work(rows), roomy);

  type Echoed = {
    label: string;
    opens: string;
    isCorrect: boolean;
    reason: string;
  };
  type Answered = {
    n?: number;
    id?: string;
    key?: string;
    focus?: string;
    summary: string;
    choices: Echoed[];
  };

  const answerFor = (
    question: (typeof batch.questions)[number],
    over: Partial<Answered> = {}
  ): Answered => ({
    n: question.ordinal,
    id: question.row.id,
    key: question.row.correct_answer ?? "",
    focus: question.focus,
    summary: `A perfectly ordinary summary for ${question.row.id} that is long enough to be worth storing.`,
    choices: (question.row.choices ?? []).map((c) => ({
      label: c.label,
      opens: c.html.replace(/<[^>]*>/g, " ").trim().split(/\s+/).slice(0, 3).join(" "),
      isCorrect: c.label === question.row.correct_answer,
      reason: `The reason ${c.label} is what it is, written out at a believable length.`,
    })),
    ...over,
  });

  const replyOf = (answers: Answered[]) => JSON.stringify({ answers });

  test("a clean reply comes back whole", () => {
    const result = readBatchReply(replyOf(batch.questions.map((q) => answerFor(q))), batch);
    assert.equal(result.batchProblem, null);
    assert.equal(result.answers.length, 3);
    assert.deepEqual(result.refused, []);
  });

  test("an answer that names a question we did not ask about is thrown away", () => {
    const reply = replyOf([
      answerFor(batch.questions[0]),
      answerFor(batch.questions[1], { id: "q-99" }),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 2, "the two good answers must survive");
    assert.ok(
      result.notes.some((n) => n.includes("q-99")),
      `the stray id must be reported: ${JSON.stringify(result.notes)}`
    );
  });

  test("an answer whose number does not match its id is refused", () => {
    const reply = replyOf([
      answerFor(batch.questions[0], { n: 3 }),
      answerFor(batch.questions[1]),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 2);
    const refused = result.refused.find((r) => r.questionId === "q-1");
    assert.ok(refused, "q-1 must be refused");
    assert.ok(refused.problems.some((p) => /question 3/.test(p)), JSON.stringify(refused));
  });

  test("an answer that does not name the right key is refused", () => {
    const reply = replyOf([
      answerFor(batch.questions[0], { key: "D" }),
      answerFor(batch.questions[1]),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 2);
    assert.ok(
      result.refused.some((r) => r.questionId === "q-1" && r.problems.some((p) => /answer key/i.test(p))),
      JSON.stringify(result.refused)
    );
  });

  test("an answer that names no key at all is refused", () => {
    const reply = replyOf([answerFor(batch.questions[0], { key: undefined })]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 0);
    assert.ok(result.refused.some((r) => r.problems.some((p) => /answer key/i.test(p))));
  });

  test("two answers claiming the same question are both refused", () => {
    const reply = replyOf([
      answerFor(batch.questions[0]),
      answerFor(batch.questions[1], { id: "q-1", n: 1 }),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 1, "only q-3 can be trusted");
    assert.equal(result.answers[0].questionId, "q-3");
    assert.ok(
      result.refused.some((r) => r.questionId === "q-1" && r.problems.some((p) => /both claim/i.test(p)))
    );
  });

  test("an answer that copies back ANOTHER question's words is refused and says whose", () => {
    const reply = replyOf([
      answerFor(batch.questions[0], { focus: batch.questions[1].focus }),
      answerFor(batch.questions[1]),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 2);
    const refused = result.refused.find((r) => r.questionId === "q-1");
    assert.ok(refused, "q-1 must be refused");
    assert.ok(
      refused.problems.some((p) => p.includes("q-2")),
      `the refusal must name the question it drifted onto: ${JSON.stringify(refused)}`
    );
  });

  test("an answer that opens an option with another question's option is refused", () => {
    const drifted = answerFor(batch.questions[0]);
    drifted.choices[3] = {
      label: "D",
      opens: "Make an unfamiliar",
      isCorrect: false,
      reason: "The reason D is what it is, written out at a believable length.",
    };
    const result = readBatchReply(replyOf([drifted, answerFor(batch.questions[1])]), batch);
    assert.equal(result.answers.length, 1);
    assert.ok(
      result.refused.some((r) => r.questionId === "q-1" && r.problems.some((p) => p.includes("q-2"))),
      JSON.stringify(result.refused)
    );
  });

  test("two answers given the same summary are drift onto the passage, and both go", () => {
    const same = "The passage explains that salt behaves unexpectedly when it is very small indeed.";
    const reply = replyOf([
      answerFor(batch.questions[0], { summary: same }),
      answerFor(batch.questions[1], { summary: same }),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 1);
    assert.equal(result.answers[0].questionId, "q-3");
  });

  test("a model that simply omits the echoes is trusted, because absence is not evidence", () => {
    const reply = replyOf([
      answerFor(batch.questions[0], { focus: undefined }),
      answerFor(batch.questions[1], { focus: "" }),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 2, "the echo check refuses on evidence, never on silence");
  });

  test("ONE bad answer never discards the good ones", () => {
    const reply = replyOf([
      answerFor(batch.questions[0], { key: "C" }),
      answerFor(batch.questions[1]),
      answerFor(batch.questions[2]),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 2);
    assert.equal(result.refused.length, 1);
  });

  test("a reply that is not JSON at all refuses the whole batch and stores nothing", () => {
    const result = readBatchReply("I am sorry, I cannot help with that.", batch);
    assert.ok(result.batchProblem, "the batch must be reported as a whole");
    assert.deepEqual(result.answers, []);
  });

  test("a question the model simply never answered is left for the next run", () => {
    const result = readBatchReply(replyOf([answerFor(batch.questions[0])]), batch);
    assert.equal(result.answers.length, 1);
    assert.deepEqual(result.missing, ["q-2", "q-3"]);
  });
});

// ---------------------------------------------------------------------------
// 4b. THE MODEL IS NEVER SHOWN A LINE NUMBER, BY THE SOURCE TEXT EITHER
// ---------------------------------------------------------------------------
//
// Eight of the nine refusals on the first batched dry run were line citations
// copied out of the source rationale the model was handed. The validator
// caught every one, which is the point of it - but the tokens were already
// spent, so the citation now comes out of the input as well.

describe("line citations in the source text the model is shown", () => {
  test("a citation is replaced by words a student can act on", () => {
    assert.equal(
      withoutLineCitations("The narrator says so, as described in lines 12-15 of the passage."),
      "The narrator says so, as described in the passage of the passage."
    );
    assert.equal(withoutLineCitations("Lines 59-62 explain that"), "the passage explain that");
  });

  test("nothing that reaches the model still carries one", () => {
    const samples = [
      "The narrator says so, as described in lines 12-15.",
      "Lines 59-62 explain that the mimosa remembers.",
      "See lines 4-7 and 12 for the evidence.",
      "As used in line 20, faculties most nearly means abilities.",
      "The best evidence is in lines 33, 34 and 35.",
    ];
    for (const sample of samples) {
      assert.equal(
        citesALineNumber(withoutLineCitations(sample)),
        false,
        `a citation survived: ${withoutLineCitations(sample)}`
      );
    }
  });

  test("ordinary prose about lines is left alone", () => {
    assert.equal(
      withoutLineCitations("the author's line of reasoning is hard to underline"),
      "the author's line of reasoning is hard to underline"
    );
  });

  test("the source paper's own row is untouched by any of this", () => {
    // The replacement shapes ONE prompt. It has no path to the stored text:
    // the generator writes to its own table and never names the source column.
    const source = read(SCRIPT_PATH);
    const call = source.indexOf("withoutLineCitations(plainText(row.rationale_html");
    assert.ok(call > -1, "the strip must be applied where the prompt is built");
    assert.equal(
      [...source.matchAll(/withoutLineCitations\(/g)].length,
      2,
      "declared once and called once - it must not reach anything but the prompt"
    );
    const stored = source.slice(source.indexOf("const rows = good.map"));
    assert.doesNotMatch(
      stored.slice(0, stored.indexOf("}));")),
      /^\s*rationale_html\s*:/m,
      "the row that is written may not carry the source paper's own column"
    );
  });
});

// ---------------------------------------------------------------------------
// 5. PACING ON THE REAL SIGNAL, NOT ON A GUESS
// ---------------------------------------------------------------------------

describe("token pacing", () => {
  test("Groq's reset durations are read as they are actually written", () => {
    assert.equal(parseResetDuration("7.66s"), 7660);
    assert.equal(parseResetDuration("2m59.56s"), 179560);
    assert.equal(parseResetDuration("500ms"), 500);
    assert.equal(parseResetDuration("1m30s"), 90000);
    assert.equal(parseResetDuration("3"), 3000);
    assert.equal(parseResetDuration(null), null);
    assert.equal(parseResetDuration("later"), null);
  });

  test("the window comes from the response's own headers", () => {
    const headers = new Headers({
      "x-ratelimit-limit-tokens": "8000",
      "x-ratelimit-remaining-tokens": "1200",
      "x-ratelimit-reset-tokens": "8s",
    });
    const window = readRateWindow(headers, 6000, 1_000_000);
    assert.equal(window.limitTokens, 8000);
    assert.equal(window.remainingTokens, 1200);
    assert.equal(window.resetAtMs, 1_008_000);
    assert.equal(window.measured, true);
  });

  test("with no headers at all it says so rather than pretending to know", () => {
    const window = readRateWindow(new Headers({}), 6000, 1_000_000);
    assert.equal(window.measured, false);
    assert.equal(window.limitTokens, 6000);
  });

  test("a batch that fits waits for nothing", () => {
    const window = { limitTokens: 8000, remainingTokens: 5000, resetAtMs: 1_060_000, measured: true };
    assert.equal(waitForTokens(window, 4000, 1_000_000), 0);
  });

  test("a batch that does not fit waits for the window to refill, not for a guess", () => {
    const window = { limitTokens: 8000, remainingTokens: 900, resetAtMs: 1_008_000, measured: true };
    const wait = waitForTokens(window, 4000, 1_000_000);
    assert.ok(wait >= 8000, `expected a wait until the reset, got ${wait}`);
    assert.ok(wait < 20_000, "and not an arbitrarily long one");
  });
});

// ---------------------------------------------------------------------------
// 6. EVERY GUARD THAT WAS THERE BEFORE IS STILL THERE
// ---------------------------------------------------------------------------

describe("the guards batching must not weaken", () => {
  const source = read(SCRIPT_PATH);

  test("the validator is still the one gate, reused as it is", () => {
    assert.match(source, /from "@\/lib\/paper-explanations"/);
    assert.match(source, /validateSatTopExplanation\(/, "every candidate still goes through the validator");
  });

  test("the run still reads the real rate-limit headers", () => {
    assert.match(source, /x-ratelimit-remaining-tokens/);
    assert.match(source, /x-ratelimit-reset-tokens/);
    assert.match(source, /retry-after/i);
  });

  test("a dry run is still the default and --write is still required", () => {
    assert.match(source, /--write/);
    assert.match(source, /dry run/i);
  });

  test("a question that already has a row is still skipped", () => {
    assert.match(source, /existing\.has\(/);
  });

  test("the retry is still narrow: transient failures only", () => {
    assert.match(source, /function isTransientFailure/);
    assert.match(source, /rate_limited\|upstream\|network/);
  });
});

// ---------------------------------------------------------------------------
// 7. THE WHOLE PASSAGE, OR NOTHING AT ALL
// ---------------------------------------------------------------------------
//
// The cap used to be applied to the HTML. A line-number chip every fifth
// printed line roughly DOUBLES a passage's markup without adding a single word,
// so three of the four passages in the dry run of 2026-09-11 were sliced to
// about 2,930 characters of text out of ~4,400. The questions then asked about
// words the model had never been shown, and it described them confidently
// anyway, reverse-engineered from the answer key it had been handed.
//
// So the cap is measured on the WORDS, and a passage that genuinely will not
// fit refuses its questions rather than drafting them from a fragment.

const sentenceOf = (n: number) =>
  `Sentence number ${n} says something quite particular about the salt and about nothing else.`;

/** A passage as the bank stores one: a line-number chip every fifth printed line. */
const chipped = (lines: string[]): string =>
  `<p>${lines
    .map(
      (line, i) =>
        `${(i + 1) % 5 === 0 ? `<span class="line-num">${i + 1}</span>` : ""}<em>${line}</em><br/>`
    )
    .join("")}</p>`;

describe("the whole passage, or nothing at all", () => {
  const shortWords = Array.from({ length: 55 }, (_, i) => sentenceOf(i + 1));
  const heavy = chipped(shortWords);

  test("a passage whose MARKUP is long but whose WORDS are short is sent whole", () => {
    assert.ok(heavy.length > 6_000, `the fixture must be long in markup: ${heavy.length}`);
    const row = makeRow({ id: "q-1", stimulus_html: heavy });
    const passage = passagePlainFor(row);
    assert.equal(passage.tooLong, false);
    assert.ok(
      passage.plain.length < MAX_PASSAGE_PLAIN_CHARS,
      `the fixture must be short in words: ${passage.plain.length}`
    );
    assert.ok(passage.plain.includes(sentenceOf(1)), "the passage must start where the passage starts");
    assert.ok(
      passage.plain.includes(sentenceOf(55)),
      "and it must still carry its LAST sentence - that is the half the drafts invented"
    );
    const [batch] = planBatches(work([row]), roomy);
    assert.ok(batchPrompt(batch).includes(sentenceOf(55)), "the prompt must carry the whole passage");
  });

  test("the words are counted, not the markup", () => {
    const row = makeRow({ id: "q-1", stimulus_html: heavy });
    const passage = passagePlainFor(row);
    assert.ok(
      heavy.length > MAX_PASSAGE_PLAIN_CHARS && passage.plain.length < MAX_PASSAGE_PLAIN_CHARS,
      "the markup crosses the cap and the words do not, which is the whole bug"
    );
    assert.ok(
      heavy.length - passage.plain.length > 1_000,
      "a thousand characters of the length are markup a student never reads"
    );
    assert.doesNotMatch(passage.plain, /line-num|<em>|<br/, "no markup reaches the model");
  });

  test("a passage genuinely longer than the cap REFUSES its questions rather than drafting a fragment", () => {
    const tooMany = Array.from({ length: 200 }, (_, i) => sentenceOf(i + 1));
    const long = chipped(tooMany);
    const row = makeRow({ id: "q-1", stimulus_html: long });
    const passage = passagePlainFor(row);
    assert.equal(passage.tooLong, true, `${passage.plain.length} characters must not fit`);

    const screened = screenWork(work([row]));
    assert.deepEqual(screened.drafted, [], "not one question about a cut passage may be asked");
    assert.equal(screened.refused.length, 1);
    assert.equal(screened.refused[0].row.id, "q-1");
    assert.match(screened.refused[0].reason, /passage/i);
    assert.equal(screened.refused[0].kind, "passage-too-long");
    assert.equal(
      planBatches(screened.drafted, roomy).length,
      0,
      "and no request is built for it at all"
    );
  });

  test("nothing that reaches the model is a fragment of a passage", () => {
    const source = read(SCRIPT_PATH);
    assert.doesNotMatch(
      source,
      /passagePlain:\s*plainText\(marked\.slice/,
      "a sliced passage may never be put in a prompt"
    );
    assert.match(source, /MAX_PASSAGE_PLAIN_CHARS/, "the cap is on the plain text");
  });
});

// ---------------------------------------------------------------------------
// 8. A QUESTION ABOUT A PICTURE CANNOT BE ANSWERED FROM PROSE
// ---------------------------------------------------------------------------
//
// Two entries in the sample of 2026-09-11 were "according to the graph"
// questions. There was no graph in the input - a chart is stored as an <svg>
// whose text is axis labels, never the bar heights - and the draft still stated
// a measurement as fact: "The bar aligns closely with the 17% tick". That is
// the most damaging kind of invention, because it is checkable and wrong.
//
// A refusal here is correct and costs nothing. A fabricated chart reading costs
// a student the question.

const CHART_SVG =
  '<figure><svg viewBox="0 0 400 300"><text>0</text><text>10</text><text>20</text>' +
  '<text>Mean leaf openness</text><rect x="10" y="20" width="5" height="100"/></svg>' +
  "<figcaption>Response of Mimosa pudica Leaves to Repeated Drops</figcaption></figure>";

const DATA_TABLE =
  "<table><tr><th>Game</th><th>Predicted</th><th>Actual</th></tr>" +
  "<tr><td>1</td><td>43.6%</td><td>77.8%</td></tr>" +
  "<tr><td>2</td><td>46.4%</td><td>80.2%</td></tr></table>";

describe("a question about a figure the input does not carry", () => {
  const passageWithChart = `<p>The mimosa folded its leaves and then stopped bothering.</p>${CHART_SVG}`;

  test('"According to the graph" is refused, because the graph is a picture', () => {
    const row = makeRow({
      id: "fig-1",
      stem_html: "<p>According to the graph, the mean leaf openness after one hour was closest to</p>",
      stimulus_html: passageWithChart,
    });
    const refusal = figureRefusal(row);
    assert.ok(refusal, "a chart question must be refused, not guessed at");
    assert.match(refusal, /graph|figure|picture/i);
  });

  test("an ordinary prose question about the same passage is still drafted", () => {
    const row = makeRow({
      id: "prose-1",
      stem_html: "<p>The author uses the word bothering mainly to suggest that the plant</p>",
      stimulus_html: passageWithChart,
    });
    assert.equal(figureRefusal(row), null, "one figure in a passage may not refuse the whole passage");
  });

  test("a question whose OWN html carries a picture is refused", () => {
    const row = makeRow({
      id: "fig-2",
      stem_html: `<p>In the figure above, what is the value of x ?</p>${CHART_SVG}`,
      stimulus_html: null,
    });
    assert.ok(figureRefusal(row), "an <svg> inside the question is a picture nobody read");
  });

  test("a TABLE's numbers really are in the input, so a table question is drafted", () => {
    const row = makeRow({
      id: "tab-1",
      stem_html:
        "<p>According to the table, the actual percentage of trustworthy trustees was smallest in</p>",
      stimulus_html: `<p>People are more cynical than the evidence warrants.</p>${DATA_TABLE}`,
    });
    assert.equal(
      figureRefusal(row),
      null,
      "a table's cells survive as text, so its data IS in what the model is given"
    );
  });

  test("a table question is still refused when a picture sits beside the table", () => {
    const row = makeRow({
      id: "tab-2",
      stem_html: "<p>According to the graph, the largest share was recorded in</p>",
      stimulus_html: `<p>Trust is misjudged.</p>${DATA_TABLE}${CHART_SVG}`,
    });
    assert.ok(figureRefusal(row), "the graph is still a picture even when a table is nearby");
  });

  test("a metaphor is not a figure, and refusing it would cost a question for nothing", () => {
    const row = makeRow({
      id: "prose-2",
      stem_html: "<p>In the first paragraph, the main purpose of Douglas's discussion is to</p>",
      choices: [
        {
          label: "A",
          html: "<p>account for the image of the United States as powerful and admirable.</p>",
        },
        { label: "B", html: "<p>confirm that a historical figure may receive justice.</p>" },
        { label: "C", html: "<p>describe his role in the history of illustration.</p>" },
        { label: "D", html: "<p>map out an argument he later abandons.</p>" },
      ],
      stimulus_html: "<p>Douglas spoke about the growth of the territory.</p>",
    });
    assert.equal(figureRefusal(row), null, JSON.stringify(figureRefusal(row)));
  });

  test("a refused figure question never reaches a request", () => {
    const figure = makeRow({
      id: "fig-3",
      stem_html: "<p>Based on the data in the graph, the rate was highest when</p>",
      stimulus_html: passageWithChart,
    });
    const prose = makeRow({
      id: "prose-3",
      stem_html: "<p>The passage most strongly suggests that the plant</p>",
      stimulus_html: passageWithChart,
    });
    const screened = screenWork(work([figure, prose]));
    assert.deepEqual(
      screened.drafted.map((w) => w.row.id),
      ["prose-3"],
      "the prose question is kept and only the chart question goes"
    );
    assert.equal(screened.refused[0].kind, "figure");
    assert.equal(idsIn(planBatches(screened.drafted, roomy)).includes("fig-3"), false);
  });
});

// ---------------------------------------------------------------------------
// 9. A LINE-REFERENCE OPTION IS RESOLVED TO THE SENTENCE IT POINTS AT
// ---------------------------------------------------------------------------
//
// Both "which choice provides the best support" items in the sample of
// 2026-09-11 carried a per-choice reason describing a DIFFERENT choice's cited
// lines - one was a clean one-slot shift, where D's reason described B's
// sentence. The options are line numbers and elided fragments, so the model was
// guessing at which sentence each one meant.
//
// Now every option's fragment is resolved against the passage - inside the
// window its own line numbers name, so a fragment that opens with a common word
// lands on the right one - and the sentence is printed beside the option. A
// fragment that cannot be resolved refuses the question rather than guessing.

const EVIDENCE_LINES = [
  "But the harbour was quiet, and nobody came down to meet the boat.",
  "My father had promised a letter and no letter had come.",
  "We waited on the step until the lamps were lit along the wall.",
  "The bookseller shut his door and turned the sign over without looking up.",
  "A gull walked the length of the wall and then thought better of it.",
  "But the letters kept arriving all through that winter,",
  "and my father read every one of them aloud to the children.",
  "The room was cold and the reading went on anyway.",
  "Nobody said what everybody had already worked out for themselves.",
  "The season turned and the boats came back to the harbour.",
  "The bookseller looked at the parcel for a long time",
  "and said that he was content to wait another week for the rest of it.",
  "That was the last of the parcels for a while.",
  "The lamps were lit earlier every evening.",
  "Winter did what winter does to a harbour town.",
];

const EVIDENCE_PASSAGE = chipped(EVIDENCE_LINES);

const evidenceRow = (over: Partial<Row> = {}): Row =>
  makeRow({
    id: "ev-1",
    position: 4,
    correct_answer: "B",
    stem_html: "<p>Which choice provides the best evidence for the answer to the previous question?</p>",
    stimulus_html: EVIDENCE_PASSAGE,
    choices: [
      { label: "A", html: "<p>Lines 1-2 (“But the . . . come”)</p>" },
      { label: "B", html: "<p>Lines 6-7 (“But the . . . children”)</p>" },
      { label: "C", html: "<p>Lines 11-12 (“The bookseller . . . content”)</p>" },
      { label: "D", html: "<p>Lines 14-15 (“The lamps . . . town”)</p>" },
    ],
    ...over,
  });

describe("line-reference options", () => {
  test("every option is resolved to the words it actually points at", () => {
    const resolved = resolveCitedOptions(evidenceRow());
    assert.equal(resolved.length, 4, "all four options are line references");
    const byLabel = new Map(resolved.map((r) => [r.label, r.cited ?? ""]));
    assert.match(byLabel.get("B") ?? "", /letters kept arriving/);
    assert.match(byLabel.get("B") ?? "", /aloud to the children/);
    assert.match(byLabel.get("C") ?? "", /content to wait another week/);
  });

  test("a fragment that opens with a common word lands inside ITS OWN lines", () => {
    // "But the" opens line 1 AND line 6. The first-match answer is the one-slot
    // shift that put B's sentence under D in the sample.
    const byLabel = new Map(resolveCitedOptions(evidenceRow()).map((r) => [r.label, r.cited ?? ""]));
    assert.match(byLabel.get("A") ?? "", /harbour was quiet/, "A cites lines 1-2");
    assert.doesNotMatch(byLabel.get("B") ?? "", /harbour was quiet/, "B is NOT line 1");
    assert.doesNotMatch(byLabel.get("C") ?? "", /shut his door/, "C is line 11, not line 4");
  });

  test("the resolved sentence is printed in the prompt beside its own option", () => {
    const [batch] = planBatches(work([evidenceRow()]), roomy);
    const prompt = batchPrompt(batch);
    const atB = prompt.indexOf("B. Lines 6-7");
    const atC = prompt.indexOf("C. Lines 11-12");
    assert.ok(atB > -1 && atC > atB, "the options are still printed as the student sees them");
    const betweenBandC = prompt.slice(atB, atC);
    assert.match(betweenBandC, /letters kept arriving/, "B's own words sit under B");
    assert.doesNotMatch(betweenBandC, /content to wait/, "and C's words do not");
  });

  test("a fragment nothing in the passage answers to refuses the question", () => {
    const row = evidenceRow({
      id: "ev-2",
      choices: [
        { label: "A", html: "<p>Lines 1-2 (“But the . . . come”)</p>" },
        { label: "B", html: "<p>Lines 6-7 (“But the . . . children”)</p>" },
        { label: "C", html: "<p>Lines 11-12 (“A ship that never . . . anchored”)</p>" },
        { label: "D", html: "<p>Lines 14-15 (“The lamps . . . town”)</p>" },
      ],
    });
    const refusal = citedOptionsRefusal(row);
    assert.ok(refusal, "a guess is worse than a refusal here");
    assert.match(refusal, /\bC\b/, `the refusal must name the option: ${refusal}`);
    const screened = screenWork(work([row]));
    assert.deepEqual(screened.drafted, []);
    assert.equal(screened.refused[0].kind, "line-reference");
  });

  test("an abbreviation is not the end of a sentence", () => {
    // "(e.g., $5 becomes $20)" is live passage text in 2017-08-usa-reading-p4,
    // and stopping at the stop inside "e.g." cut a resolved option off at "(e."
    const lines = [
      "The truster is given money to keep or to hand over to a stranger.",
      "If the truster hands the money over, the amount is quadrupled",
      "(e.g., $5 becomes $20), and the trustee can split it evenly between themselves.",
      "Most trusters underestimate their fellow participants.",
      "The studies were run twice.",
      "The results did not change.",
    ];
    const row = makeRow({
      id: "abbr-1",
      stimulus_html: chipped(lines),
      choices: [
        { label: "A", html: "<p>Lines 1-1 (“The truster . . . stranger”)</p>" },
        { label: "B", html: "<p>Lines 2-3 (“If the . . . themselves”)</p>" },
        { label: "C", html: "<p>Lines 4-4 (“Most trusters . . . participants”)</p>" },
        { label: "D", html: "<p>Lines 5-6 (“The studies . . . change”)</p>" },
      ],
    });
    const cited = new Map(resolveCitedOptions(row).map((c) => [c.label, c.cited ?? ""]));
    assert.match(cited.get("B") ?? "", /\$5 becomes \$20/);
    assert.match(cited.get("B") ?? "", /themselves/, `B was cut short: ${cited.get("B")}`);
  });

  test("a pointer the transcription mangled is still read, not silently skipped", () => {
    // Live text, 2017-08-usa-reading-p2-003 option A: no space after "Lines"
    // and no closing quotation mark. A pointer this does not recognise is one
    // nothing resolves and nothing refuses, and the model guesses at it alone.
    const row = evidenceRow({
      id: "ev-3",
      choices: [
        { label: "A", html: "<p>Lines1-2 (“But the...come)</p>" },
        { label: "B", html: "<p>Lines 6-7 (“But the . . . children”)</p>" },
        { label: "C", html: "<p>Lines 11-12 (“The bookseller . . . content”)</p>" },
        { label: "D", html: "<p>Lines 14-15 (“The lamps . . . town”)</p>" },
      ],
    });
    const byLabel = new Map(resolveCitedOptions(row).map((r) => [r.label, r.cited ?? ""]));
    assert.match(byLabel.get("A") ?? "", /harbour was quiet/, "A is still resolved to its own lines");
    assert.equal(citedOptionsRefusal(row), null);
  });

  test("a question with no line-reference options is left completely alone", () => {
    const row = makeRow({ id: "plain-1" });
    assert.deepEqual(resolveCitedOptions(row), []);
    assert.equal(citedOptionsRefusal(row), null);
    assert.equal(screenWork(work([row])).drafted.length, 1);
  });

  test("the resolved words are the passage's own, so a quotation of them verifies", () => {
    const row = evidenceRow();
    const cited = resolveCitedOptions(row).find((r) => r.label === "B")?.cited ?? "";
    assert.ok(cited.length > 20);
    assert.deepEqual(
      unverifiableQuotes(`<p>Option B points at "${cited}".</p>`, [
        row.stimulus_html ?? "",
        row.stem_html ?? "",
        ...(row.choices ?? []).map((c) => c.html),
      ]),
      [],
      "what is printed beside the option must be quotable without being refused"
    );
  });

  test("the model is told not to repeat the numbers it can see in those options", () => {
    const source = read(SCRIPT_PATH);
    const [batch] = planBatches(work([evidenceRow()]), roomy);
    assert.doesNotMatch(plainText(batchPrompt(batch)).replace(/Lines? \d/g, ""), /\bline \d/i);
    assert.match(source, /THE WORDS/i, "the resolved words are labelled for the model");
  });
});

// ---------------------------------------------------------------------------
// 10. AN EXPLANATION MAY NOT ARGUE FOR A LETTER IT IS NOT STORED AGAINST
// ---------------------------------------------------------------------------
//
// 2017-08-usa-reading-p3-005 argued choice C's content and concluded D. That is
// downstream of a truncated passage and should not survive a whole one - but
// "should not" is not a guarantee, and this is what a guarantee costs.

describe("an explanation that contradicts the letter it is stored against", () => {
  test("a summary that concludes another letter is caught", () => {
    assert.equal(namesADifferentLetterAsCorrect("The correct answer is C.", "D"), "C");
    assert.equal(namesADifferentLetterAsCorrect("So choice C is correct here.", "D"), "C");
    assert.equal(namesADifferentLetterAsCorrect("Choice C is the best answer.", "D"), "C");
  });

  test("agreeing with the key is not a contradiction", () => {
    assert.equal(namesADifferentLetterAsCorrect("The correct answer is D.", "D"), null);
    assert.equal(namesADifferentLetterAsCorrect("Choice D is correct.", "D"), null);
  });

  test("naming another option without concluding it is ordinary explaining", () => {
    assert.equal(
      namesADifferentLetterAsCorrect("Choice C is not the correct answer because it is too narrow.", "D"),
      null
    );
    assert.equal(
      namesADifferentLetterAsCorrect("Choice A describes the weather and choice B describes the boat.", "D"),
      null
    );
  });

  test("a batched answer that argues for another letter is refused", () => {
    const rows = [
      makeRow({ id: "c-1", position: 1, correct_answer: "B" }),
      makeRow({ id: "c-2", position: 2, correct_answer: "B" }),
    ];
    const [batch] = planBatches(work(rows), roomy);
    const answer = (id: string, summary: string) => ({
      n: batch.questions.findIndex((q) => q.row.id === id) + 1,
      id,
      key: "B",
      focus: batch.questions.find((q) => q.row.id === id)?.focus,
      summary,
      choices: (rows[0].choices ?? []).map((c) => ({
        label: c.label,
        opens: c.html.replace(/<[^>]*>/g, " ").trim().split(/\s+/).slice(0, 3).join(" "),
        isCorrect: c.label === "B",
        reason: `The reason ${c.label} is what it is, written out at a believable length.`,
      })),
    });
    const reply = JSON.stringify({
      answers: [
        answer("c-1", "The whole argument here is that the correct answer is D, which is what the salt does."),
        answer("c-2", "A perfectly ordinary summary for c-2 that is long enough to be worth storing at all."),
      ],
    });
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 1, "only the answer that agrees with itself survives");
    assert.equal(result.answers[0].questionId, "c-2");
    assert.ok(
      result.refused.some((r) => r.questionId === "c-1" && r.problems.some((p) => /\bD\b/.test(p))),
      JSON.stringify(result.refused)
    );
  });
});

// ---------------------------------------------------------------------------
// 11. THE QUOTE CHECK REFUSES INVENTIONS, NOT PUNCTUATION
// ---------------------------------------------------------------------------
//
// Two mechanical refusals in the sample of 2026-09-11 were the checker's fault
// rather than the draft's. Both fixes normalise the SAME way on both sides, so
// a quotation still has to genuinely appear in the source.

describe("quotations are compared on words, not on punctuation", () => {
  // <em>Lincoln</em>, becomes "Lincoln ," once the markup is stripped, and 22
  // of the 39 English passages in the bank carry an artefact like it.
  const ITALIC_SOURCE =
    "<p>She watched Spielberg's 2012 historical drama <em>Lincoln</em>, a film focused on the amendment.</p>";

  test("a space left behind by italic markup does not make a real quotation unverifiable", () => {
    assert.deepEqual(
      unverifiableQuotes('<p>The writer names "drama Lincoln, a film focused on the amendment".</p>', [
        ITALIC_SOURCE,
      ]),
      []
    );
  });

  test("a non-breaking hyphen is the same word as a hyphen", () => {
    const source = "<p>The self-taught bookseller kept a well-known ledger.</p>";
    assert.deepEqual(
      unverifiableQuotes('<p>It calls him a "self‑taught bookseller".</p>', [source]),
      [],
      "U+2011 is a hyphen a model types, not a different word"
    );
  });

  test("a trailing comma inside the quotation mark is punctuation, not a mismatch", () => {
    const source = "<p>He waited, and then he went home, tired of the whole business.</p>";
    assert.deepEqual(unverifiableQuotes('<p>The passage says "he went home,".</p>', [source]), []);
    assert.deepEqual(unverifiableQuotes('<p>The passage says "and then he went home,"</p>', [source]), []);
  });

  test("AND A QUOTATION THAT IS NOT THERE IS STILL REFUSED", () => {
    const source = "<p>He waited, and then he went home, tired of the whole business.</p>";
    assert.deepEqual(unverifiableQuotes('<p>It says "he went to the harbour".</p>', [source]), [
      "he went to the harbour",
    ]);
    assert.deepEqual(
      unverifiableQuotes('<p>It says "the bar aligns closely with the 17% tick".</p>', [source]),
      ["the bar aligns closely with the 17% tick"]
    );
    assert.deepEqual(
      unverifiableQuotes('<p>It says "he went home tired of the whole business and slept".</p>', [source]),
      ["he went home tired of the whole business and slept"],
      "extra words are not punctuation"
    );
  });
});

// ---------------------------------------------------------------------------
// 12. THE MARK THE QUESTION IS ACTUALLY ABOUT
// ---------------------------------------------------------------------------
//
// THE DEFECT THIS SECTION EXISTS FOR, and it is live text from the dry run of
// 2026-09-11. 2017-05-usa-writing-p1-010 underlines
//
//     revenue: if sites of natural beauty
//
// - a COLON - and the draft called it a comma, twice. So it never named the
// error the question tests, and a student reading it learns the wrong rule.
// The same request produced the mirror image in its sibling
// 2017-05-usa-writing-p1-005: a colon that is genuinely question 10's turned up
// there as a rejected option that 005 never offered.
//
// Two things had to change, and they are different in kind:
//
//   THE MODEL IS GIVEN THE MARK. The underlined characters are printed
//   verbatim beside the question, with the words either side of them, and
//   option A's "NO CHANGE" is resolved to those same characters. Nothing is
//   left to be inferred from a tag-stripped passage.
//
//   AND THE MARK IS CHECKED. A punctuation mark an answer NAMES has to be in
//   the words that answer is about - the option's own text, or the underlined
//   run the options replace. This is checkable without understanding one word
//   of the grammar, and it is what catches the case above.

const MARKED_PASSAGE =
  '<p><span class="line-num">45</span>Many communities in the United States could gain significant tourist ' +
  '<span class="q-num">10</span><u>revenue: if sites of natural beauty</u> or historical significance were ' +
  "granted national park status. Where protection does have a major economic impact is in local " +
  '<span class="q-num">5</span><u>communities visitors</u> need food, fuel, and lodging.</p>';

const markedRow = (over: Partial<Row> & { id: string }): Row =>
  makeRow({ section_id: "2017-05-usa-writing-p1", stem_html: "", stimulus_html: MARKED_PASSAGE, ...over });

/** 2017-05-usa-writing-p1-010: the underlined run holds a COLON. */
const colonRow = () =>
  markedRow({
    id: "w-10",
    position: 10,
    correct_answer: "D",
    choices: [
      { label: "A", html: "NO CHANGE" },
      { label: "B", html: "revenue, if sites of natural beauty," },
      { label: "C", html: "revenue if sites of natural beauty," },
      { label: "D", html: "revenue if sites of natural beauty" },
    ],
  });

/** 2017-05-usa-writing-p1-005: no colon anywhere in it, in any option. */
const runOnRow = () =>
  markedRow({
    id: "w-5",
    position: 5,
    correct_answer: "D",
    choices: [
      { label: "A", html: "NO CHANGE" },
      { label: "B", html: "communities; while visitors" },
      { label: "C", html: "communities, visitors" },
      { label: "D", html: "communities. Visitors" },
    ],
  });

describe("the underlined mark reaches the model verbatim", () => {
  test("the underlined characters are read off the passage, colon and all", () => {
    const mark = underlinedMarkFor(colonRow());
    assert.ok(mark, "a Writing question's underlined run must be found");
    assert.equal(mark.span, "revenue: if sites of natural beauty");
    assert.match(mark.before, /significant tourist$/, "the words immediately before it come too");
    assert.match(mark.after, /^or historical significance/, "and the words immediately after it");
  });

  test("a question with no underlined run says so rather than inventing one", () => {
    assert.equal(underlinedMarkFor(makeRow({ id: "plain-9" })), null);
  });

  test("the prompt prints the mark itself, not a paraphrase of it", () => {
    const [batch] = planBatches(work([colonRow()]), roomy);
    const prompt = batchPrompt(batch);
    assert.match(prompt, /THE UNDERLINED WORDS[^\n]*revenue: if sites of natural beauty/);
    assert.match(
      prompt,
      /significant tourist[^\n]*revenue: if sites of natural beauty[^\n]*or historical significance/,
      "the characters either side of the mark are printed with it"
    );
  });

  test("the punctuation inside the mark is named for the model, mechanically", () => {
    const [batch] = planBatches(work([colonRow()]), roomy);
    assert.match(batchPrompt(batch), /THE PUNCTUATION IN THEM: colon/);
    const [plain] = planBatches(work([runOnRow()]), roomy);
    assert.match(
      batchPrompt(plain),
      /THE PUNCTUATION IN THEM: none at all/,
      "a run-on's underlined words carry no mark, and saying so is the point of the line"
    );
  });

  test('"NO CHANGE" is resolved to the characters it keeps', () => {
    const [batch] = planBatches(work([colonRow()]), roomy);
    const prompt = batchPrompt(batch);
    const atA = prompt.indexOf("A. NO CHANGE");
    const atB = prompt.indexOf("B. revenue,");
    assert.ok(atA > -1 && atB > atA);
    assert.match(
      prompt.slice(atA, atB),
      /revenue: if sites of natural beauty/,
      "option A must say what leaving the words alone actually leaves"
    );
    assert.equal(optionTextFor(colonRow(), "A"), "revenue: if sites of natural beauty");
    assert.equal(optionTextFor(colonRow(), "B"), "revenue, if sites of natural beauty,");
  });

  test("no line-number chip rides along with the mark's context", () => {
    const [batch] = planBatches(work([colonRow(), runOnRow()]), roomy);
    const prompt = batchPrompt(batch);
    assert.doesNotMatch(prompt, /line-num/);
    assert.doesNotMatch(prompt, /45 ?Many/, "the chip's digit must not be left standing in the prose");
  });

  test("the model is told to read the punctuation and to describe rather than label", () => {
    const source = read(SCRIPT_PATH);
    assert.match(source, /A colon \(:\) is not a comma/i, "the confusion has to be named for the model");
    assert.match(
      source,
      /comma splice/i,
      "naming a construction is the mistake the prompt has to warn against"
    );
  });
});

describe("a punctuation mark an answer names has to be there", () => {
  const rows = [colonRow(), runOnRow()];
  const [batch] = planBatches(work(rows), roomy);

  type Choice = { label: string; opens: string; isCorrect: boolean; reason: string };
  const answerFor = (
    question: (typeof batch.questions)[number],
    reasons: Record<string, string> = {},
    summary?: string
  ) => ({
    n: question.ordinal,
    id: question.row.id,
    key: question.row.correct_answer ?? "",
    focus: question.focus,
    summary:
      summary ??
      `Choice ${question.row.correct_answer} is the one that leaves the sentence able to be read straight through, which is what ${question.row.id} is asking about.`,
    choices: (question.row.choices ?? []).map(
      (c): Choice => ({
        label: c.label,
        opens: plainText(c.html).split(/\s+/).slice(0, 3).join(" "),
        isCorrect: c.label === question.row.correct_answer,
        reason: reasons[c.label] ?? `Option ${c.label} is what it is, written out at a believable length.`,
      })
    ),
  });
  const replyOf = (answers: unknown[]) => JSON.stringify({ answers });
  const forId = (id: string) => batch.questions.find((q) => q.row.id === id)!;

  test("THE BLOCKING CASE: a reason that calls the colon a comma is refused", () => {
    const reply = replyOf([
      answerFor(forId("w-10"), {
        A: 'The comma after "revenue" incorrectly separates the conditional clause.',
      }),
    ]);
    const result = readBatchReply(reply, batch);
    assert.equal(result.answers.length, 0, "this is the draft that taught a student the wrong rule");
    const refused = result.refused.find((r) => r.questionId === "w-10");
    assert.ok(refused, "w-10 must be refused");
    assert.ok(
      refused.problems.some((p) => /comma/.test(p) && /\bA\b/.test(p)),
      `the refusal must name the mark and the option: ${JSON.stringify(refused)}`
    );
  });

  test("and the same reason naming the mark that IS there is kept", () => {
    const reply = replyOf([
      answerFor(forId("w-10"), {
        A: 'The colon after "revenue" wrongly promises a list or an explanation, and none follows.',
      }),
    ]);
    const result = readBatchReply(reply, batch);
    assert.deepEqual(result.refused, [], JSON.stringify(result.refused));
    assert.equal(result.answers.length, 1);
  });

  test("saying a mark is NOT there is not a claim that it is", () => {
    const reply = replyOf([
      answerFor(forId("w-10"), {
        D: "No comma is needed, because the condition follows straight on from the word it belongs to.",
      }),
    ]);
    assert.deepEqual(readBatchReply(reply, batch).refused, []);
  });

  test("a mark the whole question never offers is refused, and the sibling that has it is named", () => {
    const reply = replyOf([
      answerFor(
        forId("w-5"),
        {},
        "A colon would be inappropriate here, and the full stop is what really separates the two statements about the communities and their visitors."
      ),
    ]);
    const result = readBatchReply(reply, batch);
    const refused = result.refused.find((r) => r.questionId === "w-5");
    assert.ok(refused, "w-5 offers no colon in any option");
    assert.ok(
      refused.problems.some((p) => /colon/.test(p) && p.includes("w-10")),
      `the mark drifted from the sibling, and the refusal must say so: ${JSON.stringify(refused)}`
    );
  });

  test("a mark that IS in another option of the same question is fine in the summary", () => {
    const reply = replyOf([
      answerFor(
        forId("w-5"),
        {},
        "A semicolon or a comma would leave the two statements glued together, and the full stop is the only one of the four that lets each stand on its own."
      ),
    ]);
    assert.deepEqual(readBatchReply(reply, batch).refused, []);
  });

  test("a Reading question is not refused for naming its own passage's punctuation", () => {
    const dashPassage =
      "<p>The bookseller kept his ledger - a battered thing - under the counter, and never once opened it.</p>";
    const row = makeRow({ id: "r-1", stimulus_html: dashPassage });
    const [readingBatch] = planBatches(work([row]), roomy);
    const reply = JSON.stringify({
      answers: [
        {
          n: 1,
          id: "r-1",
          key: "B",
          focus: readingBatch.questions[0].focus,
          summary:
            "The dashes around the description slow the sentence down, and that pause is what makes the ledger feel like an afterthought rather than the point.",
          choices: (row.choices ?? []).map((c) => ({
            label: c.label,
            opens: plainText(c.html).split(/\s+/).slice(0, 3).join(" "),
            isCorrect: c.label === "B",
            reason: `Option ${c.label} is what it is, written out at a believable length.`,
          })),
        },
      ],
    });
    assert.deepEqual(readBatchReply(reply, readingBatch).refused, []);
  });
});

describe("which mentions of a mark are claims about it", () => {
  const names = (text: string) => punctuationClaimed(text).map((m) => m.name).sort();

  test("a plain mention is a claim", () => {
    assert.deepEqual(names("The colon after revenue promises a list."), ["colon"]);
    assert.deepEqual(names("A semicolon would join two complete sentences."), ["semicolon"]);
  });

  test("a denied mention is not", () => {
    assert.deepEqual(names("No comma is needed here."), []);
    assert.deepEqual(names("The sentence does not need a comma at all."), []);
    assert.deepEqual(names("Removing the comma keeps the sentence readable."), []);
    assert.deepEqual(names("It doesn't need a semicolon."), []);
  });

  test('a "period" of time is not a full stop', () => {
    assert.deepEqual(names("The passage describes a period of great change."), []);
    assert.deepEqual(names("During that period the harbour was busy."), []);
    assert.deepEqual(names("A period cleanly separates the two clauses."), ["full stop"]);
    assert.deepEqual(names("A full stop ends the first statement."), ["full stop"]);
  });

  test("the marks it knows are the ones a Writing question tests", () => {
    assert.deepEqual(names("The apostrophe shows possession."), ["apostrophe"]);
    assert.deepEqual(names("The dash sets the aside off."), ["dash"]);
    assert.deepEqual(names("A hyphen joins the two words into one."), ["dash"]);
  });
});

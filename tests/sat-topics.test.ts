import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { TOPIC_CONTENT } from "@/lib/sat-topics-content";
import { allTopicSlugs, groupByDomain, type SatTopic } from "@/lib/sat-topics";

// The public /sat-mavzulari pages are the one place SAT TOP publishes anything
// about the question bank to anonymous visitors. Two things must hold forever:
// the content file must stay internally consistent (a duplicate slug is two
// pages fighting for one URL; a duplicate skill is one bank skill counted
// twice), and it must never contain question or rationale text.

describe("topic content invariants", () => {
  test("every slug is unique and URL-safe", () => {
    const slugs = TOPIC_CONTENT.map((t) => t.slug);
    assert.equal(new Set(slugs).size, slugs.length, "duplicate slug");
    for (const s of slugs) assert.match(s, /^[a-z0-9]+(-[a-z0-9]+)*$/, `bad slug ${s}`);
  });

  test("every skill label is unique", () => {
    const skills = TOPIC_CONTENT.map((t) => t.skill);
    assert.equal(new Set(skills).size, skills.length, "duplicate skill");
  });

  test("every topic has a title, a description and at least three steps", () => {
    for (const t of TOPIC_CONTENT) {
      assert.ok(t.title.trim().length > 0, `${t.slug}: empty title`);
      assert.ok(t.what.trim().length >= 40, `${t.slug}: description too short to be useful`);
      assert.ok(t.how.length >= 3, `${t.slug}: fewer than three steps`);
      for (const step of t.how) assert.ok(step.trim().length > 0, `${t.slug}: empty step`);
    }
  });

  test("the content carries no question or rationale markup", () => {
    // These are the signatures of bank content: MathML, base64 formula
    // images, and a multiple-choice ladder. Their absence is what makes the
    // pages publishable while the bank stays behind sign-in.
    const blob = JSON.stringify(TOPIC_CONTENT);
    assert.doesNotMatch(blob, /<math/i);
    assert.doesNotMatch(blob, /data:image\//i);
    assert.doesNotMatch(blob, /\bA\)\s[\s\S]*\bB\)\s[\s\S]*\bC\)\s/);
    assert.doesNotMatch(blob, /rationale_html|stem_html/);
  });

  test("allTopicSlugs mirrors the content file exactly", () => {
    assert.deepEqual(allTopicSlugs(), TOPIC_CONTENT.map((t) => t.slug));
  });
});

describe("groupByDomain", () => {
  const topic = (domain: string, section: "math" | "rw", total: number): SatTopic => ({
    slug: `${domain}-${total}`.toLowerCase().replace(/\s+/g, "-"),
    skill: `${domain} ${total}`,
    title: "",
    what: "",
    how: [],
    section,
    domain,
    total,
    easy: 0,
    medium: 0,
    hard: total,
  });

  test("orders domains the way the exam does, Reading and Writing first", () => {
    const groups = groupByDomain([
      topic("Geometry and Trigonometry", "math", 1),
      topic("Standard English Conventions", "rw", 1),
      topic("Algebra", "math", 1),
      topic("Information and Ideas", "rw", 1),
    ]);
    assert.deepEqual(
      groups.map((g) => g.domain),
      ["Information and Ideas", "Standard English Conventions", "Algebra", "Geometry and Trigonometry"]
    );
  });

  test("sums the domain total across its topics", () => {
    const groups = groupByDomain([topic("Algebra", "math", 10), topic("Algebra", "math", 5)]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].total, 15);
    assert.equal(groups[0].topics.length, 2);
  });

  test("a domain the exam order does not know sorts last, not first", () => {
    const groups = groupByDomain([topic("Brand New Domain", "math", 1), topic("Algebra", "math", 1)]);
    assert.deepEqual(groups.map((g) => g.domain), ["Algebra", "Brand New Domain"]);
  });
});

describe("topic prose makes no statistical claim about the bank", () => {
  // The topic page already renders the live question counts and a live
  // "N% of this topic is hard" sentence straight from the database. A copy of
  // any such number typed into the Uzbek prose is a hardcoded statistic
  // (CLAUDE.md forbids exactly that) and it rots silently on the next bank
  // import - the page would then show a live 31% next to prose still saying
  // "more than half". So the prose may say what a skill tests and how to
  // approach it, never how big, how hard, or how ranked it is in the bank.
  //
  // Two regexes, because the `how` steps legitimately TEACH percentages:
  // "20% ortish — 1.20 ga ko'paytirish" and "45% ± 3%" are the lesson, not a
  // claim about the bank. So the bare percent-sign rule applies to `what`
  // only; the proportion/rank vocabulary applies to both.
  const RANK_OR_SHARE =
    /bankdagi|yarmidan|\byarmi\b|uchdan bir|aksariyat|katta qismi|eng (katta|kichik|qiyin) mavzu|qiyin darajada/i;
  const PERCENT = /\d\s*%|\d\s*foiz|foizi/i;

  test("no `what` states a count, share, percentage or rank of the bank", () => {
    for (const t of TOPIC_CONTENT) {
      assert.doesNotMatch(t.what, RANK_OR_SHARE, `${t.slug}: what`);
      assert.doesNotMatch(t.what, PERCENT, `${t.slug}: what`);
    }
  });

  test("no `how` step states a share or rank of the bank", () => {
    for (const t of TOPIC_CONTENT) {
      for (const step of t.how) assert.doesNotMatch(step, RANK_OR_SHARE, `${t.slug}: how`);
    }
  });
});

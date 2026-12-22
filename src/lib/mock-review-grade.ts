import { isAnswerCorrect, type QuestionType } from "@/lib/answer-check";

// THE MOCK REVIEW, WORKED OUT FROM PLAIN DATA.
//
// Everything here is a pure function of rows the loader has already read -
// no database, no Clerk, no "server-only" - so the rules that decide what a
// student is told about their own exam can be exercised directly with real
// inputs in tests/mock-review.test.ts, instead of by searching source text for
// the right-looking words. src/lib/mock-review.ts does the reading and hands
// the rows in; this decides what they mean.
//
// ONE GRADER, OR THE REVIEW CONTRADICTS THE SCORE. A verdict here comes from
// isAnswerCorrect - the same function scoreModule in src/lib/mock-session.ts
// uses to write mock_session_modules.raw_score. A review built on any other
// comparison would sooner or later show a student "Correct" beside a question
// their score counted wrong: a grid-in typed as 3/4 against a stored 0.75 is
// exactly the case where a string comparison and the real grader disagree.
// Blank counts as not correct, as it does there.

export type ReviewVerdict = "correct" | "incorrect" | "omitted";

// What the student sees under "Show": the whole attempt, or only the questions
// that need going back to. The owner's words were "students explicitly should
// be able to see and review their mistakes" - so mistakes are one tap away.
// College Board's own Score Details table has column SORTING rather than these
// filters; the filters are SAT TOP's addition, and the table still lists every
// question in exam order by default, as theirs does.
export type ReviewFilter = "all" | "incorrect" | "omitted";

export type ReviewRow = {
  // 1-based across the whole attempt in the order it was sat. This is the
  // number in the question page's URL, so it must be stable for a given
  // attempt: it depends only on module seq and mock_questions.position, both of
  // which are fixed once the attempt exists.
  index: number;
  moduleSeq: number;
  // 1-based within its module - the number the student saw on the exam screen
  // and the one College Board's answer keys print ("QUESTION 1" per module).
  numberInModule: number;
  questionId: string;
  section: "rw" | "math";
  questionType: QuestionType;
  domain: string | null;
  skill: string | null;
  difficulty: "E" | "M" | "H" | null;
  // Exactly what was saved, trimmed. Rendered as TEXT, never as HTML: it came
  // from the student's browser and it is the one string on this screen that did
  // not come from the question bank.
  yourAnswer: string | null;
  // NULL WHEN WITHHELD. See `withheld`.
  correctAnswer: string | null;
  verdict: ReviewVerdict | null;
  // This question is also part of a mock exam the student is sitting RIGHT NOW
  // - a retake of the same mock shares its Module 1. Its answer is withheld for
  // as long as that attempt is live, exactly as practice mode withholds it
  // (src/lib/exam-containment.ts). Only the colliding questions are withheld;
  // the rest of the review still works. Blocking the whole page over one shared
  // question is the mistake that once took practice down for everyone.
  withheld: boolean;
  marked: boolean;
};

export type ReviewModule = {
  seq: number;
  section: "rw" | "math";
  moduleNo: number;
  questionCount: number;
  // From mock_session_modules, never recounted here. The per-row verdicts below
  // reproduce it for every scored module - tests/mock-review.test.ts and
  // scripts/verify-mock-review.ts hold that as a rule - but the number printed
  // beside the module is the one the score was built from.
  rawScore: number;
  endedBy: "student" | "timeout" | "violation" | null;
  // ENDED BY THE THREE-STRIKE FOCUS RULE. raw_score is 0 for such a module by
  // design (mock-session.ts finalizeCurrentModule), and it is shown as "Not
  // scored" rather than as 0 correct - which is what the old results screen
  // implied and is the likeliest source of "my mock was not saved".
  //
  // The answers themselves WERE saved, and a student learns from them exactly
  // as much as from a scored module, so each row still says whether the pick
  // was right. What a voided module is kept out of is anything that claims to
  // be part of the SCORE: the Knowledge and Skills tally below.
  voided: boolean;
  rows: ReviewRow[];
};

export type DomainTally = {
  section: "rw" | "math";
  domain: string;
  correct: number;
  total: number;
};

export type ReviewCounts = Record<ReviewFilter, number>;

export type BuiltReview = {
  modules: ReviewModule[];
  rows: ReviewRow[];
  counts: ReviewCounts;
  domains: DomainTally[];
  withheldCount: number;
  voidedCount: number;
  // Fewer than four modules were sat, so the attempt did not run to its
  // natural end, and the screen says so instead of "You finished". Only the
  // focus rule BEFORE 2026-09-30 could do this; since then a voided module
  // closes at 0 and the attempt carries on - that is voidedCount, not this.
  endedEarly: boolean;
};

// ---------------------------------------------------------------------------
// Inputs - exactly the rows the loader reads, in the loader's own shapes.
// ---------------------------------------------------------------------------

export type SessionModuleInput = {
  seq: number;
  mock_module_id: string;
  submitted_at: string | null;
  raw_score: number | null;
  ended_by: "student" | "timeout" | "violation" | null;
};

export type ModuleDefInput = {
  id: string;
  section: "rw" | "math";
  module_no: number;
  question_count: number;
};

export type ModuleQuestionInput = {
  mock_module_id: string;
  position: number;
  question_id: string;
};

export type AnswerInput = {
  question_id: string;
  choice: string | null;
  marked_for_review: boolean;
};

export type QuestionKeyInput = {
  id: string;
  question_type: QuestionType;
  correct_answer: string;
  domain: string | null;
  skill: string | null;
  difficulty: string | null;
};

export type BuildReviewInput = {
  sessionModules: SessionModuleInput[];
  moduleDefs: ModuleDefInput[];
  moduleQuestions: ModuleQuestionInput[];
  answers: AnswerInput[];
  keys: QuestionKeyInput[];
  // Question ids that sit inside a live exam of this student right now.
  liveQuestionIds: ReadonlySet<string>;
};

// College Board's own order for the eight Knowledge and Skills domains - the
// order their score report prints them in, four per section. A domain the bank
// labels differently from these still appears, after the known ones, rather
// than being dropped.
const DOMAIN_ORDER: Record<"rw" | "math", readonly string[]> = {
  rw: ["Information and Ideas", "Craft and Structure", "Expression of Ideas", "Standard English Conventions"],
  math: ["Algebra", "Advanced Math", "Problem-Solving and Data Analysis", "Geometry and Trigonometry"],
};

function normalisedDifficulty(value: string | null): "E" | "M" | "H" | null {
  const v = value?.trim().toUpperCase();
  return v === "E" || v === "M" || v === "H" ? v : null;
}

function blank(choice: string | null): boolean {
  return choice === null || choice.trim() === "";
}

export function verdictFor(
  questionType: QuestionType,
  choice: string | null,
  correctAnswer: string
): ReviewVerdict {
  if (blank(choice)) return "omitted";
  return isAnswerCorrect(questionType, choice as string, correctAnswer) ? "correct" : "incorrect";
}

export function buildReview(input: BuildReviewInput): BuiltReview {
  const defs = new Map(input.moduleDefs.map((d) => [d.id, d]));
  const answers = new Map(input.answers.map((a) => [a.question_id, a]));
  const keys = new Map(input.keys.map((k) => [k.id, k]));

  // ONLY MODULES THE STUDENT ACTUALLY SAT. A mock defines six modules and a
  // student sits four; a queued Module 2 that was never started has no
  // submitted_at and is skipped, and so is the other variant of Module 2 that
  // routing did not choose - it is never a row of this session at all. Showing
  // either would hand out answers to questions the student never saw.
  const sat = input.sessionModules
    .filter((m) => m.submitted_at !== null)
    .slice()
    .sort((a, b) => a.seq - b.seq);

  const questionsByModule = new Map<string, ModuleQuestionInput[]>();
  for (const q of input.moduleQuestions) {
    const bucket = questionsByModule.get(q.mock_module_id);
    if (bucket) bucket.push(q);
    else questionsByModule.set(q.mock_module_id, [q]);
  }

  const modules: ReviewModule[] = [];
  const rows: ReviewRow[] = [];
  let index = 0;

  for (const sm of sat) {
    const def = defs.get(sm.mock_module_id);
    if (!def) continue;
    const voided = sm.ended_by === "violation";
    const ordered = (questionsByModule.get(sm.mock_module_id) ?? [])
      .slice()
      .sort((a, b) => a.position - b.position);

    const moduleRows: ReviewRow[] = [];
    ordered.forEach((mq, i) => {
      const key = keys.get(mq.question_id);
      // A bank row that has since disappeared cannot be graded or drawn. It is
      // skipped rather than guessed at; the module's raw score, which was
      // written when the row still existed, is untouched by this.
      if (!key) return;
      index += 1;
      const answer = answers.get(mq.question_id);
      const choice = answer?.choice?.trim() ? answer.choice.trim() : null;
      const withheld = input.liveQuestionIds.has(mq.question_id);
      moduleRows.push({
        index,
        moduleSeq: sm.seq,
        numberInModule: i + 1,
        questionId: mq.question_id,
        section: def.section,
        questionType: key.question_type,
        domain: key.domain,
        skill: key.skill,
        difficulty: normalisedDifficulty(key.difficulty),
        yourAnswer: choice,
        correctAnswer: withheld ? null : key.correct_answer.trim(),
        verdict: withheld ? null : verdictFor(key.question_type, choice, key.correct_answer),
        withheld,
        marked: answer?.marked_for_review ?? false,
      });
    });

    modules.push({
      seq: sm.seq,
      section: def.section,
      moduleNo: def.module_no,
      questionCount: def.question_count,
      rawScore: sm.raw_score ?? 0,
      endedBy: sm.ended_by,
      voided,
      rows: moduleRows,
    });
    rows.push(...moduleRows);
  }

  const counts: ReviewCounts = { all: rows.length, incorrect: 0, omitted: 0 };
  for (const r of rows) {
    if (r.verdict === "incorrect") counts.incorrect += 1;
    if (r.verdict === "omitted") counts.omitted += 1;
  }

  // KNOWLEDGE AND SKILLS - the part of this screen that speaks for the SCORE,
  // so it counts only what the score counted: scored modules, and questions
  // whose answer is not currently withheld.
  const tally = new Map<string, DomainTally>();
  for (const m of modules) {
    if (m.voided) continue;
    for (const r of m.rows) {
      if (r.withheld || !r.domain) continue;
      const k = `${r.section}|${r.domain}`;
      const t = tally.get(k) ?? { section: r.section, domain: r.domain, correct: 0, total: 0 };
      t.total += 1;
      if (r.verdict === "correct") t.correct += 1;
      tally.set(k, t);
    }
  }
  const rank = (t: DomainTally) => {
    const i = DOMAIN_ORDER[t.section].indexOf(t.domain);
    return (t.section === "rw" ? 0 : 100) + (i === -1 ? 50 : i);
  };
  const domains = [...tally.values()].sort((a, b) => rank(a) - rank(b) || a.domain.localeCompare(b.domain));

  const voidedCount = modules.filter((m) => m.voided).length;
  return {
    modules,
    rows,
    counts,
    domains,
    withheldCount: rows.filter((r) => r.withheld).length,
    voidedCount,
    endedEarly: modules.length < 4,
  };
}

export type SkillToPractice = { section: "rw" | "math"; skill: string; missed: number; total: number };

// WHERE THE NEXT POINTS ARE: the skills that cost the most questions. By how
// many, not by percent: one question missed out of one is 0%, and it is still
// only one question. An omitted question was missed too. Like the tally above,
// it counts only what the score counted.
export function skillsToPractice(modules: readonly ReviewModule[], limit = 3): SkillToPractice[] {
  const bySkill = new Map<string, SkillToPractice>();
  for (const m of modules) {
    if (m.voided) continue;
    for (const r of m.rows) {
      if (r.withheld || !r.skill) continue;
      const key = `${r.section}|${r.skill}`;
      const s = bySkill.get(key) ?? { section: r.section, skill: r.skill, missed: 0, total: 0 };
      s.total += 1;
      if (r.verdict !== "correct") s.missed += 1;
      bySkill.set(key, s);
    }
  }
  return [...bySkill.values()]
    .filter((s) => s.missed > 0)
    .sort((a, b) => b.missed - a.missed || a.total - b.total || a.skill.localeCompare(b.skill))
    .slice(0, limit);
}

export function rowsFor(rows: readonly ReviewRow[], filter: ReviewFilter): ReviewRow[] {
  if (filter === "all") return rows.slice();
  return rows.filter((r) => r.verdict === filter);
}

// The query string is the student's (or anybody's) to type, so it is read, not
// trusted: anything that is not one of the three known values is "all".
export function parseFilter(value: unknown): ReviewFilter {
  return value === "incorrect" || value === "omitted" ? value : "all";
}

// Correct count a module's rows reproduce - the number that must equal
// mock_session_modules.raw_score for every module that was scored.
export function correctIn(module: ReviewModule): number {
  return module.rows.filter((r) => r.verdict === "correct").length;
}

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { breakAtLineNumbers, renderableHtml } from "@/lib/mathml";
import { PAST_PAPER_SUBJECT_LABEL, type PastPaperSubject } from "@/lib/past-paper-subject";
import type { SatTopExplanation, SatTopProvenance } from "@/lib/paper-explanations";

// Phase 7 schema (supabase/migrations/20260805210000_create_past_paper_tables.sql),
// read-only helpers. Deliberately separate from src/lib/practice-session.ts's
// questions.* reads - the paper SAT is a different exam and must never feed
// into mock generation or the digital bank's skill progress (CLAUDE.md,
// AGENT_BRIEF.md, SAT-TOP-BUILD-SPEC-v2.md section D).

export type PastPaperSectionKind = "math" | "rw";

// WHAT A STUDENT CALLS THIS, WHICH IS NOT WHAT THE COLUMN CALLS IT.
//
// 'rw' is one value covering two different tests. The 2017-2020 paper SAT is
// four tests in a booklet, and Reading and Writing and Language are two of
// them - printed apart, timed apart, keyed apart:
//
//     Reading               65 min / 52 questions / 5 passages
//     Writing and Language  35 min / 44 questions / 4 passages
//
// So everything a student sees - the label, the clock, the passage chain - has
// to be decided by subject, never by section. Stored in its own column
// (migration 20260909120000) rather than read off the id slug, for the same
// reason unitIndex is not read off it: a slug is a key, and the next import may
// shape it differently.
//
// Defined in its own module and re-exported here, because the components that
// print these labels are client components and this file is not safe for them
// to import - see the note in past-paper-subject.ts.
export type { PastPaperSubject } from "@/lib/past-paper-subject";
export { PAST_PAPER_SUBJECT_LABEL } from "@/lib/past-paper-subject";
export type PastPaperRegion = "USA" | "INT" | "other";

export type PastPaper = {
  id: string;
  year: number;
  month: number;
  region: PastPaperRegion;
  title: string;
};

export type PastPaperSection = {
  id: string;
  pastPaperId: string;
  section: PastPaperSectionKind;
  subject: PastPaperSubject;
  sourcePageStart: number;
  sourcePageEnd: number;
  questionCount: number;
};

// The unit a student browses: one paper's one section, e.g. "January 2017
// USA - Math". English is served as passage + its 10-11 questions as ONE
// unit per SAT-TOP-BUILD-SPEC-v2.md section D - that grouping already exists
// implicitly in the source PDF's page range, so nothing extra is modelled
// here; the section IS the unit for both subjects.
export type PastPaperSectionWithPaper = PastPaperSection & { paper: PastPaper };

export type PastPaperChoice = { label: string; html: string };

export type PastPaperQuestion = {
  id: string;
  sectionId: string;
  position: number;
  // The shared Reading passage this question belongs to, repeated on every
  // question that shares it - see the stimulus_html migration's own comment
  // for why. Null for every Math question, and for a standalone English
  // question with nothing to put in a left pane.
  stimulusHtml: string | null;
  stemHtml: string;
  choices: PastPaperChoice[] | null;
  correctAnswer: string;
  rationaleHtml: string;
};

export type PastPaperAttempt = {
  questionId: string;
  selectedChoice: string | null;
  isCorrect: boolean | null;
  // Did the student ever press Check on this question? is_correct cannot
  // answer that - a pick writes it too - and resuming on is_correct alone
  // revealed the answer to anyone who marked a whole passage before checking
  // any of it, which is how the printed paper is meant to be worked.
  revealed: boolean;
};

// One row of the Past Papers list. Everything the card shows is computed
// here, on the server, and handed over as data - PastPapersList.tsx is a
// "use client" file and may only ever `import type` from this module, because
// src/lib/supabase/server.ts holds the service-role key behind `server-only`
// (CLAUDE.md non-negotiable #4).
export type PastPaperListRow = PastPaperSectionWithPaper & {
  // Minutes on the real paper SAT clock for what this card actually opens.
  // See SECTION_CLOCK below for where the number comes from. 0 when the
  // section has no questions yet, so the card can say "—" rather than lie.
  durationMinutes: number;
  // Which of this paper's units this is, and how many there are, so five
  // Reading passages from the same sitting do not render as five identical
  // "January 2017 / USA" cards. Derived from the order the sections appear
  // in the source PDF (source_page_start), not from parsing the id slug.
  unitIndex: number;
  unitCount: number;
  // Mean of every student-reported composite for this PAPER (not this
  // section - a composite score belongs to a whole sitting). null when
  // nobody has reported one; the card must then say so, never show a
  // placeholder number (CLAUDE.md "Never hardcode student statistics").
  averageScore: number | null;
  scoreCount: number;
  // This student's own reported score for the paper, or null.
  myScore: number | null;
  // A Server Action, already bound to this row's paper id, handed down as a
  // prop. Two reasons it is bound here rather than exported for the client to
  // call with an id: a "use client" file cannot import a VALUE out of this
  // module at all (see the type comment above), and a client that is never
  // told the paper id cannot post a score against somebody else's paper. Next
  // encrypts bound arguments, so the id cannot be tampered with in transit.
  saveScore: (score: number) => Promise<SavePastPaperScoreResult>;
};

export type SavePastPaperScoreResult = { ok: true } | { ok: false; message: string };

// The composite scale of the paper SAT. Mirrors the `check (score between 400
// and 1600)` on past_paper_scores - the database is the real gate, this is so
// a student gets a sentence instead of a 500.
const MIN_SCORE = 400;
const MAX_SCORE = 1600;

// PAPER SAT SECTION TIMING.
//
// The 2016-2021 paper SAT's section timings are fixed and published - they are
// identical on every sitting, so there is nothing per-paper to store and no
// column to add:
//
//   Reading               65 min / 52 questions
//   Writing and Language  35 min / 44 questions
//   Math (no calculator)  25 min / 20 questions
//   Math (calculator)     55 min / 38 questions
//
// What this app stores is not those four tests, though. Measured against the
// live tables on 2026-09-03:
//   - a 'math' section holds 58 questions, i.e. 20 + 38 - BOTH math tests as
//     one unit, so its whole clock is 25 + 55 = 80 minutes.
//   - an 'rw' section holds 10-11 questions, i.e. ONE Reading passage, not the
//     65-minute Reading test (a sitting has up to five of them). Writing and
//     Language is not imported at all, which is why its 35 minutes never
//     appear anywhere here.
//
// So the honest number for a card is that section's share of its test's clock,
// not the whole test's clock: a student opening one passage is not sitting a
// 65-minute Reading test. Deriving it from the question count rather than
// hard-coding a figure per section also means a part-imported section reports
// a shorter time instead of overstating it.
const SECTION_CLOCK: Record<PastPaperSubject, { minutes: number; questions: number }> = {
  math: { minutes: 25 + 55, questions: 20 + 38 },
  reading: { minutes: 65, questions: 52 },
  // Writing and Language is a SHORTER test with MORE questions than Reading,
  // so sharing Reading's clock did not merely mislabel it - it inflated every
  // Writing passage by half. Eleven questions is 9 minutes of the 35-minute
  // test, not the 14 the Reading clock would have claimed.
  writing: { minutes: 35, questions: 44 },
};

function sectionDurationMinutes(subject: PastPaperSubject, questionCount: number): number {
  if (questionCount <= 0) return 0;
  const clock = SECTION_CLOCK[subject];
  // Never round down to zero - a one-question section is still worth a minute,
  // and "0 min" on a card reads as broken rather than as short.
  return Math.max(1, Math.round((clock.minutes * questionCount) / clock.questions));
}

const PAPER_COLUMNS = "id, year, month, region, title";
const SECTION_COLUMNS = "id, past_paper_id, section, subject, source_page_start, source_page_end";

function mapPaper(row: {
  id: string;
  year: number;
  month: number;
  region: string;
  title: string;
}): PastPaper {
  return {
    id: row.id,
    year: row.year,
    month: row.month,
    region: row.region as PastPaperRegion,
    title: row.title,
  };
}

type SupabaseServerClient = ReturnType<typeof createServerSupabaseClient>;

type ScoreSummary = { average: number; count: number };

// THE ONE READ IN THIS FILE THAT IS NOT SCOPED TO THE SIGNED-IN STUDENT, and
// it cannot be: the card shows what everybody who sat this paper scored, which
// is by definition other people's rows (CLAUDE.md non-negotiable #3 exists to
// stop one student reading another's work - this reads no student's work).
// Kept as narrow as an average can be: only past_paper_id and score are
// selected, never user_id, so nothing identifying leaves the database and no
// individual score can be attributed to anybody.
//
// Averaged in JS rather than in Postgres because there are six papers and, at
// the time of writing, zero score rows. If this ever becomes thousands of rows
// per paper, replace it with a Postgres aggregate (a view or an RPC) - the
// shape of what this returns should not have to change.
async function readPaperScoreAverages(
  supabase: SupabaseServerClient,
  paperIds: string[]
): Promise<Map<string, ScoreSummary>> {
  // PAGED, because PostgREST caps an unbounded select at 1,000 rows and says
  // nothing about it. The comment above is right that six papers and zero
  // rows do not need a Postgres aggregate yet - but the failure mode if this
  // is left unpaged is not slowness, it is a WRONG AVERAGE printed as fact:
  // 300 students each recording a score on one paper passes 1,000 rows in
  // three papers' worth, and the number just quietly starts averaging the
  // first thousand.
  const data = await fetchAllRows<{ past_paper_id: string; score: number }>((from, to) =>
    supabase
      .from("past_paper_scores")
      .select("past_paper_id, score")
      // A unique tiebreak, so a row cannot be skipped or repeated between
      // pages when two share a past_paper_id - the house pattern.
      .order("past_paper_id")
      .order("id")
      .in("past_paper_id", paperIds)
      .range(from, to)
  );

  const totals = new Map<string, { sum: number; count: number }>();
  for (const row of data ?? []) {
    const acc = totals.get(row.past_paper_id) ?? { sum: 0, count: 0 };
    acc.sum += row.score;
    acc.count += 1;
    totals.set(row.past_paper_id, acc);
  }

  const summaries = new Map<string, ScoreSummary>();
  for (const [paperId, acc] of totals) {
    summaries.set(paperId, { average: Math.round(acc.sum / acc.count), count: acc.count });
  }
  return summaries;
}

// This student's own reported scores. Scoped by user_id, unlike the average
// above, because this one IS user data.
async function readMyPaperScores(
  supabase: SupabaseServerClient,
  paperIds: string[]
): Promise<Map<string, number>> {
  const userId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("past_paper_scores")
    .select("past_paper_id, score")
    .eq("user_id", userId)
    .in("past_paper_id", paperIds);
  if (error) throw error;
  return new Map((data ?? []).map((row) => [row.past_paper_id, row.score]));
}

// The student's own composite for one whole paper, reported by hand after they
// have sat it. One row per student per paper (unique constraint on
// past_paper_scores), so a correction REPLACES their previous number instead
// of adding a second one and skewing the average - somebody who types 12000
// for 1200 has to be able to fix it.
//
// Inline "use server" rather than a "use server" file: this module also
// exports types and the synchronous formatSectionLabel(), and a "use server"
// file may only export async functions. Verified that the inline form is
// hoisted and registered as a server reference on the React server layer, and
// that the same source is a hard compile error if it ever reaches the client
// layer - which is the guarantee that stops this file's service-role Supabase
// client following it into the browser.
export async function savePastPaperScore(
  pastPaperId: string,
  score: number
): Promise<SavePastPaperScoreResult> {
  "use server";
  // A server action is a public endpoint, so identity is established here and
  // never taken from the caller (same rule as submitPastPaperAnswer).
  const userId = await getCurrentUserId();

  // Validated here as well as by the database's own check constraint. The
  // constraint is the guarantee; this is so a rejection comes back as a
  // sentence the student can act on instead of a thrown Postgres error.
  if (!Number.isInteger(score) || score < MIN_SCORE || score > MAX_SCORE) {
    return { ok: false, message: `Enter a whole score between ${MIN_SCORE} and ${MAX_SCORE}.` };
  }

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("past_paper_scores").upsert(
    {
      user_id: userId,
      past_paper_id: pastPaperId,
      score,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,past_paper_id" }
  );
  if (error) {
    // Returned, not thrown: the card has a real failure state to show, and a
    // student on a flaky Uzbek mobile connection sees "try again" instead of
    // an error page that loses the number they just typed.
    return { ok: false, message: "Could not save your score. Check your connection and try again." };
  }

  // Every other card for the same sitting shows the same average, so the whole
  // list has to be rebuilt, not just the card that was edited.
  revalidatePath("/app/past-papers");
  return { ok: true };
}

// Every section a student can open, grouped by the paper it belongs to,
// newest first - most students want the most recent sitting.
export async function listPastPaperSections(
  subject: PastPaperSubject
): Promise<PastPaperListRow[]> {
  const supabase = createServerSupabaseClient();
  const { data: sections, error: sectionError } = await supabase
    .from("past_paper_sections")
    .select(SECTION_COLUMNS)
    .eq("subject", subject);
  if (sectionError) throw sectionError;
  if (!sections || sections.length === 0) return [];

  const paperIds = [...new Set(sections.map((s) => s.past_paper_id))];
  const sectionIds = sections.map((s) => s.id);

  // FOUR SEQUENTIAL ROUND TRIPS BECAME TWO.
  //
  // The owner: "when I am actually moving in between Math and English, it is
  // kinda lagging... no matter how many times I am clicking it is being
  // unclickable". Switching subject is a full server navigation into this
  // function, and it used to wait for the sections, THEN the papers, THEN the
  // question counts, THEN (in parallel) the two score reads. Every one of
  // those after the first depends only on the sections - none of them depends
  // on each other, and none of them writes anything - so waiting for them one
  // at a time was three round trips of pure latency on the mobile connections
  // this product is built for.
  //
  // Checked before parallelising, because this codebase has one place where
  // that would be a real bug: getExamClock's reconcile MUTATES rows the second
  // read fetches, so those two must stay ordered. These four are all pure
  // reads of different tables. Nothing here can race.
  const [
    { data: papers, error: paperError },
    countRows,
    averages,
    myScores,
  ] = await Promise.all([
    supabase.from("past_papers").select(PAPER_COLUMNS).in("id", paperIds),
    // Paged. This asked for one row per question purely to count them - 424
    // rows today across the two subjects - and PostgREST silently caps an
    // unbounded select at 1000. The bank is growing, and the day it passes
    // that cap some sections would quietly start reporting fewer questions
    // than they hold, with no error anywhere.
    fetchAllRows<{ section_id: string }>((from, to) =>
      supabase.from("past_paper_questions").select("section_id").in("section_id", sectionIds).range(from, to)
    ),
    readPaperScoreAverages(supabase, paperIds),
    readMyPaperScores(supabase, paperIds),
  ]);
  if (paperError) throw paperError;
  const paperById = new Map((papers ?? []).map((p) => [p.id, mapPaper(p)]));

  const countBySection = new Map<string, number>();
  for (const row of countRows) {
    countBySection.set(row.section_id, (countBySection.get(row.section_id) ?? 0) + 1);
  }

  const ordered = sections
    .map((s) => {
      const paper = paperById.get(s.past_paper_id);
      if (!paper) return null;
      return {
        id: s.id,
        pastPaperId: s.past_paper_id,
        section: s.section as PastPaperSectionKind,
        subject: s.subject as PastPaperSubject,
        sourcePageStart: s.source_page_start,
        sourcePageEnd: s.source_page_end,
        questionCount: countBySection.get(s.id) ?? 0,
        paper,
      };
    })
    .filter((s): s is PastPaperSectionWithPaper => s !== null)
    // source_page_start breaks the tie so a paper's five Reading passages come
    // out in the order they appear in the exam, not in whatever order Postgres
    // happened to return them.
    .sort(
      (a, b) =>
        b.paper.year - a.paper.year ||
        b.paper.month - a.paper.month ||
        a.sourcePageStart - b.sourcePageStart
    );

  // COUNTED WITHIN THE SUBJECT, NOT WITHIN THE SITTING.
  //
  // "Passage 3 of 5" means the third of the Reading test's five passages. Key
  // this on the paper alone and a sitting holding both Reading and Writing
  // numbers them 1..9 in one run, so the first Writing passage - the first
  // page of a different 35-minute test - announces itself as "Passage 6 of 9"
  // of a test that does not exist.
  const unitKey = (s: { pastPaperId: string; subject: PastPaperSubject }) =>
    `${s.pastPaperId}:${s.subject}`;
  const unitsPerPaper = new Map<string, number>();
  for (const s of ordered) {
    unitsPerPaper.set(unitKey(s), (unitsPerPaper.get(unitKey(s)) ?? 0) + 1);
  }
  const seenPerPaper = new Map<string, number>();

  return ordered.map((s) => {
    const unitIndex = (seenPerPaper.get(unitKey(s)) ?? 0) + 1;
    seenPerPaper.set(unitKey(s), unitIndex);
    const summary = averages.get(s.pastPaperId);
    return {
      ...s,
      durationMinutes: sectionDurationMinutes(s.subject, s.questionCount),
      unitIndex,
      unitCount: unitsPerPaper.get(unitKey(s)) ?? 1,
      averageScore: summary?.average ?? null,
      scoreCount: summary?.count ?? 0,
      myScore: myScores.get(s.pastPaperId) ?? null,
      saveScore: savePastPaperScore.bind(null, s.pastPaperId),
    };
  });
}

export async function getSectionWithPaper(
  sectionId: string
): Promise<PastPaperSectionWithPaper | null> {
  const supabase = createServerSupabaseClient();
  // THREE SEQUENTIAL ROUND TRIPS BECAME TWO.
  //
  // The section row and the question count key on `sectionId` alone - the
  // argument, known before either call - so the count was waiting on the
  // section for no reason at all, and then the paper was waiting on the count
  // for no reason either. Same test listPastPaperSections applies above: both
  // are pure reads, of two different tables, and neither reads what the other
  // writes, because neither writes. Nothing here can race.
  //
  // Only the paper read genuinely has to wait, and it still does: it is keyed
  // on section.past_paper_id, which does not exist until the section is back.
  const [{ data: section, error: sectionError }, { count, error: countError }] = await Promise.all([
    supabase.from("past_paper_sections").select(SECTION_COLUMNS).eq("id", sectionId).maybeSingle(),
    supabase
      .from("past_paper_questions")
      .select("id", { count: "exact", head: true })
      .eq("section_id", sectionId),
  ]);
  if (sectionError) throw sectionError;
  if (countError) throw countError;
  if (!section) return null;

  const { data: paper, error: paperError } = await supabase
    .from("past_papers")
    .select(PAPER_COLUMNS)
    .eq("id", section.past_paper_id)
    .maybeSingle();
  if (paperError) throw paperError;
  if (!paper) return null;

  return {
    id: section.id,
    pastPaperId: section.past_paper_id,
    section: section.section as PastPaperSectionKind,
    subject: section.subject as PastPaperSubject,
    sourcePageStart: section.source_page_start,
    sourcePageEnd: section.source_page_end,
    questionCount: count ?? 0,
    paper: mapPaper(paper),
  };
}

export async function getSectionQuestions(sectionId: string): Promise<PastPaperQuestion[]> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("past_paper_questions")
    .select("id, section_id, position, stimulus_html, stem_html, choices, correct_answer, rationale_html")
    .eq("section_id", sectionId)
    .order("position", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((q) => ({
    id: q.id,
    sectionId: q.section_id,
    position: q.position,
    // Same <mfenced> repair the question bank does - see src/lib/mathml.ts.
    // Applied here too because this table is loaded from the same College
    // Board exports and carries the same markup, and a paper question showing
    // "fx" where it means "f(x)" is wrong for identical reasons.
    // Past papers only: the printed line breaks have to be put back before
    // the line-number gutter means anything. See breakAtLineNumbers.
    stimulusHtml: breakAtLineNumbers(renderableHtml(q.stimulus_html)),
    stemHtml: renderableHtml(q.stem_html),
    choices: (q.choices as { label: string; html: string }[] | null)?.map((c) => ({
      ...c,
      html: renderableHtml(c.html),
    })) ?? null,
    correctAnswer: q.correct_answer,
    rationaleHtml: renderableHtml(q.rationale_html),
  }));
}

// Existing progress for a section, keyed by question id - powers resume
// (jump to the first unanswered question) and the mini progress dots.
export async function getSectionAttempts(
  questionIds: string[]
): Promise<Map<string, PastPaperAttempt>> {
  if (questionIds.length === 0) return new Map();
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("past_paper_attempts")
    .select("question_id, selected_choice, is_correct, checked_at")
    .eq("user_id", userId)
    .in("question_id", questionIds);
  if (error) throw error;
  const map = new Map<string, PastPaperAttempt>();
  for (const row of data ?? []) {
    map.set(row.question_id, {
      questionId: row.question_id,
      selectedChoice: row.selected_choice,
      isCorrect: row.is_correct,
      // Whether the student ever pressed Check. is_correct alone cannot say:
      // a mere pick writes it too, so resuming on it handed the answer to
      // anyone who marked a passage before checking it. See migration
      // 20260907120000.
      revealed: row.checked_at !== null,
    });
  }
  return map;
}

// SAT TOP'S OWN EXPLANATIONS FOR A SECTION, IN ONE READ.
//
// public.past_paper_explanations (migration 20260910140000) holds what SAT TOP
// wrote about a past-paper question, in a table of its own so that nothing here
// can reach the source paper's rationale_html. Until this reader existed the
// table was inert: PaperSectionView.tsx has drawn a badged SAT TOP block for a
// while, but only ever when something handed it `question.satTop`, and nothing
// did.
//
// KEYED ON THE QUESTION, NOT ON THE STUDENT. This is the second read in this
// file that is not scoped to the signed-in user (readPaperScoreAverages is the
// other) and, like it, it reads no student's work: the same row is shown to
// everybody, exactly as the source paper's own explanation is. CLAUDE.md #3
// exists to stop one student reading another's; there is nothing of any
// student's here to read. getSectionAttempts, three functions up, IS user data
// and is unchanged.
//
// ONE ROUND TRIP, whatever the section holds. The ids come in as an array and
// go out as a single `in` filter - never a query per question, which on a
// 58-question math section would be 58 round trips on a slow Uzbek mobile
// connection, on the screen a student then sits on for 35-65 minutes.
//
// The row count can never exceed questionIds.length, because question_id is
// this table's primary key - so, unlike the reads paged with fetchAllRows
// above, this one cannot silently run into PostgREST's 1,000-row cap while a
// section holds fewer questions than that.
type SatTopExplanationRow = {
  question_id: string;
  provenance: SatTopProvenance;
  summary_html: string | null;
  choices: unknown;
  cross_reference_html: string | null;
};

// A STORED ROW BECOMES A SAT TOP EXPLANATION ONLY IF IT SAYS SAT TOP WROTE IT.
//
// The table's check constraint already refuses any provenance outside the
// sat_top_ vocabulary, so this is the second lock and it is on the way OUT: the
// thing that must never happen is the SAT TOP badge appearing over words SAT
// TOP did not write, and the owner's instruction on that is absolute. A row
// this cannot vouch for is dropped, not rendered.
//
// Deliberately a module-scope function whose types are all in its signature and
// none in its body, closing over nothing: this file imports the service-role
// client and so cannot be imported under --conditions=react-server, and
// tests/paper-explanations-wiring.test.ts lifts this function out of the source
// and RUNS it. Same technique as passageIsReadable in PaperSectionView.tsx.
function satTopRowToExplanation(row: SatTopExplanationRow): SatTopExplanation | null {
  if (!row.question_id) return null;
  if (!String(row.provenance).startsWith("sat_top_")) return null;
  return {
    questionId: row.question_id,
    provenance: row.provenance,
    summaryHtml: row.summary_html ?? "",
    // The renderer asks this for its .length. A null column, or a jsonb value
    // that is somehow not an array, must arrive as an empty array rather than
    // as a thrown error inside a student's explanation panel.
    choices: Array.isArray(row.choices) ? row.choices : [],
    crossReferenceHtml: row.cross_reference_html ?? null,
  };
}

export async function getSectionSatTopExplanations(
  questionIds: string[]
): Promise<Map<string, SatTopExplanation>> {
  if (questionIds.length === 0) return new Map();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("past_paper_explanations")
    .select("question_id, provenance, summary_html, choices, cross_reference_html")
    .in("question_id", questionIds);

  // RETURNED EMPTY, NEVER THROWN. Every other read on this route is load-
  // bearing - without the section, the questions or the attempts there is no
  // screen to draw - so those throw. This one is an ADDITION to an explanation
  // the student already has, and a question with no SAT TOP row is not an
  // error, it is Tuesday: the table holds zero rows today. Throwing here would
  // turn a missing extra into a 500 on a 65-minute exam surface.
  if (error) {
    console.error("[past-papers] could not read the SAT TOP explanation layer:", error.message);
    return new Map();
  }

  const byQuestion = new Map<string, SatTopExplanation>();
  for (const row of (data ?? []) as SatTopExplanationRow[]) {
    const explanation = satTopRowToExplanation(row);
    if (explanation) byQuestion.set(explanation.questionId, explanation);
  }
  return byQuestion;
}

export function formatSectionLabel(section: PastPaperSectionWithPaper): string {
  return `${section.paper.title} — ${PAST_PAPER_SUBJECT_LABEL[section.subject]}`;
}

// THE OTHER PASSAGES IN THE SAME PAPER.
//
// A printed Reading Test is five passages in one booklet - the data says so:
// 2017-01-usa is reading-p1..p5 carrying 10+11+10+10+11 = 52 questions, which
// is exactly the 65-minute, 52-question Reading Test. The student sitting it
// turns the page; they do not put the booklet down and pick a new one off a
// list.
//
// This screen made them do exactly that. Finishing passage 1 left "← Past
// Papers" as the only way onward, so continuing the same test meant going back
// to a catalogue and finding the next row. The owner's words: "once the student
// is going to finish one paper, there should be an opportunity to switch
// between paper you know next paper or previous paper".
//
// Ordered by the source PDF's own page range rather than by id. The ids happen
// to sort correctly today (p1..p5) but would not past p9, and page order is
// the real thing being modelled - it is the order they are printed in.
export type PaperNeighbour = { id: string; label: string };

export async function getSectionNeighbours(section: PastPaperSectionWithPaper): Promise<{
  previous: PaperNeighbour | null;
  next: PaperNeighbour | null;
  // The same PAPER's other subject, when it has one. Reading and Math are
  // separate chains - a Reading passage's neighbour is the next passage, never
  // the Math test - but a student who has just finished the last passage of
  // January 2017 should not have to go out to a filtered list and switch a
  // subject tab to reach that same sitting's Math, which is sitting right
  // there. Measured on the live bank: of six papers, January 2017 and October
  // 2017 carry both subjects; the other four carry only one, so this is null
  // for them and nothing renders.
  otherSubject: PaperNeighbour | null;
  position: number;
  total: number;
}> {
  const supabase = createServerSupabaseClient();
  // TWO SEQUENTIAL ROUND TRIPS BECAME ONE.
  //
  // Both are keyed on `section`, which the caller already holds; neither reads
  // a column the other produces. The second one is the OTHER subject's rows -
  // by construction it cannot overlap the first, so there is not even a shared
  // row between them to go stale. Same pure-read test as listPastPaperSections.
  //
  // THE NEXT SUBJECT IN THE BOOKLET, rather than merely "the other one".
  //
  // With two subjects there was only one possible answer. With three there is
  // not: a sitting is printed Reading, then Writing and Language, then Math,
  // and simply taking the earliest page would send a student who has just
  // finished Writing back to Reading - which they sat before it.
  //
  // So this walks the booklet forward. It offers the first section of the next
  // subject printed AFTER this one, and wraps round to the first subject when
  // this is the last, so the link is never dead.
  const [{ data, error }, { data: otherRows }] = await Promise.all([
    supabase
      .from("past_paper_sections")
      .select("id, source_page_start")
      // Same paper AND same subject: a Reading passage's neighbour is the next
      // READING passage - never the Math test that shares the booklet, and (since
      // 20260909120000) never the Writing and Language test either, which is a
      // different 35-minute paper that merely shares the 'rw' section value.
      .eq("past_paper_id", section.pastPaperId)
      .eq("subject", section.subject)
      .order("source_page_start", { ascending: true }),
    supabase
      .from("past_paper_sections")
      .select("id, subject, source_page_start")
      .eq("past_paper_id", section.pastPaperId)
      .neq("subject", section.subject)
      .order("source_page_start", { ascending: true }),
  ]);
  if (error) throw error;

  const others = (otherRows ?? []) as {
    id: string;
    subject: PastPaperSubject;
    source_page_start: number;
  }[];
  // One entry per subject: its earliest page, which is where that test starts.
  const startOfEachSubject = others.filter(
    (o, i) => others.findIndex((x) => x.subject === o.subject) === i
  );
  const other =
    startOfEachSubject.find((o) => o.source_page_start > section.sourcePageEnd) ??
    startOfEachSubject[0];
  const otherSubject: PaperNeighbour | null = other
    ? { id: other.id, label: PAST_PAPER_SUBJECT_LABEL[other.subject] }
    : null;

  const rows = (data ?? []) as { id: string }[];
  const index = rows.findIndex((r) => r.id === section.id);
  if (index === -1) {
    return { previous: null, next: null, otherSubject, position: 1, total: rows.length || 1 };
  }

  // Reading and Writing are both read as passages; Math is not.
  const label = (i: number): string =>
    section.subject === "math" ? `Section ${i + 1}` : `Passage ${i + 1}`;

  return {
    previous: index > 0 ? { id: rows[index - 1].id, label: label(index - 1) } : null,
    next: index < rows.length - 1 ? { id: rows[index + 1].id, label: label(index + 1) } : null,
    otherSubject,
    position: index + 1,
    total: rows.length,
  };
}

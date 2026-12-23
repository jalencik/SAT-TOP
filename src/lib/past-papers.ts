import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { breakAtLineNumbers, renderableHtml } from "@/lib/mathml";
import { PAST_PAPER_SUBJECT_LABEL, type PastPaperSubject } from "@/lib/past-paper-subject";
import { wasChecked, wasShown } from "@/lib/past-paper-save";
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

// WHAT KIND OF READING PASSAGE THIS IS.
//
// The owner: "there is specifically gonna be 5 types man, Literature, History,
// Social Science, Science, and Paired passages and you are gonna divide the
// passages into those categories... the more categories student chooses the
// narrower it is gonna get".
//
// FIVE VALUES, BUT NOT FIVE BUCKETS - a passage carries a SET of them, and that
// is the whole reason "the more categories the narrower" is achievable at all.
// A printed Reading Test is one Literature passage, one History or Social
// Science pair of slots, and two Science, and ONE of those is a paired set.
// "Paired" is not a sixth genre competing with the other four; it is a property
// the Lincoln-Douglas debates have ON TOP of being History and the teixobactin
// articles have on top of being Science. Model it as one exclusive bucket and a
// student who ticks Science and Paired gets an empty screen, because no row
// could ever be both.
//
// So a passage stores ["history", "paired"], the filter keeps a row only when it
// carries EVERY type ticked, and each extra tick can only ever remove rows. See
// matchesPassageTypes in PastPapersList.tsx, which is the one place that rule
// lives.
export type ReadingPassageType =
  | "literature"
  | "history"
  | "social_science"
  | "science"
  | "paired";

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
  // Did the student press Check on this answer? is_correct cannot
  // answer that - a pick writes it too - and resuming on is_correct alone
  // revealed the answer to anyone who marked a whole passage before checking
  // any of it, which is how the printed paper is meant to be worked.
  revealed: boolean;
  // Did they ask to see the answer after it?
  shown: boolean;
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
  // Empty for Math and Writing, and null for a Reading passage nobody has
  // classified yet - which is a real state, not a bug.
  // scripts/classify-reading-passages.ts refuses to guess, so a passage it
  // could not place comes out unclassified rather than forced into a bucket,
  // and the filter hides it the moment any type is ticked rather than
  // pretending.
  readingPassageTypes: ReadingPassageType[] | null;
  // HOW THIS STUDENT DID, COUNTED - NEVER TYPED.
  //
  // The owner: "students should not add their scores themselves, rather, it
  // should calculate automatically for paper based sat, it should show how many
  // correct out of how many and how many students have taken that".
  //
  // So the card shows myCorrect out of questionCount. Both come from rows this
  // app already writes: past_paper_attempts holds the choice the student made
  // the instant they made it, and past_paper_questions holds the keyed answer,
  // so is_correct is decided on the server at answer time and merely counted
  // here. myAnswered exists so a half-finished passage can say "so far"
  // instead of reporting 3 out of 52 as though the student had sat all 52.
  //
  // Scoped to the signed-in student in readMyPastPaperResults - CLAUDE.md
  // non-negotiable #3.
  myCorrect: number;
  myAnswered: number;
  // How many students have opened this section. An AGGREGATE, and it is the
  // one number on this card that is not the signed-in student's own: see
  // readSectionTakerCounts for what it is and is not allowed to know.
  takerCount: number;
};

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
// EVERY QUESTION IN THIS SECTION THAT THIS STUDENT GOT RIGHT.
//
// Scoped by user_id, and the id comes from the session rather than from an
// argument - CLAUDE.md non-negotiable #3, and the same rule
// submitPastPaperAnswer already lives by.
//
// ONE ROUND TRIP FOR EVERY SECTION AT ONCE. past_paper_attempts stores a
// question id, not a section id, so the obvious shape is "fetch the question
// ids, then fetch the attempts" - two waves, the second waiting on the first,
// on the connections this product is built for. question_id is a foreign key
// into past_paper_questions, so PostgREST can walk it: the embedded
// past_paper_questions!inner(section_id) below returns each attempt already
// carrying the section it belongs to, and the whole catalogue costs one call.
//
// PAGED. There are 76 attempt rows in the live database today (measured
// 2026-09-10), well under PostgREST's silent 1,000-row cap - but this table
// grows with every answer every student gives, so it is the fastest-growing
// table on this screen. The failure mode when it passes the cap is not an
// error, it is a student being told they got 40 right when they got 55.
// .order("id") gives the pages a unique tiebreak so no row is skipped or
// repeated.
type AttemptSectionRow = {
  is_correct: boolean | null;
  past_paper_questions: { section_id: string } | { section_id: string }[] | null;
};

// PostgREST returns an embedded to-one relationship as an object, but the
// generated types allow an array, and one shape silently reading as the other
// is how a count quietly becomes zero. Both are handled, once, here.
function sectionIdOf(row: {
  past_paper_questions: { section_id: string } | { section_id: string }[] | null;
}): string | null {
  const embedded = row.past_paper_questions;
  if (!embedded) return null;
  const one = Array.isArray(embedded) ? embedded[0] : embedded;
  return one?.section_id ?? null;
}

export type PastPaperSectionResult = { correct: number; answered: number };

// COUNTED IN SQL, BY THE ONE FUNCTION THE PERFORMANCE SCREEN ALSO READS.
//
// The rule used to be written twice: in the loop below, and again in
// 20260919120000's past_paper_performance. Two screens adding one set of rows
// up two different ways is worse than one screen showing nothing - a student
// who reads 12 of 31 on one page and 13 of 31 on the other cannot tell which
// is lying - and a comment saying "keep these in step" is not a mechanism.
//
// public.past_paper_section_results (migration 20260919150000) is now the only
// place the rule exists: one attempt row is one answered question, is_correct
// true is one right answer, checked_at is never consulted. past_paper_
// performance is a SUM OF THIS FUNCTION'S OWN ROWS, so the Performance screen
// and these cards cannot disagree without a sum differing from its terms.
//
// ONE ROUND TRIP AND AT MOST ONE ROW PER SECTION, whatever a student has
// answered - instead of every attempt row they own, paged, with an embedded
// join, to add up two numbers per card.
//
// THE PAGED READ IS STILL HERE, AS THE FALLBACK AND NOTHING ELSE. The code
// reaches production before the SQL is applied, and the Past Papers catalogue
// is not a block that can hide itself - without these numbers there is no
// card. So a MISSING FUNCTION, and only that, counts the rows the old way and
// says which migration to run. It counts by the same rule, and when the
// function exists this branch never runs.
type SectionResultRow = {
  section_id: string;
  answered: number | string;
  correct: number | string;
};

async function readMyPastPaperResults(
  supabase: SupabaseServerClient
): Promise<Map<string, PastPaperSectionResult>> {
  const userId = await getCurrentUserId();
  const bySection = new Map<string, PastPaperSectionResult>();

  const { data, error } = await supabase.rpc("past_paper_section_results", {
    p_user_id: userId,
  });
  if (!error) {
    // bigint arrives from PostgREST as a string; every count is cast to int in
    // SQL as well, the same belt-and-braces dashboard_stats uses.
    for (const row of (data ?? []) as SectionResultRow[]) {
      bySection.set(row.section_id, {
        correct: Number(row.correct),
        answered: Number(row.answered),
      });
    }
    return bySection;
  }
  if (!isMissingFunction(error)) throw error;
  console.warn(
    "[past-papers] past_paper_section_results is missing - run migration " +
      "20260919150000_one_way_to_count_a_past_paper.sql. Counting the cards " +
      "row by row until then."
  );

  const rows = await fetchAllRows<AttemptSectionRow>((from, to) =>
    supabase
      .from("past_paper_attempts")
      .select("is_correct, past_paper_questions!inner(section_id)")
      .eq("user_id", userId)
      .order("id")
      .range(from, to)
  );
  for (const row of rows) {
    const sectionId = sectionIdOf(row);
    if (!sectionId) continue;
    const acc = bySection.get(sectionId) ?? { correct: 0, answered: 0 };
    acc.answered += 1;
    if (row.is_correct === true) acc.correct += 1;
    bySection.set(sectionId, acc);
  }
  return bySection;
}

// THE SAME ROWS, ADDED UP BY SUBJECT, FOR THE PERFORMANCE SCREEN.
//
// The owner: "past papers also should be went into performance section as well
// you know so that they should be able to see their performance in past papers
// as well". /app/performance only read practice_checkpoints, so a student who
// had worked six printed Reading passages saw nothing of it there.
//
// IT LIVES IN THIS FILE ON PURPOSE. readMyPastPaperResults above is what the
// catalogue cards count ("12 of 52 right"), and this is what the Performance
// screen counts. Two screens adding one set of rows up two different ways is
// worse than one screen showing nothing - a student who reads 12 of 31 on one
// page and 13 of 31 on the other cannot tell which is lying - so the rule is
// written once, here, and the migration's own header repeats it beside the
// SQL: one attempt row is one answered question (never filtered by checked_at,
// because marking a whole passage and checking it at the end is how a printed
// paper is meant to be worked), and is_correct true is a right answer.
//
// COUNTED IN SQL, unlike readMyPastPaperResults. That one pages 76 rows for a
// catalogue that needs a number PER SECTION; this one needs three pairs of
// numbers, and the 2026-09-10 audit's whole finding was the home screen
// reading an entire history to print ten scalars. Doing that again on the
// Performance screen - which was itself just moved off that pattern - is the
// one thing this must not be. ONE round trip, whatever a student has answered.
//
// Scoped to the signed-in student by an id this function fetches itself, never
// an argument a caller could substitute (CLAUDE.md non-negotiable #3).
export type PastPaperSubjectPerformance = {
  subject: PastPaperSubject;
  // How much of this half of the printed bank exists to be worked.
  bankQuestions: number;
  bankSections: number;
  answered: number;
  correct: number;
  sectionsWorked: number;
};

export type PastPaperPerformance = {
  // One entry per subject the bank holds, in printed order, including a
  // subject this student has never opened.
  subjects: PastPaperSubjectPerformance[];
  answered: number;
  correct: number;
  bankQuestions: number;
  sectionsWorked: number;
  bankSections: number;
  // The most recent answer, or null before the first one.
  lastAnsweredAt: string | null;
};

type PastPaperPerformanceRow = {
  subject: string;
  bank_questions: number | string;
  bank_sections: number | string;
  answered: number | string;
  correct: number | string;
  sections_worked: number | string;
  last_answered_at: string | null;
};

// Math first, then the two halves of the English test in the order they are
// printed. The screen sorts weakest-first for the student; this is only so the
// data arrives in a stable order rather than whatever Postgres returns.
const SUBJECT_ORDER: PastPaperSubject[] = ["math", "reading", "writing"];

// THE MIGRATION IS HANDED TO THE OWNER, SO THE CODE ARRIVES FIRST.
//
// PGRST202 is PostgREST's "no such function"; 42883 is Postgres's own. Every
// aggregate in this file is reached through an RPC that a migration creates,
// and between a deploy and that SQL being run the function is simply not
// there. That is a known, survivable state and each caller below says what it
// does about it - hide one block, or count the rows the old way - rather than
// turning a missing migration into a 500 on a student's screen.
//
// ANY OTHER ERROR STILL THROWS. A function that exists and failed, a dropped
// connection, a permission that was revoked: none of those are "the migration
// has not been run yet", and silently falling back on them would hide a real
// fault behind a slower path that happens to work.
function isMissingFunction(error: { code?: string } | null): boolean {
  return error !== null && (error.code === "PGRST202" || error.code === "42883");
}

export async function getMyPastPaperPerformance(): Promise<PastPaperPerformance | null> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("past_paper_performance", { p_user_id: userId });
  if (error) {
    // The Performance screen is heavily used and its practice half does not
    // need this function at all, so a missing migration hides ONE block and
    // says so in the server log - it does not take the page down. Exactly what
    // readSectionRows below already does for a missing column.
    if (isMissingFunction(error)) {
      console.warn(
        "[past-papers] past_paper_performance is missing - run migration " +
          "20260919120000_past_papers_count_themselves_by_subject.sql. " +
          "Past-paper performance is hidden until then."
      );
      return null;
    }
    throw error;
  }

  // bigint arrives from PostgREST as a string. Every count is cast to int in
  // SQL as well, which is the same belt-and-braces dashboard_stats uses.
  const rows = (data ?? []) as PastPaperPerformanceRow[];
  const bySubject = new Map(rows.map((r) => [r.subject, r]));
  const subjects: PastPaperSubjectPerformance[] = [];
  for (const subject of SUBJECT_ORDER) {
    const row = bySubject.get(subject);
    if (!row) continue;
    subjects.push({
      subject,
      bankQuestions: Number(row.bank_questions),
      bankSections: Number(row.bank_sections),
      answered: Number(row.answered),
      correct: Number(row.correct),
      sectionsWorked: Number(row.sections_worked),
    });
  }

  const lastAnsweredAt = rows
    .map((r) => r.last_answered_at)
    .filter((at): at is string => Boolean(at))
    .sort()
    .at(-1);

  return {
    subjects,
    answered: subjects.reduce((sum, s) => sum + s.answered, 0),
    correct: subjects.reduce((sum, s) => sum + s.correct, 0),
    bankQuestions: subjects.reduce((sum, s) => sum + s.bankQuestions, 0),
    sectionsWorked: subjects.reduce((sum, s) => sum + s.sectionsWorked, 0),
    bankSections: subjects.reduce((sum, s) => sum + s.bankSections, 0),
    lastAnsweredAt: lastAnsweredAt ?? null,
  };
}

// HOW THIS STUDENT IS DOING NOW AGAINST HOW THEY DID THE FIRST TIME.
//
// past_paper_attempts holds one row per (student, question) and the write path
// upserts it, so a second answer to the same question REPLACED the first: the
// history was destroyed as it was made, and there was nothing to compute a
// trend from. public.past_paper_attempt_events (migration 20260919140000) is
// an append-only record of every answer as it was given, written by a trigger
// on that table so the two can never disagree, and this is the only way a
// student's screen reads it.
//
// WHAT IT IS ALLOWED TO CLAIM. The events table was backfilled with ONE row
// per surviving attempt row - the answer that stood on 2026-09-19 - and for 41
// of those 95 rows the student had answered more than once, so the earlier
// answers are gone and were not invented. A backfilled row is therefore the
// EARLIEST ANSWER WE HOLD, not necessarily the student's first, which is why
// estimatedFirstAttempts is counted separately and named on the screen.
//
// RAW COUNTS ONLY. These are 2017-2020 printed papers and nothing in this
// codebase converts a paper raw score to a digital scaled one. What comes back
// is "N of M right", twice, over a population the student can see the size of.
//
// Scoped to the signed-in student by an id this function fetches itself, never
// an argument a caller could substitute (CLAUDE.md non-negotiable #3).
export type PastPaperImprovement = {
  // Distinct questions this student has answered at least once - the same
  // number as their rows in past_paper_attempts.
  questionsAnswered: number;
  // Right on the earliest answer held, and right on the latest, across all of
  // them. For a question answered once these are the same answer.
  firstCorrect: number;
  latestCorrect: number;
  // The population any claim about improving rests on: questions answered again
  // on a later day in Tashkent (migration 20261223160000). A change of mind in
  // one sitting is not coming back. Zero means there is no trend to show, and
  // the screen shows none.
  reworkedQuestions: number;
  reworkedFirstCorrect: number;
  reworkedLatestCorrect: number;
  // How much of "first" is a fact and how much is an estimate.
  provableFirstAttempts: number;
  estimatedFirstAttempts: number;
  events: number;
};

type PastPaperImprovementRow = {
  questions_answered: number | string;
  first_correct: number | string;
  latest_correct: number | string;
  reworked_questions: number | string;
  reworked_first_correct: number | string;
  reworked_latest_correct: number | string;
  provable_first_attempts: number | string;
  estimated_first_attempts: number | string;
  events: number | string;
};

export async function getMyPastPaperImprovement(): Promise<PastPaperImprovement | null> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("past_paper_improvement", {
    p_user_id: userId,
  });
  if (error) {
    // Same rule as getMyPastPaperPerformance above: an unapplied migration
    // hides this one block and says which file to run, rather than taking a
    // heavily used screen down.
    if (isMissingFunction(error)) {
      console.warn(
        "[past-papers] past_paper_improvement is missing - run migration " +
          "20260919140000_an_answer_is_kept_not_overwritten.sql. " +
          "Past-paper progress over time is hidden until then."
      );
      return null;
    }
    throw error;
  }

  const row = ((data ?? []) as PastPaperImprovementRow[])[0];
  if (!row) return null;
  return {
    questionsAnswered: Number(row.questions_answered),
    firstCorrect: Number(row.first_correct),
    latestCorrect: Number(row.latest_correct),
    reworkedQuestions: Number(row.reworked_questions),
    reworkedFirstCorrect: Number(row.reworked_first_correct),
    reworkedLatestCorrect: Number(row.reworked_latest_correct),
    provableFirstAttempts: Number(row.provable_first_attempts),
    estimatedFirstAttempts: Number(row.estimated_first_attempts),
    events: Number(row.events),
  };
}

// HOW MANY STUDENTS HAVE OPENED EACH SECTION.
//
// THE ONE READ IN THIS FILE THAT IS NOT SCOPED TO THE SIGNED-IN STUDENT, and it
// cannot be: "how many students have taken that" is by definition a question
// about other people's rows. CLAUDE.md non-negotiable #3 exists to stop one
// student reading another's work, and the way this obeys it is by reading no
// work at all.
//
// WHAT IT SELECTS IS THE WHOLE GUARANTEE. Two things: user_id, which it needs
// to tell two students apart, and the section the attempt belongs to. It does
// NOT select is_correct, selected_choice, checked_at or answered_at, so there
// is nothing here to attribute to anybody even in memory - a student's identity
// and a student's marks are never in the same row this function can see. What
// leaves the function is a Map of section id to a NUMBER; no user id is
// returned, so none can be serialised into the page (PastPaperListRow has no
// field one could travel in, and tests/past-papers-list.test.ts pins that).
//
// THE VERDICT ON IT, REVIEWED 2026-09-19: the read was correct and it is now
// an aggregate anyway.
//
// It was audited for the one thing that would matter - whether an unscoped
// read could carry one student's work to another - and it could not: it
// selected two columns, an identity and a section, and returned a Map of
// section id to a NUMBER. But it did pull every student's attempt row through
// the Node process to count distinct ids in JavaScript, and it grew with every
// answer every student gave, so it was the fastest-growing read on this
// screen.
//
// public.past_paper_section_takers (migration 20260919150000) counts the
// distinct ids inside Postgres and returns (section_id, takers). The
// identities now never leave the database at all - there is no column in the
// result for one to travel in - and the cost is one round trip and at most one
// row per section, for ever.
//
// The paged read stays as the fallback for a deploy that lands before the
// migration, for the same reason readMyPastPaperResults keeps its own: without
// these numbers there is no card to draw.
async function readSectionTakerCounts(
  supabase: SupabaseServerClient
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();

  const { data, error } = await supabase.rpc("past_paper_section_takers");
  if (!error) {
    for (const row of (data ?? []) as { section_id: string; takers: number | string }[]) {
      counts.set(row.section_id, Number(row.takers));
    }
    return counts;
  }
  if (!isMissingFunction(error)) throw error;
  console.warn(
    "[past-papers] past_paper_section_takers is missing - run migration " +
      "20260919150000_one_way_to_count_a_past_paper.sql. Counting takers row " +
      "by row until then."
  );

  const rows = await fetchAllRows<{
    user_id: string;
    past_paper_questions: { section_id: string } | { section_id: string }[] | null;
  }>((from, to) =>
    supabase
      .from("past_paper_attempts")
      .select("user_id, past_paper_questions!inner(section_id)")
      .order("id")
      .range(from, to)
  );

  // A student who answered eleven questions in a passage has taken it once.
  const seen = new Set<string>();
  for (const row of rows) {
    const sectionId = sectionIdOf(row);
    if (!sectionId) continue;
    const key = `${sectionId}:${row.user_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts.set(sectionId, (counts.get(sectionId) ?? 0) + 1);
  }
  return counts;
}

// A STORED TYPE IS ONLY A TYPE IF IT IS ONE OF THE FIVE.
//
// The column's check constraint already refuses anything else, and this is the
// second lock, on the way OUT: a value nobody has heard of must not reach a
// filter that would then show a passage under a heading that does not exist.
// Anything unrecognised drops out, and a passage left with nothing reads as
// unclassified - a state the screen already handles honestly.
//
// Null, never [], when the column is absent or holds nothing: "nobody has
// classified this passage" and "this is a Math section" are different facts,
// and only the first is a gap worth showing the owner.
const READING_PASSAGE_TYPES: readonly string[] = [
  "literature",
  "history",
  "social_science",
  "science",
  "paired",
];

function readingTypesOf(row: {
  reading_passage_types?: string[] | null;
}): ReadingPassageType[] | null {
  const stored = row.reading_passage_types;
  if (!Array.isArray(stored)) return null;
  const kept = stored.filter((t): t is ReadingPassageType =>
    READING_PASSAGE_TYPES.includes(t)
  );
  return kept.length > 0 ? kept : null;
}

// THE SECTION ROWS, WITH THEIR READING TYPES IF THE COLUMN IS THERE YET.
//
// past_paper_sections.reading_passage_types arrives with migration
// 20260910180000, and the owner applies migrations by hand. Between this code
// shipping and that SQL being run, selecting a column that does not exist is
// not a degraded catalogue - PostgREST answers 42703 and the whole screen is a
// 500. Measured against the live database on 2026-09-10: the column is not
// there yet, and the error really is 42703.
//
// So the column is asked for, and its absence is survivable: 42703 (undefined
// column) is the ONE error retried without it, every Reading passage then
// reports no type, the filter offers nothing but "All types", and every other
// thing on the page works exactly as it does now. Any other error still throws,
// because a catalogue that cannot read its own sections has nothing to draw.
// Once the migration is applied this costs exactly one round trip, forever.
//
// PAGED for the same reason the reads above are: 42 sections today, and a
// silently truncated catalogue is a card that vanishes with no error anywhere.
const READING_TYPE_COLUMN = "reading_passage_types";
const SECTION_PAGE_SIZE = 1000;

type SectionRow = {
  id: string;
  past_paper_id: string;
  section: string;
  subject: string;
  source_page_start: number;
  source_page_end: number;
  reading_passage_types?: string[] | null;
};

async function readSectionRows(supabase: SupabaseServerClient): Promise<SectionRow[]> {
  const rows: SectionRow[] = [];
  let columns = `${SECTION_COLUMNS}, ${READING_TYPE_COLUMN}`;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("past_paper_sections")
      .select(columns)
      // A unique tiebreak, so a row cannot be skipped or repeated between
      // pages - the house pattern.
      .order("id")
      .range(from, from + SECTION_PAGE_SIZE - 1);
    if (error) {
      if (columns !== SECTION_COLUMNS && error.code === "42703") {
        console.warn(
          "[past-papers] past_paper_sections.reading_passage_types is missing - " +
            "run migration 20260910180000. Passage types are hidden until then."
        );
        columns = SECTION_COLUMNS;
        // Same page again, without the column. Nothing has been pushed yet.
        continue;
      }
      throw error;
    }
    const page = (data ?? []) as unknown as SectionRow[];
    rows.push(...page);
    if (page.length < SECTION_PAGE_SIZE) return rows;
    from += SECTION_PAGE_SIZE;
  }
}

// EVERY SECTION A STUDENT CAN OPEN - ALL THREE SUBJECTS, IN ONE READ.
//
// THE SUBJECT FILTER USED TO BE HERE, AND THAT IS WHAT MADE THE TAB LAG.
//
// The owner, twice: "when I am actually moving in between Math and English, it
// is kinda lagging", and then, after this function had already been cut from
// four sequential round trips to two, "it is still lagging for some parts of
// it, specifically in between switching between math reading and writing on
// paper sat section".
//
// The second complaint is the important one, because the first fix answered the
// wrong question. Making the server side of a subject switch twice as fast
// still leaves a subject switch that GOES to the server: a tap, a request over
// an Uzbek mobile connection, five Supabase round trips inside the data centre,
// a React payload back, and only then does the screen change. Nothing on the
// page can hide that, which is why the pending bar on the tab - the previous
// attempt - could only ever acknowledge the wait rather than end it.
//
// So the wait is gone rather than decorated. THE WHOLE CATALOGUE IS 42 SECTIONS
// (3 Math, 23 Reading, 16 Writing, measured against the live database on
// 2026-09-10) - 16 KB of JSON, less than one Reading passage's own markup. All
// of it is sent once, and choosing a subject is an array filter in the browser:
// no request, no spinner, no blanked list, and nothing to prefetch because
// nothing is fetched. See PastPapersList.tsx, which does the filtering, and
// SubjectTabLabel.tsx, where the tab is still a real link for anyone who
// middle-clicks it.
//
// If this bank ever grows past a few hundred sections, put a .eq("subject", ...)
// back and take the round trip - but measure the list first: the whole point is
// that this one is small enough not to need it.
//
// ONE WAVE, FIVE READS, ONCE PER VISIT. The sections used to go first so that
// the papers and the questions could be asked for by id. That cost a second
// trip to the database and left nothing out: on 2026-12-22 all 6 papers were in
// use and all 571 questions sat in one of the 42 sections. So both are read
// whole and matched up below, where a row that fits no section is ignored. Each
// read is pure and needs no other's answer, so none of it can race.
// (getExamClock is the one place in this codebase where that would be a real
// bug: its reconcile MUTATES rows the second read fetches.)
export async function listPastPaperSections(): Promise<PastPaperListRow[]> {
  const supabase = createServerSupabaseClient();
  const [sections, { data: papers, error: paperError }, countRows, myResults, takerCounts] =
    await Promise.all([
      readSectionRows(supabase),
      supabase.from("past_papers").select(PAPER_COLUMNS),
      // Paged. This asks for one row per question purely to count them - 571
      // rows today - and PostgREST silently caps an unbounded select at 1000.
      // The bank is growing, and the day it passes that cap some sections would
      // quietly start reporting fewer questions than they hold, with no error
      // anywhere. .order("id") is the unique tiebreak a paged read needs so
      // that no row is skipped or repeated between pages.
      fetchAllRows<{ section_id: string }>((from, to) =>
        supabase.from("past_paper_questions").select("section_id").order("id").range(from, to)
      ),
      readMyPastPaperResults(supabase),
      readSectionTakerCounts(supabase),
    ]);
  if (sections.length === 0) return [];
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
        readingPassageTypes: readingTypesOf(s),
        paper,
      };
    })
    .filter(
      (
        s
      ): s is PastPaperSectionWithPaper & {
        readingPassageTypes: ReadingPassageType[] | null;
      } => s !== null
    )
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
    const mine = myResults.get(s.id);
    return {
      ...s,
      durationMinutes: sectionDurationMinutes(s.subject, s.questionCount),
      unitIndex,
      unitCount: unitsPerPaper.get(unitKey(s)) ?? 1,
      myCorrect: mine?.correct ?? 0,
      myAnswered: mine?.answered ?? 0,
      takerCount: takerCounts.get(s.id) ?? 0,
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
    .select("question_id, selected_choice, is_correct, answered_at, checked_at")
    .eq("user_id", userId)
    .in("question_id", questionIds);
  if (error) throw error;
  const map = new Map<string, PastPaperAttempt>();
  for (const row of data ?? []) {
    map.set(row.question_id, {
      questionId: row.question_id,
      selectedChoice: row.selected_choice,
      isCorrect: row.is_correct,
      // Whether the student pressed Check on THIS answer. is_correct alone
      // cannot say: a mere pick writes it too, so resuming on it handed the
      // answer to anyone who marked a passage before checking it. See
      // migration 20260907120000.
      revealed: wasChecked(row.answered_at, row.checked_at),
      shown: wasShown(row.answered_at, row.checked_at),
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
// file that is not scoped to the signed-in user (readSectionTakerCounts is the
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
  // "What the SAT is testing". Null on every row written before the three-role
  // pipeline existed, which is most of them, so absent is the ordinary case.
  lesson_html: string | null;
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
    // Same rule as the two above: a null column becomes the renderer's own
    // empty, never a null it has to think about. The block draws this behind
    // `explanation.lessonHtml ?`, so null is simply nothing on the screen.
    lessonHtml: row.lesson_html ?? null,
  };
}

export async function getSectionSatTopExplanations(
  questionIds: string[]
): Promise<Map<string, SatTopExplanation>> {
  if (questionIds.length === 0) return new Map();
  const supabase = createServerSupabaseClient();
  // THE VIEW, NEVER THE TABLE. This is the only line that decides whether a
  // student can be shown an explanation three roles did not agree on.
  //
  // The editorial pipeline records what it found as well as what it wrote: a
  // yellow row is one where the reviewer or the editor objected, a red row is a
  // contradiction, an unsupported claim, or a solver that reached a different
  // letter from the answer key. Those rows are kept ON PURPOSE - they are the
  // list of questions that need a human - and none of them may ever render.
  //
  // Putting the filter here, as `.eq("confidence", "green")`, would work
  // exactly once. It would hold until the next reader of this table is written,
  // by somebody who never read this comment, in a hurry, six months from now.
  // public.past_paper_explanations_publishable is the same filter expressed
  // where it cannot be forgotten: a future code path has to go out of its way
  // to name the raw table to get a yellow row, and tests/paper-explanations.
  // test.ts fails the moment anything under src does.
  const { data, error } = await supabase
    .from("past_paper_explanations_publishable")
    .select("question_id, provenance, summary_html, choices, cross_reference_html, lesson_html")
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

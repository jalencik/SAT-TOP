import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { expandMfenced } from "@/lib/mathml";

// Phase 7 schema (supabase/migrations/20260805210000_create_past_paper_tables.sql),
// read-only helpers. Deliberately separate from src/lib/practice-session.ts's
// questions.* reads - the paper SAT is a different exam and must never feed
// into mock generation or the digital bank's skill progress (CLAUDE.md,
// AGENT_BRIEF.md, SAT-TOP-BUILD-SPEC-v2.md section D).

export type PastPaperSectionKind = "math" | "rw";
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
};

const PAPER_COLUMNS = "id, year, month, region, title";
const SECTION_COLUMNS = "id, past_paper_id, section, source_page_start, source_page_end";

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

// Every section a student can open, grouped by the paper it belongs to,
// newest first - most students want the most recent sitting.
export async function listPastPaperSections(
  subject: PastPaperSectionKind
): Promise<PastPaperSectionWithPaper[]> {
  const supabase = createServerSupabaseClient();
  const { data: sections, error: sectionError } = await supabase
    .from("past_paper_sections")
    .select(SECTION_COLUMNS)
    .eq("section", subject);
  if (sectionError) throw sectionError;
  if (!sections || sections.length === 0) return [];

  const paperIds = [...new Set(sections.map((s) => s.past_paper_id))];
  const { data: papers, error: paperError } = await supabase
    .from("past_papers")
    .select(PAPER_COLUMNS)
    .in("id", paperIds);
  if (paperError) throw paperError;
  const paperById = new Map((papers ?? []).map((p) => [p.id, mapPaper(p)]));

  const { data: countRows, error: countError } = await supabase
    .from("past_paper_questions")
    .select("section_id")
    .in(
      "section_id",
      sections.map((s) => s.id)
    );
  if (countError) throw countError;
  const countBySection = new Map<string, number>();
  for (const row of countRows ?? []) {
    countBySection.set(row.section_id, (countBySection.get(row.section_id) ?? 0) + 1);
  }

  return sections
    .map((s) => {
      const paper = paperById.get(s.past_paper_id);
      if (!paper) return null;
      return {
        id: s.id,
        pastPaperId: s.past_paper_id,
        section: s.section as PastPaperSectionKind,
        sourcePageStart: s.source_page_start,
        sourcePageEnd: s.source_page_end,
        questionCount: countBySection.get(s.id) ?? 0,
        paper,
      };
    })
    .filter((s): s is PastPaperSectionWithPaper => s !== null)
    .sort((a, b) => b.paper.year - a.paper.year || b.paper.month - a.paper.month);
}

export async function getSectionWithPaper(
  sectionId: string
): Promise<PastPaperSectionWithPaper | null> {
  const supabase = createServerSupabaseClient();
  const { data: section, error: sectionError } = await supabase
    .from("past_paper_sections")
    .select(SECTION_COLUMNS)
    .eq("id", sectionId)
    .maybeSingle();
  if (sectionError) throw sectionError;
  if (!section) return null;

  const { data: paper, error: paperError } = await supabase
    .from("past_papers")
    .select(PAPER_COLUMNS)
    .eq("id", section.past_paper_id)
    .maybeSingle();
  if (paperError) throw paperError;
  if (!paper) return null;

  const { count, error: countError } = await supabase
    .from("past_paper_questions")
    .select("id", { count: "exact", head: true })
    .eq("section_id", sectionId);
  if (countError) throw countError;

  return {
    id: section.id,
    pastPaperId: section.past_paper_id,
    section: section.section as PastPaperSectionKind,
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
    stimulusHtml: expandMfenced(q.stimulus_html),
    stemHtml: expandMfenced(q.stem_html),
    choices: (q.choices as { label: string; html: string }[] | null)?.map((c) => ({
      ...c,
      html: expandMfenced(c.html),
    })) ?? null,
    correctAnswer: q.correct_answer,
    rationaleHtml: expandMfenced(q.rationale_html),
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
    .select("question_id, selected_choice, is_correct")
    .eq("user_id", userId)
    .in("question_id", questionIds);
  if (error) throw error;
  const map = new Map<string, PastPaperAttempt>();
  for (const row of data ?? []) {
    map.set(row.question_id, {
      questionId: row.question_id,
      selectedChoice: row.selected_choice,
      isCorrect: row.is_correct,
    });
  }
  return map;
}

export function formatSectionLabel(section: PastPaperSectionWithPaper): string {
  // 'rw' is Reading only here - see TABS's comment in past-papers/page.tsx.
  const subject = section.section === "math" ? "Math" : "Reading";
  return `${section.paper.title} — ${subject}`;
}

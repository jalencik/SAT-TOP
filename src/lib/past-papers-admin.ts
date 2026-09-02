"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";
import type { PastPaperChoice } from "@/lib/past-papers";

// Staff write path for past papers (Developer, Owner, Math Mentor, English
// Mentor - past papers mix both sections in one sitting, so there's no
// per-subject split to restrict a mentor to, same reasoning as mocks).
// Reuses the exact Phase 7 schema
// (supabase/migrations/20260805210000_create_past_paper_tables.sql), the
// same tables scripts/import-past-papers.ts writes to. No second content
// model: this is the browser-facing door onto the same rows.
//
// Kept separate from src/lib/past-papers.ts on the same principle as
// courses.ts/courses-admin.ts - that file is imported by public/student
// pages, and everything here is admin-only.

export type AdminPastPaperQuestion = {
  id: string;
  position: number;
  stemHtml: string;
  choices: PastPaperChoice[] | null;
  correctAnswer: string;
  rationaleHtml: string;
};

export type AdminPastPaperSection = {
  id: string;
  section: "math" | "rw";
  sourcePageStart: number;
  sourcePageEnd: number;
  questions: AdminPastPaperQuestion[];
};

export type AdminPastPaper = {
  id: string;
  year: number;
  month: number;
  region: string;
  title: string;
  sections: AdminPastPaperSection[];
};

// The whole content tree in one call - at the current scale (a handful of
// sittings, a few hundred questions) this is simpler and fast enough for an
// admin screen, and it is the only place that needs every field on every
// question at once (student pages read one section at a time).
export async function listPastPapersAdmin(): Promise<AdminPastPaper[]> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();

  const [{ data: papers, error: paperError }, { data: sections, error: sectionError }] =
    await Promise.all([
      supabase.from("past_papers").select("id, year, month, region, title").order("year", { ascending: false }).order("month", { ascending: false }),
      supabase
        .from("past_paper_sections")
        .select("id, past_paper_id, section, source_page_start, source_page_end"),
    ]);
  if (paperError) throw paperError;
  if (sectionError) throw sectionError;

  const sectionIds = (sections ?? []).map((s) => s.id);
  const { data: questions, error: questionError } =
    sectionIds.length > 0
      ? await supabase
          .from("past_paper_questions")
          .select("id, section_id, position, stem_html, choices, correct_answer, rationale_html")
          .in("section_id", sectionIds)
          .order("position", { ascending: true })
      : { data: [], error: null };
  if (questionError) throw questionError;

  const questionsBySection = new Map<string, AdminPastPaperQuestion[]>();
  for (const q of questions ?? []) {
    const list = questionsBySection.get(q.section_id) ?? [];
    list.push({
      id: q.id,
      position: q.position,
      stemHtml: q.stem_html,
      choices: q.choices,
      correctAnswer: q.correct_answer,
      rationaleHtml: q.rationale_html,
    });
    questionsBySection.set(q.section_id, list);
  }

  const sectionsByPaper = new Map<string, AdminPastPaperSection[]>();
  for (const s of sections ?? []) {
    const list = sectionsByPaper.get(s.past_paper_id) ?? [];
    list.push({
      id: s.id,
      section: s.section as "math" | "rw",
      sourcePageStart: s.source_page_start,
      sourcePageEnd: s.source_page_end,
      questions: questionsBySection.get(s.id) ?? [],
    });
    sectionsByPaper.set(s.past_paper_id, list);
  }

  return (papers ?? []).map((p) => ({
    id: p.id,
    year: p.year,
    month: p.month,
    region: p.region,
    title: p.title,
    sections: sectionsByPaper.get(p.id) ?? [],
  }));
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// -- Papers ------------------------------------------------------------

export async function createPastPaper(formData: FormData): Promise<void> {
  await requireStaffAdmin();
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  const region = String(formData.get("region") ?? "USA");
  const title = String(formData.get("title") ?? "").trim();
  if (!title || !Number.isFinite(year) || !Number.isFinite(month)) {
    throw new Error("Title, year and month are required.");
  }
  if (year < 2017 || year > 2020) throw new Error("Year must be between 2017 and 2020.");
  if (month < 1 || month > 12) throw new Error("Month must be between 1 and 12.");
  if (region !== "USA" && region !== "INT" && region !== "other") {
    throw new Error("Region must be USA, INT or other.");
  }

  const id = `${year}-${String(month).padStart(2, "0")}-${slugify(region === "other" ? "intl" : region)}`;
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("past_papers")
    .insert({ id, year, month, region, title });
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath("/app/past-papers");
}

export async function deletePastPaper(id: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  // Sections and their questions have no ON DELETE CASCADE onto past_papers,
  // so a paper with sections attached is refused rather than silently
  // orphaning them - an admin has to delete the sections first, same
  // guardrail courses-admin.ts's deleteCourse gives chapters.
  const { count } = await supabase
    .from("past_paper_sections")
    .select("id", { count: "exact", head: true })
    .eq("past_paper_id", id);
  if ((count ?? 0) > 0) {
    throw new Error("Delete this paper's sections first.");
  }
  const { error } = await supabase.from("past_papers").delete().eq("id", id);
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath("/app/past-papers");
}

// -- Sections ------------------------------------------------------------

export async function createPastPaperSection(formData: FormData): Promise<void> {
  await requireStaffAdmin();
  const pastPaperId = String(formData.get("pastPaperId") ?? "");
  const section = String(formData.get("section") ?? "math") === "rw" ? "rw" : "math";
  const sourcePageStart = Number(formData.get("sourcePageStart"));
  const sourcePageEnd = Number(formData.get("sourcePageEnd"));
  if (!pastPaperId) throw new Error("Missing paper.");
  if (!Number.isFinite(sourcePageStart) || !Number.isFinite(sourcePageEnd)) {
    throw new Error("Source page range is required.");
  }

  const id = `${pastPaperId}-${section}`;
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("past_paper_sections").insert({
    id,
    past_paper_id: pastPaperId,
    section,
    source_page_start: sourcePageStart,
    source_page_end: sourcePageEnd,
  });
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath("/app/past-papers");
}

export async function deletePastPaperSection(id: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { count } = await supabase
    .from("past_paper_questions")
    .select("id", { count: "exact", head: true })
    .eq("section_id", id);
  if ((count ?? 0) > 0) {
    throw new Error("Delete this section's questions first.");
  }
  const { error } = await supabase.from("past_paper_sections").delete().eq("id", id);
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath("/app/past-papers");
}

// -- Questions ------------------------------------------------------------

// Choices arrive from the form as parallel label[]/html[] arrays (one input
// pair per row) rather than a hand-typed JSON blob - a stray comma in a
// question about commas should not also break the JSON parser.
function readChoicesFromForm(formData: FormData): PastPaperChoice[] | null {
  const labels = formData.getAll("choiceLabel").map((v) => String(v).trim());
  const htmls = formData.getAll("choiceHtml").map((v) => String(v).trim());
  const choices: PastPaperChoice[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (!labels[i] || !htmls[i]) continue;
    choices.push({ label: labels[i], html: htmls[i] });
  }
  return choices.length > 0 ? choices : null;
}

export async function savePastPaperQuestion(formData: FormData): Promise<void> {
  await requireStaffAdmin();
  const sectionId = String(formData.get("sectionId") ?? "");
  const position = Number(formData.get("position"));
  const stemHtml = String(formData.get("stemHtml") ?? "").trim();
  const correctAnswer = String(formData.get("correctAnswer") ?? "").trim();
  const rationaleHtml = String(formData.get("rationaleHtml") ?? "").trim();
  const existingId = String(formData.get("id") ?? "").trim();

  if (!sectionId || !Number.isFinite(position) || position < 1) {
    throw new Error("A valid section and position are required.");
  }
  if (!stemHtml || !correctAnswer || !rationaleHtml) {
    throw new Error("Question text, correct answer and rationale are all required.");
  }
  const choices = readChoicesFromForm(formData);

  const id = existingId || `${sectionId}-${String(position).padStart(3, "0")}`;
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("past_paper_questions").upsert(
    {
      id,
      section_id: sectionId,
      position,
      stem_html: stemHtml,
      choices,
      correct_answer: correctAnswer,
      rationale_html: rationaleHtml,
    },
    { onConflict: "id" }
  );
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath(`/app/past-papers/${sectionId}`);
}

export async function deletePastPaperQuestion(id: string, sectionId: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("past_paper_questions").delete().eq("id", id);
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath(`/app/past-papers/${sectionId}`);
}

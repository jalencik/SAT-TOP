"use server";

import { revalidatePath } from "next/cache";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";
import { requireRole } from "@/lib/require-role";
import { mentorSubject, ROLE_LABELS } from "@/lib/roles";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { PastPaperChoice } from "@/lib/past-papers";

// Staff write path for past papers (Developer, Owner, Math Mentor, English
// Mentor). Mentors are scoped to their OWN section - see
// requireSectionAccess below.
// Reuses the exact Phase 7 schema
// (supabase/migrations/20260805210000_create_past_paper_tables.sql), the
// same tables scripts/import-past-papers.ts writes to. No second content
// model: this is the browser-facing door onto the same rows.
//
// Kept separate from src/lib/past-papers.ts on the same principle as
// courses.ts/courses-admin.ts - that file is imported by public/student
// pages, and everything here is admin-only.

// A mentor may only touch questions in their own section.
//
// This used to be requireStaffAdmin() alone, which has no subject dimension -
// so a Math Mentor could rewrite the stem, choices, CORRECT ANSWER and
// rationale of any Reading question, and delete it. The section id is on the
// admin screen they can already open, so it needed no guessing. The file's own
// comment justified it with "past papers mix both sections in one sitting, so
// there's no per-subject split to restrict a mentor to" - that is true of a
// PAPER, but not of a SECTION: past_paper_sections.section is 'math' or 'rw',
// measured on the live database as 3 math and 23 rw sections.
//
// The owner's decision, asked and answered directly: a math mentor edits Math
// only, an english mentor edits Reading only. Same shape as
// requireCourseAccess in courses-admin.ts, which already scopes mentors on
// courses - past papers were simply the place it had not been applied.
//
// mentorSubject() speaks in course subjects ('math' | 'english') and sections
// are stored as ('math' | 'rw'), so the one mapping lives here rather than
// being re-derived by each caller.
async function requireSectionAccess(sectionId: string): Promise<void> {
  const { role } = await requireRole(["developer", "owner", "math_mentor", "english_mentor"]);
  const subject = mentorSubject(role);
  // Developer and Owner are unrestricted, exactly as on courses.
  if (!subject) return;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("past_paper_sections")
    .select("section")
    .eq("id", sectionId)
    .maybeSingle();
  if (error) throw error;
  // Fails closed: a section id that resolves to nothing is refused rather
  // than allowed through on the grounds that there is nothing to protect.
  if (!data) throw new AdminRefusal("That past-paper section does not exist.");

  const allowed = subject === "math" ? "math" : "rw";
  if (data.section !== allowed) {
    const label = allowed === "math" ? "Math" : "Reading";
    throw new AdminRefusal(`${ROLE_LABELS[role]} can only edit ${label} past-paper questions.`);
  }
}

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
  // PAGED, before it needs to be.
  //
  // This reads the whole past-paper corpus at once - every section's questions
  // in one query - and PostgREST caps an unbounded select at 1000 rows without
  // reporting anything. Measured on 2026-09-08 the table held 424 rows
  // (npm run verify-past-papers), so it is 576 short of the cap and is not
  // truncating today.
  //
  // It is paged anyway because of what the trigger would be and what the
  // failure would look like. The trigger is the owner importing more papers,
  // which is exactly what he is supposed to do. The failure is silent, and
  // because the query orders by position across EVERY section at once, the
  // rows a cap would drop are the high-numbered questions of every paper -
  // so each one would appear to simply end early, on the screen he would be
  // using to check that the import had worked.
  type AdminQuestionRow = {
    id: string;
    section_id: string;
    position: number;
    stem_html: string;
    // The shapes AdminPastPaperQuestion consumes, stated rather than inferred.
    // Typing the paged read surfaced that rationale_html was reaching a
    // non-nullable field; the column is NOT NULL in the schema, so the
    // narrowing is the honest declaration, not a cast that hides a null.
    choices: PastPaperChoice[] | null;
    correct_answer: string;
    rationale_html: string;
  };
  const questions =
    sectionIds.length > 0
      ? await fetchAllRows<AdminQuestionRow>((from, to) =>
          supabase
            .from("past_paper_questions")
            .select("id, section_id, position, stem_html, choices, correct_answer, rationale_html")
            .in("section_id", sectionIds)
            .order("position", { ascending: true })
            // position repeats across sections, so it cannot order a paged
            // read on its own - the same row could come back twice or never.
            .order("id", { ascending: true })
            .range(from, to)
        )
      : [];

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

export async function createPastPaper(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => createPastPaperImpl(formData));
}

async function createPastPaperImpl(formData: FormData): Promise<void> {
  await requireStaffAdmin();
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  const region = String(formData.get("region") ?? "USA");
  const title = String(formData.get("title") ?? "").trim();
  if (!title || !Number.isFinite(year) || !Number.isFinite(month)) {
    throw new AdminRefusal("Title, year and month are required.");
  }
  if (year < 2017 || year > 2020) throw new AdminRefusal("Year must be between 2017 and 2020.");
  if (month < 1 || month > 12) throw new AdminRefusal("Month must be between 1 and 12.");
  if (region !== "USA" && region !== "INT" && region !== "other") {
    throw new AdminRefusal("Region must be USA, INT or other.");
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

export async function deletePastPaper(id: string): Promise<AdminResult> {
  return runAdminAction(() => deletePastPaperImpl(id));
}

async function deletePastPaperImpl(id: string): Promise<void> {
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
    throw new AdminRefusal("Delete this paper's sections first.");
  }
  const { error } = await supabase.from("past_papers").delete().eq("id", id);
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath("/app/past-papers");
}

// -- Sections ------------------------------------------------------------

export async function createPastPaperSection(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => createPastPaperSectionImpl(formData));
}

async function createPastPaperSectionImpl(formData: FormData): Promise<void> {
  const pastPaperId = String(formData.get("pastPaperId") ?? "");
  const section = String(formData.get("section") ?? "math") === "rw" ? "rw" : "math";
  // Subject-scoped like every other write here: a mentor adds sections for
  // their own subject only. Paper-level create/delete stays staff-wide on
  // purpose - a paper is just the container for one math and one rw section,
  // creating one is harmless, and deleting one is refused below until it is
  // empty - so the subject line is drawn at the section, where the content is.
  const { role } = await requireRole(["developer", "owner", "math_mentor", "english_mentor"]);
  const subject = mentorSubject(role);
  if (subject && (subject === "math" ? "math" : "rw") !== section) {
    throw new AdminRefusal(
      `${ROLE_LABELS[role]} accounts can only add ${subject === "math" ? "Math" : "Reading"} sections.`
    );
  }
  const sourcePageStart = Number(formData.get("sourcePageStart"));
  const sourcePageEnd = Number(formData.get("sourcePageEnd"));
  if (!pastPaperId) throw new AdminRefusal("Missing paper.");
  if (!Number.isFinite(sourcePageStart) || !Number.isFinite(sourcePageEnd)) {
    throw new AdminRefusal("Source page range is required.");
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

export async function deletePastPaperSection(id: string): Promise<AdminResult> {
  return runAdminAction(() => deletePastPaperSectionImpl(id));
}

async function deletePastPaperSectionImpl(id: string): Promise<void> {
  // Looks the section up and checks its subject against the caller's - the
  // same gate the question actions use. Fails closed on an unknown id.
  await requireSectionAccess(id);
  const supabase = createServerSupabaseClient();
  const { count } = await supabase
    .from("past_paper_questions")
    .select("id", { count: "exact", head: true })
    .eq("section_id", id);
  if ((count ?? 0) > 0) {
    throw new AdminRefusal("Delete this section's questions first.");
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

// The section a question ACTUALLY belongs to, checked against the caller's
// subject - not the section id the form happened to send.
//
// Both question actions used to authorise on a caller-supplied sectionId and
// then act on a separate caller-supplied question id, never checking the two
// were related. So a Math Mentor could pass any Math section id (which they
// legitimately have) alongside the id of any Reading question, and delete it -
// or, through the edit form's hidden `id` field, overwrite its stem, choices,
// correct answer and rationale and re-home it into a Math section. The exact
// class of bug courses-admin.ts already closed for chapters, resources and
// quiz questions. Found by the 2026-09-05 launch audit.
//
// Fails closed: an id that resolves to no question is refused. Returns the
// real section id so callers revalidate the right page.
async function requireQuestionAccess(questionId: string): Promise<string> {
  if (!questionId) throw new AdminRefusal("Missing question.");
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("past_paper_questions")
    .select("section_id")
    .eq("id", questionId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AdminRefusal("That question does not exist.");
  await requireSectionAccess(data.section_id);
  return data.section_id as string;
}

export async function savePastPaperQuestion(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => savePastPaperQuestionImpl(formData));
}

async function savePastPaperQuestionImpl(formData: FormData): Promise<void> {
  const sectionId = String(formData.get("sectionId") ?? "");
  // Before the field checks below, so a mentor probing another section is
  // refused on authorization rather than told which fields it wanted.
  await requireSectionAccess(sectionId);
  const position = Number(formData.get("position"));
  const stemHtml = String(formData.get("stemHtml") ?? "").trim();
  const correctAnswer = String(formData.get("correctAnswer") ?? "").trim();
  const rationaleHtml = String(formData.get("rationaleHtml") ?? "").trim();
  const existingId = String(formData.get("id") ?? "").trim();

  // Editing: the question being overwritten must be one the caller may touch,
  // AND must already live in the section the form names. A question never
  // changes section through this form - that would be exactly the re-homing
  // described above, and there is no legitimate edit that needs it.
  if (existingId) {
    const ownerSection = await requireQuestionAccess(existingId);
    if (ownerSection !== sectionId) {
      throw new AdminRefusal("That question belongs to a different section.");
    }
  }

  if (!sectionId || !Number.isFinite(position) || position < 1) {
    throw new AdminRefusal("A valid section and position are required.");
  }
  if (!stemHtml || !correctAnswer || !rationaleHtml) {
    throw new AdminRefusal("Question text, correct answer and rationale are all required.");
  }
  const choices = readChoicesFromForm(formData);

  const id = existingId || `${sectionId}-${String(position).padStart(3, "0")}`;
  const supabase = createServerSupabaseClient();

  // ADDING A QUESTION MUST NOT OVERWRITE ONE.
  //
  // A new question's id is derived purely from section and position, and the
  // write below is an upsert keyed on that id. So "add" and "replace" were the
  // same operation, silently, and the path to it needs no typo:
  //
  //   a section holds questions at positions 1-10
  //   the owner deletes a bad Q3, so section.questions.length is now 9
  //   PastPaperEditor pre-fills the Add form's Position box with length + 1 = 10
  //   the owner types the replacement and saves
  //   the id resolves to <section>-010, which is the EXISTING question 10
  //
  // Question 10 is destroyed and replaced by the new one, with no warning
  // before and no error after - the form saves cleanly and the list still
  // shows ten questions. The owner cannot read code and has no way to notice
  // that a different question is now missing.
  //
  // Editing keeps working: it arrives with a hidden `id`, which is checked by
  // requireQuestionAccess above, so it never reaches this branch.
  const row = {
    id,
    section_id: sectionId,
    position,
    stem_html: stemHtml,
    choices,
    correct_answer: correctAnswer,
    rationale_html: rationaleHtml,
  };
  const positionTaken =
    `Position ${position} is already used by another question in this section. ` +
    `Open that question to edit it, or choose a different position.`;

  if (!existingId) {
    // The friendly answer in the ordinary case: say which position is taken
    // and what to do instead, before touching anything.
    const { data: occupant, error: occupantError } = await supabase
      .from("past_paper_questions")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (occupantError) throw occupantError;
    if (occupant) throw new AdminRefusal(positionTaken);

    // INSERT, not upsert, and that is the load-bearing word. The check above
    // is a read-then-write: two saves racing for the same new position - a
    // double-submit, or two mentors working the same section - both read
    // "free" before either writes, and an upsert would let the second one
    // SILENTLY CLOBBER the first's stem, choices and rationale. No error, no
    // audit trail, and the list still shows the right number of questions.
    // A primary-key violation is the only thing that can settle that race, and
    // it resolves to the same sentence the pre-check would have given.
    const { error } = await supabase.from("past_paper_questions").insert(row);
    if (error?.code === "23505") throw new AdminRefusal(positionTaken);
    if (error) throw error;
  } else {
    // Editing arrives with a hidden id that requireQuestionAccess has already
    // verified belongs to this section, so overwriting that exact row is the
    // whole intent.
    const { error } = await supabase
      .from("past_paper_questions")
      .upsert(row, { onConflict: "id" });
    if (error) throw error;
  }

  revalidatePath("/app/admin/past-papers");
  revalidatePath(`/app/past-papers/${sectionId}`);
}

export async function deletePastPaperQuestion(id: string, sectionId: string): Promise<AdminResult> {
  return runAdminAction(() => deletePastPaperQuestionImpl(id, sectionId));
}

async function deletePastPaperQuestionImpl(id: string, sectionId: string): Promise<void> {
  // Authorised on the section the question is REALLY in, looked up from the
  // id being deleted - not on the sectionId argument, which the caller chose.
  // The argument is kept only so the client's revalidation hint still lands
  // if it happens to be right; the delete itself is scoped to the real one.
  const realSectionId = await requireQuestionAccess(id);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("past_paper_questions")
    .delete()
    .eq("id", id)
    .eq("section_id", realSectionId);
  // 23503 is Postgres's foreign-key violation: past_paper_attempts references
  // this question, so a student has already answered it. Raw, that reaches the
  // owner as 'update or delete on table "past_paper_questions" violates
  // foreign key constraint "past_paper_attempts_question_id_fkey"' - which
  // tells someone who cannot read code nothing except that the panel is
  // broken. mocks-admin.ts already translates this one.
  if (error?.code === "23503") {
    throw new AdminRefusal("Can't delete this question - students have already answered it.");
  }
  if (error) throw error;

  revalidatePath("/app/admin/past-papers");
  revalidatePath(`/app/past-papers/${realSectionId}`);
  if (sectionId && sectionId !== realSectionId) revalidatePath(`/app/past-papers/${sectionId}`);
}

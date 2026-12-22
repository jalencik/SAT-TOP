"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { isMissingTable } from "@/lib/books";
import { parseEmails } from "@/lib/course-email";

// THE LIST OF PEOPLE THE BOOKS ARE OPEN FOR.
//
// Staff paste the emails, and everybody on the list can open every book. Taking
// somebody off closes the books again; their answers stay theirs.
//
// All four staff roles may use it: it was asked for so that whoever runs a
// group can let that group in. Every function here can be called directly from
// outside, so each one checks the role itself rather than trusting the page.

export type CourseStudent = {
  key: string;
  email: string;
  addedAt: string;
  // The first time they opened a book. Null is how a mistyped email shows.
  openedAt: string | null;
};

export type CourseStudentsPage = {
  students: CourseStudent[];
  total: number;
  page: number;
  pageSize: number;
  // False until the books' tables exist in the database.
  ready: boolean;
};

export type AddResult =
  | { ok: true; added: string[]; already: string[]; invalid: string[] }
  | { ok: false; message: string };

// Not exported: a "use server" module may export async functions only.
const PAGE_SIZE = 50;
// A year group in one paste, and small enough for one request.
const MOST_AT_ONCE = 500;
const NOT_READY =
  "The books are not switched on in the database yet, so nobody can be added. Nothing was changed.";

export async function listCourseStudents(options: {
  page: number;
  query: string;
}): Promise<CourseStudentsPage> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const page = Math.max(1, Math.floor(options.page) || 1);
  const from = (page - 1) * PAGE_SIZE;

  let request = supabase
    .from("course_students")
    .select("email_key, email, added_at, opened_at", { count: "exact" })
    .order("added_at", { ascending: false })
    .order("email_key", { ascending: true })
    .range(from, from + PAGE_SIZE - 1);
  // The wildcards are the only characters that mean something here.
  const query = options.query.trim().slice(0, 100).replace(/[%_\\]/g, "\\$&");
  if (query) request = request.ilike("email", `%${query}%`);

  const { data, error, count } = await request;
  if (isMissingTable(error)) {
    return { students: [], total: 0, page, pageSize: PAGE_SIZE, ready: false };
  }
  if (error) throw error;

  const rows = data as {
    email_key: string;
    email: string;
    added_at: string;
    opened_at: string | null;
  }[];
  return {
    students: rows.map((r) => ({
      key: r.email_key,
      email: r.email,
      addedAt: r.added_at,
      openedAt: r.opened_at,
    })),
    total: count ?? rows.length,
    page,
    pageSize: PAGE_SIZE,
    ready: true,
  };
}

/** How many students the books are open for, or null before the tables exist. */
export async function countCourseStudents(): Promise<number | null> {
  await requireStaffAdmin();
  const { count, error } = await createServerSupabaseClient()
    .from("course_students")
    .select("email_key", { count: "exact", head: true });
  if (isMissingTable(error)) return null;
  if (error) throw error;
  // A head request to a table that is not there is no error, only no count.
  return count;
}

export async function addCourseStudents(text: string): Promise<AddResult> {
  let added: string[] = [];
  let already: string[] = [];
  let invalid: string[] = [];
  const result = await runAdminAction(async () => {
    const staffId = await requireStaffAdmin();
    const parsed = parseEmails(String(text).slice(0, 100_000));
    invalid = parsed.invalid;
    if (parsed.emails.length === 0) {
      throw new AdminRefusal(
        invalid.length > 0
          ? `That is not a complete email address: ${invalid.slice(0, 3).join(", ")}`
          : "There is no email address in that. Paste one or more, for example aziz@gmail.com."
      );
    }
    if (parsed.emails.length > MOST_AT_ONCE) {
      throw new AdminRefusal(`That is ${parsed.emails.length} emails. Add at most ${MOST_AT_ONCE} at a time.`);
    }
    // One statement: whoever is on the list already is left exactly as they
    // were, and the reply holds only the rows that were really written.
    const { data, error } = await createServerSupabaseClient()
      .from("course_students")
      .upsert(
        parsed.emails.map(({ key, email }) => ({ email_key: key, email, added_by: staffId })),
        { onConflict: "email_key", ignoreDuplicates: true }
      )
      .select("email_key");
    if (isMissingTable(error)) throw new AdminRefusal(NOT_READY);
    if (error) throw error;
    const written = new Set((data as { email_key: string }[]).map((r) => r.email_key));
    added = parsed.emails.filter((e) => written.has(e.key)).map((e) => e.email);
    already = parsed.emails.filter((e) => !written.has(e.key)).map((e) => e.email);
    revalidatePath("/app/admin/students");
  });
  return result.ok ? { ok: true, added, already, invalid } : result;
}

export async function removeCourseStudent(key: string): Promise<AdminResult> {
  return runAdminAction(async () => {
    await requireStaffAdmin();
    const { error } = await createServerSupabaseClient()
      .from("course_students")
      .delete()
      .eq("email_key", String(key));
    if (error) throw error;
    revalidatePath("/app/admin/students");
  });
}

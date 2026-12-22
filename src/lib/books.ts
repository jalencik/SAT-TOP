import "server-only";
import { cache } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { emailKey } from "@/lib/course-email";
import { isStaffRole, type Role } from "@/lib/roles";

// THE BOOKS, AS FAR AS ANYBODY MAY SEE THEM, AND WHO MAY GO FURTHER.
//
// The owner's rule: everybody sees that a book exists; it opens only for
// students on the course. So the Materials page reads its cards from this file,
// and this file therefore holds nothing a student without the course may not
// have - no question, no solution. Those are in book-questions.ts, which only
// the pages behind the door import. tests/books.test.ts holds the two apart.

export type BookSubject = "math" | "english";

export type Book = {
  id: string;
  title: string;
  subject: BookSubject;
  summary: string;
  /** Counted from what is really loaded, never typed in. */
  chapters: number;
  questions: number;
};

type BookRow = Omit<Book, "chapters" | "questions"> & {
  book_chapters: { book_questions: { count: number }[] }[];
};

// THE TABLES ARRIVE SEPARATELY FROM THE CODE. Migrations here are run by hand,
// so a deploy can be live before its tables are. Until they exist there are
// simply no books: Materials says so, and the admin screen says what is
// missing. Every other error is still an error.
export function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

/** Published books in the owner's order. A draft is not here for anybody. */
export const listBooks = cache(async function listBooks(): Promise<Book[]> {
  const { data, error } = await createServerSupabaseClient()
    .from("books")
    .select("id, title, subject, summary, book_chapters(book_questions(count))")
    .eq("status", "published")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });
  if (isMissingTable(error)) return [];
  if (error) throw error;
  return (data as unknown as BookRow[]).map(({ book_chapters: chapters, ...book }) => ({
    ...book,
    chapters: chapters.length,
    questions: chapters.reduce((sum, c) => sum + (c.book_questions[0]?.count ?? 0), 0),
  }));
});

export async function getBook(id: string): Promise<Book | null> {
  return (await listBooks()).find((book) => book.id === id) ?? null;
}

/** How many questions of each book this student has answered. A book not in it is untouched. */
export async function getBooksDone(userId: string): Promise<Map<string, number>> {
  const { data, error } = await createServerSupabaseClient().rpc("books_done", { p_user_id: userId });
  if (error) throw error;
  return new Map((data as { book_id: string; done: number }[]).map((row) => [row.book_id, row.done]));
}

// The student's own row on the list, or null when they are not on it.
//
// The email being compared is the one they SIGNED IN with: profiles.email is
// copied from their confirmed sign-in address (src/lib/profile.ts), and nothing
// a student can type into the site changes it.
const readEntry = cache(async function readEntry(
  email: string
): Promise<{ email_key: string; opened_at: string | null } | null> {
  const key = emailKey(email);
  if (!key) return null;
  const { data, error } = await createServerSupabaseClient()
    .from("course_students")
    .select("email_key, opened_at")
    .eq("email_key", key)
    .maybeSingle();
  if (isMissingTable(error)) return null;
  if (error) throw error;
  return data;
});

/** Whether the books are open for this person. Staff can always open them. */
export async function canOpenBooks(email: string, role: Role): Promise<boolean> {
  return isStaffRole(role) || (await readEntry(email)) !== null;
}

/**
 * The same question asked at a book's own door, where a student's first visit
 * is written down. That date is what tells staff an email they typed really is
 * the one the student uses.
 */
export async function enterBooks(email: string, role: Role): Promise<boolean> {
  if (isStaffRole(role)) return true;
  const entry = await readEntry(email);
  if (!entry) return false;
  if (entry.opened_at === null) {
    const { error } = await createServerSupabaseClient()
      .from("course_students")
      .update({ opened_at: new Date().toISOString() })
      .eq("email_key", entry.email_key)
      .is("opened_at", null);
    // Never a reason to keep a student out of a book that is open for them.
    if (error) console.error("[books] a first visit was not written down:", error);
  }
  return true;
}

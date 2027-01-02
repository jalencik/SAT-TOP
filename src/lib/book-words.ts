import "server-only";
import { cache } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// THE WORDS AND THE STORY OF A CHAPTER OF WORDS (the SAT TOP Vocabook).
//
// Read apart from the chapters' own columns (book-questions.ts) on purpose:
// the two columns come with a migration that is run by hand, and until it has
// run, asking for them is an error. Every other book must keep opening then,
// so here a missing column simply means "no book of words yet".
//
// Only the pages behind the door import this file, after enterBooks.

export type BookWord = {
  n: number;
  word: string;
  pos: string;
  /** The Uzbek meaning, in a few words. */
  uz: string;
  /** What it means, said in Uzbek. */
  meaning: string;
  example: string;
  synonym: string;
  antonym: string;
};

/** A piece of a paragraph: text, or a word of the chapter with its number. */
export type StoryPiece = string | [string, number];

export type WordChapter = { words: BookWord[]; story: StoryPiece[][] };

// 42703 is "no such column": the migration has not run yet.
function columnsMissing(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/** The words of every chapter of a book, by chapter id. Empty for a book of questions. */
export const readWordChapters = cache(async function readWordChapters(
  bookId: string
): Promise<Map<string, WordChapter>> {
  const { data, error } = await createServerSupabaseClient()
    .from("book_chapters")
    .select("id, words, story")
    .eq("book_id", bookId);
  if (columnsMissing(error)) return new Map();
  if (error) throw error;
  return new Map(
    (data as { id: string; words: BookWord[]; story: StoryPiece[][] }[])
      .filter((row) => row.words.length > 0)
      .map((row) => [row.id, { words: row.words, story: row.story }])
  );
});

/** The story a book's own question is asked about, as plain paragraphs, or null. */
export async function storyOfOwnQuestion(ownId: string): Promise<string[] | null> {
  const { data, error } = await createServerSupabaseClient()
    .from("book_questions")
    .select("chapter:book_chapters!inner(story)")
    .eq("own_id", ownId)
    .maybeSingle();
  if (columnsMissing(error)) return null;
  if (error) throw error;
  const story = (data as { chapter: { story: StoryPiece[][] } } | null)?.chapter.story ?? [];
  return story.length > 0 ? story.map(storyParagraphText) : null;
}

export function storyParagraphText(paragraph: StoryPiece[]): string {
  return paragraph.map((piece) => (typeof piece === "string" ? piece : piece[0])).join("");
}

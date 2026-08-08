"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { lookupWord, type DictionaryEntry } from "@/lib/dictionary";
import { suggestSpelling } from "@/lib/datamuse";

const VOCAB_PATHS = [
  "/app/vocabulary",
  "/app/vocabulary/bank",
  "/app/vocabulary/flashcards",
  "/app/vocabulary/activate",
  "/app/vocabulary/my-words",
] as const;

function revalidateVocabPaths(): void {
  for (const path of VOCAB_PATHS) revalidatePath(path);
}

export type VocabularyWord = {
  id: string;
  word: string;
  definition: string;
  example: string | null;
  imageUrl: string | null;
};

export type Rating = "hard" | "medium" | "easy";

export type PracticeCard = VocabularyWord & {
  rating: Rating | null;
  nextReviewAt: string;
};

type WordRow = {
  id: string;
  word: string;
  definition: string;
  example: string | null;
  image_url: string | null;
};

function mapWordRow(row: WordRow): VocabularyWord {
  return {
    id: row.id,
    word: row.word,
    definition: row.definition,
    example: row.example,
    imageUrl: row.image_url,
  };
}

// A word is "the same" as one already saved if it matches case-insensitively -
// a student adding "Ubiquitous" after already saving "ubiquitous" should get
// their existing card back, not a second one that silently splits its
// practice history in two.
async function findActiveWordId(userId: string, word: string): Promise<string | null> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("vocabulary_words")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active")
    .ilike("word", word)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

export type InsertOutcome = "added" | "duplicate";

// The vocabulary_progress row that puts a word into the practice queue is
// created by the `vocabulary_words_after_insert` trigger
// (supabase/migrations/20260805150000_create_vocabulary_tables.sql), not here.
// Do not add a second insert for it: vocabulary_progress.word_id is a primary
// key, so writing it from the app as well fails with a duplicate key and takes
// the whole add down with it.
async function insertWord(
  userId: string,
  fields: { word: string; definition: string; example?: string | null }
): Promise<InsertOutcome> {
  const existingId = await findActiveWordId(userId, fields.word);
  if (existingId) return "duplicate";

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("vocabulary_words").insert({
    user_id: userId,
    word: fields.word,
    definition: fields.definition,
    example: fields.example ?? null,
  });
  if (error) throw error;

  revalidateVocabPaths();
  return "added";
}

// The question screen's collect-word control calls this instead of addWord -
// just the word, no definition yet. The student fills that in later from
// My Words via updateWord.
export async function quickAddWord(word: string): Promise<InsertOutcome | "empty"> {
  const trimmed = word.trim();
  if (!trimmed) return "empty";
  const userId = await getCurrentUserId();
  return insertWord(userId, { word: trimmed, definition: "" });
}

export async function addWord(formData: FormData): Promise<void> {
  const userId = await getCurrentUserId();
  const word = String(formData.get("word") ?? "").trim();
  const definition = String(formData.get("definition") ?? "").trim();
  const example = String(formData.get("example") ?? "").trim();

  if (!word || !definition) return;

  await insertWord(userId, { word, definition, example: example || null });
}

export type AddFromBankResult = { outcome: InsertOutcome };

// Bank's "Add to My Words" - the definition/example come from a Free
// Dictionary entry the student picked, not free text, so they're trusted
// as non-empty already.
export async function addWordFromBank(fields: {
  word: string;
  definition: string;
  example?: string | null;
}): Promise<AddFromBankResult> {
  const userId = await getCurrentUserId();
  const word = fields.word.trim();
  const definition = fields.definition.trim();
  if (!word || !definition) {
    throw new Error("A word and definition are required.");
  }

  const outcome = await insertWord(userId, {
    word,
    definition,
    example: fields.example?.trim() || null,
  });
  return { outcome };
}

export type BankResult =
  | { status: "empty" }
  | { status: "found"; entry: DictionaryEntry; alreadySaved: boolean }
  | { status: "not-found"; suggestions: string[] }
  | { status: "error" };

// Powers the Bank tab: look the word up in the Free Dictionary API, and if
// it isn't a real headword, ask Datamuse for spelling-corrected candidates
// instead of just saying "not found". Every branch is a value, never a
// throw - an API outage degrades to the "error" state, not a crash.
export async function searchDictionary(word: string): Promise<BankResult> {
  const trimmed = word.trim();
  if (!trimmed) return { status: "empty" };

  const lookup = await lookupWord(trimmed);
  if (lookup.status === "error") return { status: "error" };
  if (lookup.status === "not-found") {
    const suggestions = await suggestSpelling(trimmed);
    return { status: "not-found", suggestions };
  }

  const userId = await getCurrentUserId();
  const existingId = await findActiveWordId(userId, lookup.entry.word);
  return { status: "found", entry: lookup.entry, alreadySaved: Boolean(existingId) };
}

// The other half of quickAddWord: a word collected mid-practice arrives with a
// blank definition, and without this there was no way to ever fill it in.
export async function updateWord(formData: FormData): Promise<void> {
  const userId = await getCurrentUserId();
  const id = String(formData.get("id") ?? "");
  const word = String(formData.get("word") ?? "").trim();
  const definition = String(formData.get("definition") ?? "").trim();
  const example = String(formData.get("example") ?? "").trim();
  if (!id || !word) return;

  const supabase = createServerSupabaseClient();
  // Scoped to the signed-in student: an id from someone else's library
  // matches no row rather than editing their word.
  const { error } = await supabase
    .from("vocabulary_words")
    .update({ word, definition, example: example || null })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;

  revalidateVocabPaths();
}

export async function listWords(
  searchQuery?: string
): Promise<VocabularyWord[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("vocabulary_words")
    .select("id, word, definition, example, image_url")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (error) throw error;

  const words = (data as WordRow[]).map(mapWordRow);
  const needle = searchQuery?.trim().toLowerCase();
  if (!needle) return words;
  return words.filter(
    (w) =>
      w.word.toLowerCase().includes(needle) ||
      w.definition.toLowerCase().includes(needle)
  );
}

export async function countWords(): Promise<number> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { count, error } = await supabase
    .from("vocabulary_words")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw error;
  return count ?? 0;
}

type ProgressRow = {
  word_id: string;
  rating: Rating | null;
  next_review_at: string;
};

export async function getPracticeQueue(limit = 20): Promise<PracticeCard[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  const { data: progressRows, error: progressError } = await supabase
    .from("vocabulary_progress")
    .select("word_id, rating, next_review_at")
    .eq("user_id", userId)
    .lte("next_review_at", new Date().toISOString())
    .order("next_review_at", { ascending: true })
    .limit(limit);
  if (progressError) throw progressError;
  if (!progressRows || progressRows.length === 0) return [];

  const wordIds = (progressRows as ProgressRow[]).map((row) => row.word_id);
  const { data: wordRows, error: wordsError } = await supabase
    .from("vocabulary_words")
    .select("id, word, definition, example, image_url")
    .eq("user_id", userId)
    .eq("status", "active")
    .in("id", wordIds);
  if (wordsError) throw wordsError;

  const wordsById = new Map(
    (wordRows as WordRow[]).map((row) => [row.id, mapWordRow(row)])
  );

  return (progressRows as ProgressRow[])
    .map((row) => {
      const word = wordsById.get(row.word_id);
      // A word collected mid-question with no definition yet has nothing
      // honest to grade a written answer against - Activate would score it
      // near 0% no matter what the student typed. Skip it here; it still
      // shows up in My Words and Flashcards once a definition exists.
      if (!word || word.definition.trim() === "") return null;
      return { ...word, rating: row.rating, nextReviewAt: row.next_review_at };
    })
    .filter((card): card is PracticeCard => card !== null);
}

// Hard words come back sooner; a simple fixed-interval scheme rather than a
// full spaced-repetition algorithm - good enough for a personal word bank.
const RATING_DELAY_MS: Record<Rating, number> = {
  hard: 10 * 60 * 1000,
  medium: 24 * 60 * 60 * 1000,
  easy: 4 * 24 * 60 * 60 * 1000,
};

export async function rateWord(wordId: string, rating: Rating): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const nextReviewAt = new Date(Date.now() + RATING_DELAY_MS[rating]).toISOString();

  const { error } = await supabase
    .from("vocabulary_progress")
    .update({
      rating,
      next_review_at: nextReviewAt,
      updated_at: new Date().toISOString(),
    })
    .eq("word_id", wordId)
    .eq("user_id", userId);
  if (error) throw error;

  revalidatePath("/app/vocabulary/activate");
}

export async function deleteWordForever(wordId: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("vocabulary_words")
    .delete()
    .eq("id", wordId)
    .eq("user_id", userId);
  if (error) throw error;

  revalidateVocabPaths();
}

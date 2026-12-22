import "server-only";
import { unstable_cache } from "next/cache";
import { getCurrentUserId } from "@/lib/current-user";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// TODAY'S WORDS: five a day for the Word bank, the same five for everybody.
//
// They come out of the bank's own Words in Context questions: the single words
// that stand there as answers, right or wrong, in the medium and the hard ones.
// So they are words this test really asks about, and nobody has to write or
// look after a list. Only the words leave this file, never the question they
// stood in.

const PER_DAY = 5;

export type DailyWord = { word: string; saved: boolean };

type Choices = { html?: string | null }[] | null;

// "dictated" and "dictating" are left out, because a dictionary explains them
// with "past tense of dictate". So are short words: at four or five letters
// they are ones a student knows.
export function wordsIn(questions: { choices: Choices }[]): string[] {
  const found = new Set<string>();
  for (const { choices } of questions) {
    for (const choice of choices ?? []) {
      const word = (choice.html ?? "").replace(/<[^>]*>/g, "").trim().toLowerCase();
      if (/^[a-z]{6,}$/.test(word) && !/(?:ed|ing|s)$/.test(word)) found.add(word);
    }
  }
  return [...found];
}

// The pool in an order that looks shuffled and is the same on every server and
// every visit, cut into days. When all of it has been shown, it starts again.
export function wordsForDay(pool: string[], day: number): string[] {
  if (pool.length <= PER_DAY) return pool;
  const mixed = pool.map((word) => [shuffleKey(word), word] as const).sort(([a, x], [b, y]) => a - b || (x < y ? -1 : 1));
  const start = (day * PER_DAY) % mixed.length;
  return Array.from({ length: PER_DAY }, (_, i) => mixed[(start + i) % mixed.length][1]);
}

function shuffleKey(word: string): number {
  let h = 2166136261;
  for (const letter of word) h = Math.imul(h ^ letter.charCodeAt(0), 16777619) >>> 0;
  return h;
}

// Midnight in Tashkent, where the students are.
export const tashkentDay = (now: number) => Math.floor((now + 5 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000));

// Read once a day: the bank changes a few times a year. A failed read throws,
// so that nothing empty is kept until tomorrow.
const readPool = unstable_cache(
  async () => {
    const { data, error } = await createServerSupabaseClient()
      .from("questions")
      .select("choices")
      .eq("skill", "Words in Context")
      .in("difficulty", ["M", "H"])
      .order("id")
      .limit(1000);
    if (error) throw error;
    return wordsIn(data as { choices: Choices }[]);
  },
  ["words-in-context-pool"],
  { revalidate: 24 * 60 * 60 }
);

// Never throws. The Word bank is a dictionary first, and it works without this.
export async function getDailyWords(): Promise<DailyWord[]> {
  try {
    const userId = await getCurrentUserId();
    const words = wordsForDay(await readPool(), tashkentDay(Date.now()));
    if (words.length === 0) return [];
    const { data, error } = await createServerSupabaseClient()
      .from("vocabulary_words")
      .select("word")
      .eq("user_id", userId)
      .eq("status", "active")
      // A student may have saved "Mitigate". The words are plain letters, so
      // there is nothing in them that would need escaping here.
      .or(words.map((word) => `word.ilike.${word}`).join(","));
    if (error) throw error;
    const mine = new Set((data as { word: string }[]).map((row) => row.word.toLowerCase()));
    return words.map((word) => ({ word, saved: mine.has(word) }));
  } catch (error) {
    console.error("[daily-words] today's words could not be read:", error);
    return [];
  }
}

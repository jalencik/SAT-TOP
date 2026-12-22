// Datamuse (https://api.datamuse.com) - no key, no cost. Used for one thing:
// "did you mean" suggestions when the Free Dictionary API can't find a word,
// via its sp= (sounds/spelled-like) query. Never throws - an empty list just
// means the Bank falls back to "add it yourself" instead of a suggestion.

const API_BASE = "https://api.datamuse.com/words";
// 2 seconds, not 6, because this lookup is never alone.
//
// It runs only after the dictionary has already said "not found", and that
// call carries its own 4-second ceiling (src/lib/dictionary.ts). The two are
// awaited one after the other, so their ceilings ADD: a student who mistyped a
// word - which is the only path that reaches this at all - could sit for ten
// seconds watching a spinner before being told their spelling looks wrong.
//
// What this call produces is a list of "did you mean" suggestions. They are
// helpful and they are optional; the refusal is correct with or without them.
// Trading a slower, more helpful failure for a faster one is the right way
// round when the student is mid-question and mistyped a word.
const TIMEOUT_MS = 2000;

type DatamuseWord = { word?: string };

export async function suggestSpelling(word: string, max = 5): Promise<string[]> {
  const near = await spelledLike(word, max);
  return (near ?? []).filter((w) => w.toLowerCase() !== word.trim().toLowerCase());
}

// The words to offer instead, for a word that nobody spells this way. Empty when
// the word is known, and empty when Datamuse did not answer: not knowing is no
// reason to doubt a student's spelling.
export async function correctionsFor(word: string): Promise<string[]> {
  const near = await spelledLike(word, 5);
  if (!near || near.some((w) => w.toLowerCase() === word.trim().toLowerCase())) return [];
  return near.slice(0, 3);
}

// Null when there was no answer.
async function spelledLike(word: string, max: number): Promise<string[] | null> {
  const trimmed = word.trim();
  if (!trimmed) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = `${API_BASE}?sp=${encodeURIComponent(trimmed)}&max=${max}`;
    const res = await fetch(url, { signal: controller.signal, next: { revalidate: 3600 } });
    if (!res.ok) return null;

    const data = (await res.json()) as DatamuseWord[];
    if (!Array.isArray(data)) return null;

    return data.map((d) => d.word).filter((w): w is string => Boolean(w));
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

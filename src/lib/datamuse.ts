// Datamuse (https://api.datamuse.com) - no key, no cost. Used for one thing:
// "did you mean" suggestions when the Free Dictionary API can't find a word,
// via its sp= (sounds/spelled-like) query. Never throws - an empty list just
// means the Bank falls back to "add it yourself" instead of a suggestion.

const API_BASE = "https://api.datamuse.com/words";
const TIMEOUT_MS = 6000;

type DatamuseWord = { word?: string };

export async function suggestSpelling(word: string, max = 5): Promise<string[]> {
  const trimmed = word.trim();
  if (!trimmed) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = `${API_BASE}?sp=${encodeURIComponent(trimmed)}&max=${max}`;
    const res = await fetch(url, { signal: controller.signal, next: { revalidate: 3600 } });
    if (!res.ok) return [];

    const data = (await res.json()) as DatamuseWord[];
    if (!Array.isArray(data)) return [];

    return data
      .map((d) => d.word)
      .filter((w): w is string => Boolean(w && w.toLowerCase() !== trimmed.toLowerCase()));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

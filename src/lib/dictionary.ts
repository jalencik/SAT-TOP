// Free Dictionary API client (https://dictionaryapi.dev) - no key, no cost,
// matches the $0 AI ceiling this repo already holds for ai-budget.ts. Every
// path here is a typed result, never a throw: a slow-mobile student on a
// bad connection should see "couldn't reach the dictionary", not a crash.

export type DictionaryDefinition = {
  partOfSpeech: string;
  definition: string;
  example: string | null;
};

export type DictionaryEntry = {
  word: string;
  phonetic: string | null;
  definitions: DictionaryDefinition[];
};

export type DictionaryLookupResult =
  | { status: "found"; entry: DictionaryEntry }
  | { status: "not-found" }
  | { status: "error" };

const API_BASE = "https://api.dictionaryapi.dev/api/v2/entries/en";
// This fetch runs on the server, not on the student's phone, so the slow-3G
// allowance the old 6000 was sized for does not belong here - the student's
// own link is a separate cost stacked on top of whatever we wait. When
// dictionaryapi.dev hangs (it is a free third-party service and it does),
// every second of this is spinner the student watches before the "add it
// yourself" fallback can appear, so keep the ceiling tight.
const TIMEOUT_MS = 4000;

type ApiPhonetic = { text?: string };
type ApiDefinition = { definition?: string; example?: string };
type ApiMeaning = { partOfSpeech?: string; definitions?: ApiDefinition[] };
type ApiEntry = {
  word?: string;
  phonetic?: string;
  phonetics?: ApiPhonetic[];
  meanings?: ApiMeaning[];
};

function parseEntry(raw: ApiEntry[], fallbackWord: string): DictionaryEntry | null {
  const first = raw[0];
  if (!first) return null;

  const phonetic = first.phonetic ?? first.phonetics?.find((p) => p.text)?.text ?? null;

  const definitions: DictionaryDefinition[] = [];
  for (const meaning of first.meanings ?? []) {
    const partOfSpeech = meaning.partOfSpeech ?? "";
    for (const def of meaning.definitions ?? []) {
      if (!def.definition) continue;
      definitions.push({
        partOfSpeech,
        definition: def.definition,
        example: def.example ?? null,
      });
    }
  }
  if (definitions.length === 0) return null;

  return {
    word: first.word ?? fallbackWord,
    phonetic,
    definitions,
  };
}

export async function lookupWord(word: string): Promise<DictionaryLookupResult> {
  const trimmed = word.trim();
  if (!trimmed) return { status: "not-found" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE}/${encodeURIComponent(trimmed)}`, {
      signal: controller.signal,
      // Dictionary entries for a real word don't change day to day.
      next: { revalidate: 3600 },
    });

    if (res.status === 404) return { status: "not-found" };
    if (!res.ok) return { status: "error" };

    const data = (await res.json()) as ApiEntry[];
    if (!Array.isArray(data)) return { status: "error" };

    const entry = parseEntry(data, trimmed);
    if (!entry) return { status: "not-found" };
    return { status: "found", entry };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timeout);
  }
}

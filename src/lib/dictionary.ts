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

import { createServerSupabaseClient } from "@/lib/supabase/server";

const API_BASE = "https://api.dictionaryapi.dev/api/v2/entries/en";
// This fetch runs on the server, not on the student's phone, so the slow-3G
// allowance the old 6000 was sized for does not belong here - the student's
// own link is a separate cost stacked on top of whatever we wait. When
// dictionaryapi.dev hangs (it is a free third-party service and it does),
// every second of this is spinner the student watches before the "add it
// yourself" fallback can appear, so keep the ceiling tight.
// MEASURED, not guessed. Four consecutive lookups against the live API on
// 2026-09-06:
//
//   ephemeral   HTTP 200   0.57s
//   hi          HTTP 200  20.21s
//   ubiquitous  HTTP 200  20.31s
//   candid      HTTP 522  20.26s     (Cloudflare: upstream timed out)
//
// At 4000 this failed three of those four, and the owner saw exactly that on
// production: "the dictionary service is not responding" for the word "Hi".
//
// 12s is a deliberate compromise and not a comfortable one. It is long for a
// spinner. It is short of the ~20s the slow responses actually take, so some
// first lookups still fall through to "add it yourself" - which is the right
// place for them to land. What makes it acceptable is the cache below: a word
// pays this at most ONCE, ever, for every student who will ever look it up.
// Waiting the full 20s would not help either, since 522 means no amount of
// waiting was going to produce an answer.
const TIMEOUT_MS = 12_000;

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

// The cache, keyed by the lowercased word. See
// supabase/migrations/20260906270000_cache_dictionary_lookups.sql for why it
// exists. Both halves fail SOFT: a cache that cannot be read must never stop a
// student looking a word up, and a cache that cannot be written must never
// throw away an answer we already have in hand.
async function readCachedEntry(
  key: string
): Promise<{ hit: false } | { hit: true; entry: DictionaryEntry | null }> {
  try {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from("dictionary_entries")
      .select("entry")
      .eq("word", key)
      .maybeSingle();
    if (error || !data) return { hit: false };
    // A row with a null entry is a REMEMBERED MISS, not an empty cache. That
    // distinction is the whole reason misses are stored: it answers instantly
    // instead of paying the 20-second failure again.
    return { hit: true, entry: (data.entry as DictionaryEntry | null) ?? null };
  } catch {
    return { hit: false };
  }
}

async function writeCachedEntry(key: string, entry: DictionaryEntry | null): Promise<void> {
  try {
    const supabase = createServerSupabaseClient();
    await supabase
      .from("dictionary_entries")
      .upsert({ word: key, entry, fetched_at: new Date().toISOString() }, { onConflict: "word" });
  } catch {
    // Nothing to do and nothing to tell the student: they already have their
    // answer. The only cost is that the next person pays for it too.
  }
}

export async function lookupWord(word: string): Promise<DictionaryLookupResult> {
  const trimmed = word.trim();
  if (!trimmed) return { status: "not-found" };

  // Ask ourselves before asking a third party that takes 20 seconds to answer.
  const key = trimmed.toLowerCase();
  const cached = await readCachedEntry(key);
  if (cached.hit) {
    return cached.entry ? { status: "found", entry: cached.entry } : { status: "not-found" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE}/${encodeURIComponent(trimmed)}`, {
      signal: controller.signal,
      // Dictionary entries for a real word don't change day to day.
      next: { revalidate: 3600 },
    });

    // A definite "no such word" is worth remembering. A 5xx or a timeout is
    // NOT - that is the service having a bad minute, and caching it would
    // teach the app a lie about a word that exists.
    if (res.status === 404) {
      await writeCachedEntry(key, null);
      return { status: "not-found" };
    }
    if (!res.ok) return { status: "error" };

    const data = (await res.json()) as ApiEntry[];
    if (!Array.isArray(data)) return { status: "error" };

    const entry = parseEntry(data, trimmed);
    if (!entry) {
      await writeCachedEntry(key, null);
      return { status: "not-found" };
    }
    await writeCachedEntry(key, entry);
    return { status: "found", entry };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timeout);
  }
}

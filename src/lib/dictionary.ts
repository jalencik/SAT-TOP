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

import { SITE_URL } from "@/lib/site-url";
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

// WIKTIONARY IS NOW THE PRIMARY SOURCE, and the numbers above are why.
//
// Re-measured on 2026-09-07, the same four words plus three more, against the
// live api.dictionaryapi.dev:
//
//   ephemeral     HTTP 200      998ms   (edge-cached - the one fast case)
//   hi            HTTP 200   19,676ms
//   ubiquitous    HTTP 200   19,666ms
//   candid        HTTP 522   19,945ms
//   serendipity   HTTP 200   19,875ms
//   zzzznotaword  HTTP 522   19,666ms   <- a nonsense word, and NOT a 404
//   ameliorate    HTTP 522   19,870ms
//
// Every one of those except the edge-cached word blows through the 12s ceiling
// above. That is why dictionary_entries held ZERO rows: nothing ever
// succeeded, so nothing was ever cached, so the next student paid the same
// timeout again. This is the "dictionary is not working" the owner reported,
// and no timeout value fixes it - 522 is Cloudflare saying the origin never
// answered at all.
//
// It is also broken for correctness, not just speed: a nonsense word came back
// 522 rather than 404, so this service cannot be trusted to say "no such word".
//
// The same nine words against Wikimedia's official Wiktionary REST API:
// 8 resolved, 1 correct 404, 0 failures, slowest 2,222ms, most under 700ms.
//
// So the order is Wiktionary first, dictionaryapi.dev second. This is an
// official Wikimedia REST endpoint, documented and rate-limited by them - not
// scraping, and no key or account. dictionaryapi.dev is kept as a fallback
// rather than deleted because its entries carry example sentences and
// phonetics, which are genuinely better for vocabulary study on the days it
// is healthy.
const WIKTIONARY_BASE = "https://en.wiktionary.org/api/rest_v1/page/definition";

// Short, because this one answers in well under a second when it is healthy
// and the student is watching a spinner.
const WIKTIONARY_TIMEOUT_MS = 6_000;

// Wikimedia asks every client to identify itself. A generic agent is the one
// thing that gets an IP throttled.
const WIKTIONARY_UA = `SATTOP/1.0 (${SITE_URL}; student vocabulary lookup)`;

// A phone is not the place for forty senses of "set".
const MAX_DEFINITIONS = 12;

// HOW LONG A REMEMBERED MISS LASTS.
//
// A row with a null entry means "we asked, and this word does not exist". That
// is worth remembering - it answers instantly instead of paying a lookup - but
// it must not be permanent. Wiktionary gains entries, and a word missed during
// an outage would otherwise be wrong for ever. Thirty days is long enough that
// no student pays for the same miss twice in a term, and short enough that the
// answer is never stale for a year.
export const NEGATIVE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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

// Wiktionary returns each definition as a fragment of MediaWiki's rendered
// HTML - wiki links, transclusion spans, editor comments and maintenance
// notices, all inline. The student gets plain text, so every tag is unwrapped
// rather than rendered. Nothing here ever reaches the DOM as HTML.
export function stripWikiMarkup(html: string): string {
  return html
    // Editor notes, with their contents - "<!--whereas silence would count-->"
    // sits inside real definitions and is not for a student to read.
    .replace(/<!--[\s\S]*?-->/g, "")
    // <style> and <script>, WITH their contents. Unwrapping these the way
    // every other tag is unwrapped leaves the CSS behind as prose: "abate"
    // came back as "To lessen (something) in force or intensity; to moderate.
    // .mw-parser-output .defdate{font-size:smaller}" - shown on the card,
    // saved as the student's own definition, and read aloud by a screen
    // reader. MediaWiki inlines a deduplicated stylesheet into rendered
    // fragments, so this is the common case, not an exotic one.
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    // Unwrap every tag, keeping the words between them.
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&#8209;/g, "‑")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    // Ampersand last, so "&amp;lt;" cannot become "<".
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

type WiktionarySense = { definition?: string; examples?: string[] };
type WiktionaryBlock = { partOfSpeech?: string; language?: string; definitions?: WiktionarySense[] };

// Wiktionary's own housekeeping, rendered inline as if it were a sense. "(Can
// we verify this sense?)" is not a definition and must never be shown as one.
function isMaintenanceNote(text: string): boolean {
  return /^\(?\s*(can we verify|rfv|requests? for verification|this (sense|entry) )/i.test(text);
}

// The endpoint keys its blocks by language code and returns EVERY language
// that spells the word this way - /laconic carries both "en" and "ro". Only
// English is ours to show.
export function parseWiktionary(raw: unknown, fallbackWord: string): DictionaryEntry | null {
  const blocks = (raw as { en?: WiktionaryBlock[] } | null)?.en;
  if (!Array.isArray(blocks)) return null;

  const definitions: DictionaryDefinition[] = [];
  // The same sense arrives twice when two blocks carry it - "abate" returned
  // "To lessen (something) in force or intensity; to moderate." from two of
  // them, and the card showed it twice.
  const seen = new Set<string>();
  for (const block of blocks) {
    // TRANSLINGUAL IS NOT ENGLISH. The endpoint keys its blocks by language
    // CODE, so everything spelled this way in the English Wiktionary arrives
    // under "en" - including Translingual symbols. "arc" led with
    // "ISO 639-2 & ISO 639-3 language code for Aramaic", which is what a
    // student then collected into their library as the meaning of the word.
    //
    // An unlabelled block is kept: the field is not guaranteed, and dropping
    // it would empty entries rather than fix them.
    if (block.language && block.language !== "English") continue;
    const partOfSpeech = block.partOfSpeech ?? "";
    for (const sense of block.definitions ?? []) {
      if (definitions.length >= MAX_DEFINITIONS) break;
      const definition = stripWikiMarkup(sense.definition ?? "");
      if (!definition || isMaintenanceNote(definition)) continue;
      if (seen.has(definition)) continue;
      seen.add(definition);
      const example = sense.examples?.map(stripWikiMarkup).find(Boolean) ?? null;
      definitions.push({ partOfSpeech, definition, example });
    }
  }
  if (definitions.length === 0) return null;

  // No phonetic: this endpoint does not carry one. Null is honest; inventing a
  // transcription would be worse than omitting it.
  return { word: fallbackWord, phonetic: null, definitions };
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
      .select("entry, fetched_at")
      .eq("word", key)
      .maybeSingle();
    if (error || !data) return { hit: false };
    // A row with a null entry is a REMEMBERED MISS, not an empty cache. That
    // distinction is the whole reason misses are stored: it answers instantly
    // instead of paying the 20-second failure again.
    const entry = (data.entry as DictionaryEntry | null) ?? null;
    if (entry === null) {
      // ...but a miss expires. Wiktionary gains entries, and a word that was
      // missed during an outage would otherwise be wrong for ever. An expired
      // miss is reported as a cache MISS so the word is looked up again.
      const age = Date.now() - Date.parse(data.fetched_at as string);
      if (!Number.isFinite(age) || age > NEGATIVE_CACHE_TTL_MS) return { hit: false };
    }
    return { hit: true, entry };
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

// One provider attempt. "gone" is the ONLY authoritative not-found: it means
// the service answered, and answered that the word does not exist. Everything
// else - a timeout, a 5xx, an unparseable body - is "failed", which must never
// be remembered as a missing word.
type ProviderOutcome =
  | { kind: "entry"; entry: DictionaryEntry }
  | { kind: "gone" }
  | { kind: "failed" };

// THE SPELLINGS WE ASK FOR, in order. Wiktionary is case-sensitive per page
// title and does not redirect one casing to another. MEASURED against the live
// endpoint on 2026-09-08, with the User-Agent above:
//
//   /orwellian     404  0.80s      /Orwellian     200  0.59s
//   /kafkaesque    404  0.85s      /Kafkaesque    200  0.66s
//   /mccarthyism   404  0.79s      /McCarthyism   200  0.73s
//   /ubiquitous    200  -          /Ubiquitous    404  -
//   /zzzznotaword  404  1.15s      /Zzzznotaword  404  0.93s
//
// So the lowercased word - which is what we must ask for, because the shared
// cache is keyed by it - cannot on its own decide that a word does not exist.
// Words named after people ("Orwellian", "Kafkaesque", "Machiavellian") only
// exist under the capital, and a 404 here is written into the SHARED cache as
// "no such word" for thirty days: one student, one lookup, and the word is
// gone for everyone on the platform until October.
//
// ALL-CAPS is deliberately NOT in this list, and does not need to be:
// lookupWord lowercases before it gets here, so a student with caps lock on
// arrives as "orwellian" and is served by the capitalised retry like everyone
// else. Asking Wiktionary for /ORWELLIAN itself buys nothing - it 404s, as do
// /MCCARTHYISM and /ZZZZNOTAWORD - and would make every genuine miss slower.
//
// WHAT THIS STILL DOES NOT FIX, stated plainly because the table above could
// be read as promising it. Capitalising the first letter cannot produce an
// INTERNAL capital, so a headword like "McCarthyism" is only found when the
// student happens to type it with that capital themselves: "mccarthyism"
// yields "Mccarthyism", which 404s like the lowercase form, and the miss is
// still cached. Verified against the live API on 2026-09-08 - "orwellian",
// "kafkaesque", "newtonian" and "machiavellian" all resolve, "mccarthyism"
// does not. There is no casing rule that would; closing it properly needs a
// search call, which would cost a third request on every genuine miss, and
// that trade is not worth making for the handful of SAT words shaped this way.
function wiktionaryTitles(word: string): string[] {
  const capitalised = word.charAt(0).toUpperCase() + word.slice(1);
  // A word already spelled this way must not be requested twice.
  return capitalised === word ? [word] : [word, capitalised];
}

// Exported for tests/dictionary-case.test.ts only - nothing else calls it
// directly. The alternative was to test through lookupWord, which needs a
// database for the cache, and this behaviour has nothing to do with the cache.
export async function lookupWiktionary(word: string): Promise<ProviderOutcome> {
  const titles = wiktionaryTitles(word);
  for (let i = 0; i < titles.length; i++) {
    // Only the last spelling's 404 can be believed - see below.
    const lastTitle = i === titles.length - 1;
    try {
      const res = await fetch(`${WIKTIONARY_BASE}/${encodeURIComponent(titles[i])}`, {
        headers: { "User-Agent": WIKTIONARY_UA, Accept: "application/json" },
        signal: AbortSignal.timeout(WIKTIONARY_TIMEOUT_MS),
        next: { revalidate: 3600 },
      });
      // A 404 says "there is no page with this exact title", which is not the
      // same as "there is no such word". Ask for the next spelling instead.
      // This costs a second request ONLY on a 404 - a word that was found, or
      // a provider that is broken, still costs exactly one.
      if (res.status === 404 && !lastTitle) continue;
      // Every spelling missing. NOW the service has really said the word does
      // not exist, and this is the one answer lookupWord may remember.
      if (res.status === 404) return { kind: "gone" };
      if (!res.ok) return { kind: "failed" };
      const entry = parseWiktionary(await res.json(), word);
      // A 200 we could not read is the provider's problem, not proof the word
      // is missing - so "failed", never an authoritative not-found. It is not
      // retried either: a 200 IS an answer, just one we cannot use. (Real
      // case: /nasa answers 200 with a Basque entry and no English one, so
      // "NASA" reaches the student as "dictionary unavailable" rather than as
      // a definition. Wrong-ish, but never written into the cache.)
      return entry ? { kind: "entry", entry } : { kind: "failed" };
    } catch {
      return { kind: "failed" };
    }
  }
  // Unreachable: wiktionaryTitles never returns an empty list, so the last
  // pass through the loop always returns. TypeScript cannot see that, and a
  // wrong guess here must be the harmless one - "failed" is never cached.
  return { kind: "failed" };
}

async function lookupFreeDictionary(word: string): Promise<ProviderOutcome> {
  try {
    const res = await fetch(`${API_BASE}/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: 3600 },
    });
    // Deliberately NOT treated as authoritative. Measured on 2026-09-07, this
    // service returned 522 for a nonsense word rather than 404, so its
    // not-found signal cannot be trusted to write a miss into the cache. Only
    // Wiktionary's 404 does that.
    if (!res.ok) return { kind: "failed" };
    const data = (await res.json()) as ApiEntry[];
    if (!Array.isArray(data)) return { kind: "failed" };
    const entry = parseEntry(data, word);
    return entry ? { kind: "entry", entry } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

export async function lookupWord(word: string): Promise<DictionaryLookupResult> {
  const trimmed = word.trim();
  if (!trimmed) return { status: "not-found" };

  // Ask ourselves before asking anyone else. A cached word never touches the
  // network, which is the whole point of the cache on a slow mobile link.
  const key = trimmed.toLowerCase();
  const cached = await readCachedEntry(key);
  if (cached.hit) {
    return cached.entry ? { status: "found", entry: cached.entry } : { status: "not-found" };
  }

  // THE NORMALISED KEY, not the raw text, and this one matters more than it
  // looks. Wiktionary is case-sensitive:
  //     GET /page/definition/ubiquitous  -> 200
  //     GET /page/definition/Ubiquitous  -> 404
  // A phone keyboard auto-capitalises the first letter of a text field by
  // default, so a student typing "Ubiquitous" got a 404 - which this module
  // treats as authoritative and writes as a remembered MISS under the
  // LOWERCASED key. One student, one capital letter, and every student on the
  // platform is told "ubiquitous" is not a real word for the next 30 days.
  //
  // Looking up what the cache is keyed by is the invariant: the thing we ask
  // about and the thing we remember the answer under must be the same string.
  //
  // Normalising is only half of it, though, and the other half cost us the
  // same way round. Some words exist ONLY under the capital - /orwellian is
  // 404 and /Orwellian is 200 - so lowercasing turned "Orwellian" into a
  // remembered miss for every student instead. lookupWiktionary now asks for
  // the capitalised spelling too before it will call anything missing; what it
  // asks for changes, what we remember it under does not.
  const primary = await lookupWiktionary(key);
  if (primary.kind === "entry") {
    await writeCachedEntry(key, primary.entry);
    return { status: "found", entry: primary.entry };
  }
  if (primary.kind === "gone") {
    // The one authoritative not-found in this file. It expires - see
    // NEGATIVE_CACHE_TTL_MS.
    await writeCachedEntry(key, null);
    return { status: "not-found" };
  }

  // Wiktionary itself was unreachable. Try the older service, which is slow
  // and often down but carries examples and phonetics when it works.
  const secondary = await lookupFreeDictionary(key);
  if (secondary.kind === "entry") {
    await writeCachedEntry(key, secondary.entry);
    return { status: "found", entry: secondary.entry };
  }

  // Both providers failed. Nothing is written: the student is told the service
  // is unavailable and keeps the ability to type the meaning themselves, and
  // the next lookup of this word starts clean rather than inheriting a lie.
  return { status: "error" };
}

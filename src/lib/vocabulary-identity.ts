// When are two vocabulary words the same word?
//
// This lives on its own, with no imports, for one reason: src/lib/vocabulary.ts
// is a "use server" module, so the test runner cannot import it
// (--conditions=react-server strips React.createContext, and a server action
// module is a public endpoint besides). Everything in that file can only be
// asserted by reading its source text. The rule below is the part that has to
// be actually RUN against real inputs, so it is here instead - the same reason
// src/lib/mock-liveness.ts exists.
//
// The answer has to agree with the database, because the database is the one
// that now enforces it: the partial unique index added in
// supabase/migrations/20260906230000_one_active_vocabulary_word_per_student.sql
// is on (user_id, lower(word)) where status = 'active'. So "same word" here
// means exactly what lower(word) means there, applied to the trimmed string
// that insertWord stores.

/**
 * True when two words would collide under the database's unique index.
 *
 * Case-insensitive and trimmed, matching what insertWord stores and what
 * lower(word) compares. "Ubiquitous" and "ubiquitous " are one word.
 */
export function isSameWord(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Escapes a word for use as a PostgREST `ilike` pattern.
 *
 * ilike is a PATTERN match, not a comparison: `%` means "any run of
 * characters" and `_` means "any single character". Passing a student's raw
 * word straight in means a word containing either one silently matches rows
 * it is not - and before the unique index existed, matching two rows made
 * .maybeSingle() throw PGRST116 and locked that word out of their library for
 * good.
 *
 * This narrows the query; isSameWord decides. An escape that under-matches is
 * survivable (the insert then hits the unique index, which answers the same
 * "duplicate"); an unescaped pattern that over-matches is not, because it
 * would report a word as already saved when it is not.
 */
export function likePatternForWord(word: string): string {
  return word.replace(/([\\%_])/g, "\\$1");
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrams(text: string): string[] {
  const normalized = normalize(text);
  if (normalized.length < 2) return normalized ? [normalized] : [];
  const grams: string[] = [];
  for (let i = 0; i < normalized.length - 1; i++) {
    grams.push(normalized.slice(i, i + 2));
  }
  return grams;
}

// Dice's coefficient over character bigrams - a dependency-free way to
// score how close two pieces of text are, tolerant of typos and small
// rewordings without an NLP library or a network call.
export function similarityScore(a: string, b: string): number {
  const gramsA = bigrams(a);
  const gramsB = bigrams(b);
  if (gramsA.length === 0 || gramsB.length === 0) {
    return gramsA.length === gramsB.length ? 100 : 0;
  }

  const counts = new Map<string, number>();
  for (const gram of gramsA) counts.set(gram, (counts.get(gram) ?? 0) + 1);

  let matches = 0;
  for (const gram of gramsB) {
    const remaining = counts.get(gram) ?? 0;
    if (remaining > 0) {
      matches++;
      counts.set(gram, remaining - 1);
    }
  }

  const dice = (2 * matches) / (gramsA.length + gramsB.length);
  return Math.round(dice * 100);
}

export type SimilarityBand = "red" | "yellow" | "green";

export function similarityBand(score: number): SimilarityBand {
  if (score < 50) return "red";
  if (score <= 85) return "yellow";
  return "green";
}

// Only worth an AI call when the local score is genuinely ambiguous -
// outside this band the local check is reliable enough on its own
// (AGENT_BRIEF Part B). No AI call is wired up: no provider/key is
// configured in this repo and CLAUDE.md requires asking before adding a
// new dependency, so this is a hook for later, not a real call.
export function isAmbiguous(score: number): boolean {
  return score >= 40 && score <= 70;
}

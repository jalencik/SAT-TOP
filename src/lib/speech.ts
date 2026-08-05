// Firefox on Android has no speech engine at all - feature-detect before
// showing any speaker button.
export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

// Chrome silently stops speaking past ~250 characters in a single
// utterance, so text is split on sentence boundaries and folded into
// chunks safely under that limit.
const MAX_CHUNK_LENGTH = 200;

function splitIntoSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const sentences = trimmed.match(/[^.!?]+[.!?]*(\s+|$)/g);
  return (sentences ?? [trimmed]).map((s) => s.trim()).filter(Boolean);
}

function chunkText(text: string): string[] {
  const sentences = splitIntoSentences(text);
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > MAX_CHUNK_LENGTH && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
    // a single sentence longer than the limit still needs a hard split
    while (current.length > MAX_CHUNK_LENGTH) {
      chunks.push(current.slice(0, MAX_CHUNK_LENGTH));
      current = current.slice(MAX_CHUNK_LENGTH);
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// Queues one utterance per chunk - the browser plays consecutive speak()
// calls in order on its own, no manual onend chaining needed.
export function speak(text: string): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
  for (const chunk of chunkText(text)) {
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(chunk));
  }
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

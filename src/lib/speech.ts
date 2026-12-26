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

// THE VOICE (Dec 26, the owner: "we need to change the voices of the vocabulary
// pronounces"). Before this the device read the word in its own default
// voice and was never told the word was English, so a phone set to Uzbek or
// Russian could read "ubiquitous" with a Russian voice. Now every utterance
// says it is English and takes, first, Chrome's "Google UK English Female"
// (the owner chose it), then the most natural English voice the device has:
// the "Natural" voices of Edge and Windows, Google's own, Apple's, then any
// American English voice, then any English one.
const PREFERRED = [
  // The owner's pick (Dec 26). It is Chrome's own voice and needs the internet,
  // so other browsers never have it and fall through to the rules below.
  /^Google UK English Female$/i,
  /natural/i, // Microsoft "... Online (Natural)" voices in Edge and Windows 11
  /neural|premium|enhanced/i,
  /^Google US English$/i,
  /Samantha|Ava|Siri/i, // Apple
  /Google UK English/i,
];

let chosen: SpeechSynthesisVoice | null | undefined;

function englishVoice(): SpeechSynthesisVoice | null {
  if (chosen !== undefined) return chosen;
  const all = window.speechSynthesis.getVoices();
  // The list arrives late in Chrome; ask again next time rather than keep a miss.
  if (all.length === 0) return null;
  const english = all.filter((v) => /^en([-_]|$)/i.test(v.lang) && !failed.has(v.name));
  const american = english.filter((v) => /^en[-_]US$/i.test(v.lang));
  for (const rule of PREFERRED) {
    const hit = american.find((v) => rule.test(v.name)) ?? english.find((v) => rule.test(v.name));
    if (hit) return (chosen = hit);
  }
  return (chosen = american[0] ?? english[0] ?? null);
}

// An online voice can fail with no network. It is then set aside for the rest
// of the visit and the word is read again in the next best voice.
const failed = new Set<string>();

if (isSpeechSupported()) {
  // Voices can change while the page is open (a new one is installed, or
  // Chrome finishes loading its list); choose again next time.
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    chosen = undefined;
  });
}

// Queues one utterance per chunk - the browser plays consecutive speak()
// calls in order on its own, no manual onend chaining needed.
export function speak(text: string): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
  const voice = englishVoice();
  chunkText(text).forEach((chunk, i) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = voice?.lang ?? "en-US";
    if (voice) utterance.voice = voice;
    // A touch slower than the default, so a long word can be followed.
    utterance.rate = 0.92;
    if (voice && i === 0) {
      utterance.onerror = (event) => {
        if (event.error === "canceled" || event.error === "interrupted") return;
        failed.add(voice.name);
        chosen = undefined;
        speak(text);
      };
    }
    window.speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

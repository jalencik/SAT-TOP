"use client";

import { useSyncExternalStore } from "react";
import { isSpeechSupported, speak } from "@/lib/speech";
import { SpeakerIcon } from "@/components/app/icons";

const never = () => () => {};

// Reads a word out loud. Not there at all on a phone that has no voice, and not
// in the server's HTML either, because only the browser knows.
export function SpeakButton({ label, text }: { label: string; text: string }) {
  const supported = useSyncExternalStore(never, isSpeechSupported, () => false);
  if (!supported) return null;

  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        // A flashcard turns over wherever it is tapped, except here.
        e.stopPropagation();
        speak(text);
      }}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-blue hover:bg-lift"
    >
      <SpeakerIcon className="h-5 w-5" />
    </button>
  );
}

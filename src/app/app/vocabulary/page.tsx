import { redirect } from "next/navigation";

// /app/vocabulary itself is just the entry point - Vocab bank, Flashcards,
// Activate and My library live under it, wired up by ./layout.tsx's tab nav.
export default function VocabularyPage() {
  redirect("/app/vocabulary/bank");
}

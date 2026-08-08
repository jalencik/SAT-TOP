import { redirect } from "next/navigation";

// /app/vocabulary itself is just the entry point - Bank, Flashcards,
// Activate and My Words live under it, wired up by ./layout.tsx's tab nav.
export default function VocabularyPage() {
  redirect("/app/vocabulary/bank");
}

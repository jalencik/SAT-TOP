import Link from "next/link";

// Minimal public entry point. The full marketing landing page is Phase 4 -
// this just needs a way in for the first students (see AGENT_BRIEF Step 1).
export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="font-heading text-3xl text-text">SAT TOP</h1>
      <p className="max-w-sm text-text-2">
        Digital SAT practice, built on 3,290 questions with official
        explanations.
      </p>
      <Link
        href="/sign-in"
        className="flex h-11 min-w-44 items-center justify-center rounded-[2px] bg-blue-button px-6 font-medium text-text"
      >
        Sign in to practice
      </Link>
    </div>
  );
}

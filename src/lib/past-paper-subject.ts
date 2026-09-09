// The three paper-SAT subjects, and their names, in a file a CLIENT component
// can import.
//
// WHY THIS IS NOT IN past-papers.ts. That module talks to the database: it
// imports the service-role Supabase client, Clerk's server-side auth, and it
// defines server actions. src/lib/supabase/server.ts opens with
// `import "server-only"` for exactly that reason - so that importing it from a
// client component fails the build instead of quietly shipping a service-role
// key to the browser.
//
// PastPapersList is a client component, and it needs these labels. It had
// `import type { ... } from "@/lib/past-papers"`, which is safe because a type
// import is erased before any bundle is built. Adding a VALUE import from the
// same module - the label map - is not the same thing at all: it drags the
// whole server module in behind it. `tsc --noEmit` passes either way, because
// TypeScript does not model the server/client boundary; the guard is what
// caught it.
//
// So the labels live here, where there is nothing to leak, and past-papers.ts
// re-exports them so server code still has one place to look.

export type PastPaperSubject = "math" | "reading" | "writing";

export const PAST_PAPER_SUBJECT_LABEL: Record<PastPaperSubject, string> = {
  math: "Math",
  reading: "Reading",
  writing: "Writing",
};

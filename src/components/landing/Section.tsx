import type { ReactNode } from "react";

// THE FRAME OF EVERY SECTION OF THE LANDING PAGE: how wide it is, how much air
// is over and under it, and how its title looks. One place, so that no section
// can drift 8px away from the others again.
export function Section({ id, className = "", children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={`mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16 ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="max-w-2xl font-heading text-2xl leading-tight font-semibold text-balance text-text sm:text-4xl">
      {children}
    </h2>
  );
}

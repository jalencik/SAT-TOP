import type { ReactNode } from "react";
import { Footer } from "@/components/landing/Footer";
import { LandingNav } from "@/components/landing/LandingNav";

// THE LEGAL PAGES (/privacy, /terms, /dmca) ARE THIS ONE FRAME with their own
// words in it: the menu and the footer of the site, the title, and the numbered
// sections. On a computer the titles of the sections stand in a column of their
// own beside the text, so a long page can be looked through by its titles.
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-10 pb-12 sm:px-8 sm:pt-14 sm:pb-16">
        <h1 className="font-heading text-[1.75rem] leading-tight font-semibold text-balance text-text sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-text-2">Last updated: {updated}</p>
        <div className="mt-8 sm:mt-10">{children}</div>
      </main>
      <Footer />
    </div>
  );
}

// One numbered section. The links in its sentences are underlined, and their
// place to tap is 44px high: padding on words inside a line does not move the
// lines apart.
export function LegalSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      className="scroll-mt-16 border-t border-divider py-6 sm:py-8 lg:grid lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-x-12"
    >
      <h2 className="font-heading text-lg leading-snug font-semibold text-balance text-text sm:text-xl">{title}</h2>
      <div className="mt-3 max-w-[38em] space-y-3 leading-relaxed text-text-2 lg:mt-0 [&_a]:py-3 [&_a]:text-blue [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-3 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

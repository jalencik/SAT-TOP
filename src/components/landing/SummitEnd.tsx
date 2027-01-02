import type { ReactNode } from "react";
import { ClimbBanner } from "@/components/climb/ClimbBanner";

// THE END OF A PUBLIC PAGE: the mountain with the climber on the summit, and
// beside it the one thing to do next. The landing page, the page for parents and
// the Uzbek guides (/sat-mavzulari, /sat-imtihon-sanalari) all close on it.
export function SummitEnd({
  title,
  climber,
  flag,
  children,
  actions,
}: {
  title: string;
  /** Beside the climber, e.g. "You, test day". */
  climber: string;
  /** Beside the flag, e.g. "Your target score". */
  flag: string;
  /** One or two sentences under the title. */
  children: ReactNode;
  /** A StartLink, and a line of words beside it if there is a second way on. */
  actions: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden text-white">
      {/* The owner's summit at night: the climber on top with the flag. */}
      <ClimbBanner stage="summit" height={1} alive pose="cheer" />
      <p className="sr-only">
        {climber}: {flag}
      </p>
      <div className="mx-auto w-full max-w-6xl px-5 pt-12 pb-[calc(80vw-1rem)] sm:px-8 md:min-h-[36rem] md:pt-20 md:pb-16 lg:pt-24">
        <div className="max-w-[34rem]">
          <h2 className="font-heading text-[1.75rem] leading-tight font-semibold text-balance sm:text-[2.75rem]">{title}</h2>
          <p className="mt-4 max-w-[28rem] text-[1.0625rem] leading-relaxed text-pretty text-white/85 lg:text-lg">
            {children}
          </p>
          <div className="mt-6 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4 lg:mt-8">{actions}</div>
        </div>
      </div>
    </section>
  );
}

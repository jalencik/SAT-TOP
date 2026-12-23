import type { ReactNode } from "react";
import { Mountain } from "@/components/climb/Mountain";

// WHEN A PAGE IS NOT THERE, OR DID NOT LOAD: what happened, in plain words, and
// the ways on, in the sky over the mountain. The marker stands half way up: the
// climb goes on from where it was.
//
// "full" is for the two that replace the whole page, so they bring its <main>
// too; inside the app the frame around them has it already. min-h-dvh and not
// min-h-screen: 100vh is the screen of a phone with its address bar hidden, so
// the page would be a little too high and scroll into nothing.
export function OffPath({
  title,
  full = false,
  actions,
  note,
  children,
}: {
  title: ReactNode;
  full?: boolean;
  actions: ReactNode;
  note?: string;
  children: ReactNode;
}) {
  const Frame = full ? "main" : "div";
  return (
    <Frame
      className={`@container relative isolate flex w-full flex-1 flex-col overflow-hidden bg-sky text-sky-ink ${full ? "min-h-dvh" : "min-h-[38rem]"}`}
    >
      <Mountain climb={{ height: 0.5 }} />
      <div className="mx-auto w-full max-w-5xl px-5 pt-12 pb-[19rem] text-center @min-[46rem]:px-8 @min-[56rem]:pt-20 @min-[56rem]:text-left">
        <div className="mx-auto max-w-[26rem] @min-[56rem]:mx-0">
          <h1 className="font-heading text-[1.75rem] leading-tight font-semibold text-balance">{title}</h1>
          <div className="mt-3 space-y-2 text-[1.0625rem] leading-relaxed text-pretty text-sky-ink-2">{children}</div>
          <div className="mt-6 flex flex-col gap-2.5 @min-[30rem]:flex-row @min-[30rem]:flex-wrap @min-[30rem]:justify-center @min-[56rem]:justify-start">
            {actions}
          </div>
          {note && <p className="mt-4 text-sm text-sky-ink-2">{note}</p>}
        </div>
      </div>
    </Frame>
  );
}

/** The two looks of a way on: the yellow one first, the others beside it. */
export const WAY_ON =
  "flex min-h-12 items-center justify-center rounded-control bg-sun px-6 text-base font-semibold text-on-sun hover:brightness-105 disabled:cursor-wait";
export const OTHER_WAY =
  "flex min-h-12 items-center justify-center rounded-control bg-white px-6 text-base font-medium text-sky-ink hover:brightness-95";

import type { ReactNode } from "react";
import { Mountain, type Climb } from "@/components/climb/Mountain";

// WHAT A STUDENT JUST EARNED, ON THE MOUNTAIN: the top of the summary after a
// practice set and of the results of a mock. The marker stands as high as the
// result, and the flag is the most there was to get.
//
// The words stand over the mountain on a narrow screen and beside it on a wide
// one. On a short phone the mountain is smaller, or the numbers under it would
// start below the fold.
export function ResultHeader({
  title,
  line,
  value,
  note,
  climb,
  children,
}: {
  title: string;
  line?: string;
  // The result itself: "1120", "8 of 10".
  value?: string;
  note?: string;
  climb: Climb;
  // Something that has to be said right under the result.
  children?: ReactNode;
}) {
  return (
    <header className="@container relative isolate shrink-0 overflow-hidden bg-sky text-sky-ink">
      <Mountain climb={climb} className="[@media(max-height:46rem)]:h-[300px]" />
      <div className="mx-auto w-full max-w-5xl px-5 pt-8 text-center @max-[56rem]:pb-[18.5rem] @max-[56rem]:[@media(max-height:46rem)]:pt-6 @max-[56rem]:[@media(max-height:46rem)]:pb-[14.25rem] @min-[56rem]:min-h-[400px] @min-[106.25rem]:min-h-[23.53cqw] @min-[56rem]:px-8 @min-[56rem]:pt-14 @min-[56rem]:text-left">
        <h1 className="font-heading text-2xl font-semibold text-balance">{title}</h1>
        {line && <p className="mt-1 text-base text-pretty text-sky-ink-2 @min-[56rem]:max-w-md">{line}</p>}
        {/* THE RESULT STANDS ON A CARD (Dec 26, the owner: the result should be
            "inside an oval or some kind of geometric figure so that it won't
            become faint and be gone"). Navy words straight on the pale sky and
            the snow read as faint; on a white card with a soft edge they hold. */}
        {(value || note) && (
          <div className="animate-pop mt-5 inline-flex flex-col items-center rounded-[1.75rem] bg-white px-8 py-5 text-sky-ink shadow-[0_18px_40px_-18px_rgb(16_35_90/0.55)] ring-1 ring-sky-ink/10 @min-[56rem]:items-start">
            {value && (
              <p className="font-heading text-[3.25rem] leading-none font-semibold tabular-nums @min-[56rem]:text-7xl">{value}</p>
            )}
            {note && <p className="mt-2 text-base text-pretty text-sky-ink-2">{note}</p>}
          </div>
        )}
        {children}
      </div>
    </header>
  );
}

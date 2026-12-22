import type { ReactNode } from "react";
import Link from "next/link";
import { MountainIcon } from "@/components/app/icons";
import { Mountain } from "@/components/climb/Mountain";

// THE PAGE AROUND THE SIGN-IN FORM AND THE SIGN-UP FORM: the form stands in the
// sky, at the foot of the mountain. From lg it stands beside the mountain.
export function AuthFrame({ line, children }: { line: string; children: ReactNode }) {
  return (
    <main className="relative isolate flex-1 overflow-hidden bg-sky text-sky-ink">
      <Mountain
        climb={{ height: 0, label: "You, today", flag: "Your target score" }}
        className="lg:h-[max(520px,30vw)]"
      />
      <div className="mx-auto w-full max-w-6xl px-5 pt-3 pb-[19rem] sm:px-8 lg:pt-6 lg:pb-32">
        <div className="mx-auto max-w-[26rem] lg:mx-0">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2.5" aria-label="SAT TOP home">
            <MountainIcon className="h-7 w-7" strokeWidth={2.25} />
            <span className="font-heading text-lg font-semibold">SAT TOP</span>
          </Link>
          <p className="mt-2 text-[1.0625rem] leading-relaxed text-pretty">{line}</p>

          <div className="mt-5">{children}</div>

          <p className="mt-5 text-base text-pretty">
            Your practice history belongs to this account, so use the same one each time.
          </p>
          {/* THREE LINKS INSIDE A SENTENCE, EACH A 44px TARGET. They were 34x16,
              89x16 and 78x16. The room to tap is bigger than the words:

                py-3.5      14px over and under a 16px line. On an inline box
                            this does not move the lines apart, it only makes
                            the place to tap taller.
                px-1.5 -mx-1.5
                            6px on each side, taken back by the margin, so the
                            comma stays where it was.
                leading-11  lines 44px high. Without it the targets on the first
                            line lie over the one on the second.

              They only work as a set. */}
          <p className="mt-1 text-sm leading-11 text-sky-ink-2">
            By continuing, you agree to our{" "}
            <Link href="/terms" className="inline -mx-1.5 px-1.5 py-3.5 text-sky-ink underline">
              Terms
            </Link>
            ,{" "}
            <Link href="/terms#acceptable-use" className="inline -mx-1.5 px-1.5 py-3.5 text-sky-ink underline">
              Acceptable&nbsp;Use
            </Link>
            , and{" "}
            <Link href="/privacy" className="inline -mx-1.5 px-1.5 py-3.5 text-sky-ink underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </main>
  );
}

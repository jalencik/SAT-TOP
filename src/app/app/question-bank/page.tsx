import { Suspense, cache } from "react";
import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MathArt, ReadingArt } from "@/components/practice/SectionArt";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";

// THE TWO CARDS DO NOT WAIT ON THE TWO NUMBERS.
//
// `count: "exact"` is a real COUNT over the bank, and it is not cheap:
// measured against the live database on 2026-09-10, three runs each, 776 to
// 1,360 ms for section=math and 778 to 1,256 ms for section=rw. They run in
// parallel, so the page used to sit on roughly 1.3 seconds of counting before
// it painted anything at all - and what the counting produces is the grey
// line UNDER a card title. The student came here to tap the card.
//
// cache() rather than two independent reads: both cards ask for the counts,
// and React dedupes the call within one request, so this is still one pair of
// queries however many boundaries read it. Next only does that automatically
// for fetch(), and supabase-js does not go through fetch in a way Next can
// memoise - the same reason /courses/[id] wraps getCourseById.
const getSectionCounts = cache(async () => {
  const supabase = createServerSupabaseClient();
  const [math, rw] = await Promise.all([
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("section", "math"),
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("section", "rw"),
  ]);
  return { math: math.count ?? 0, rw: rw.count ?? 0 };
});

async function SectionCount({ section }: { section: "math" | "rw" }) {
  const counts = await getSectionCounts();
  return <>{counts[section].toLocaleString("en-US")} questions</>;
}

// No spinner. The placeholder is the sentence the number is about to finish,
// in the dimmer of the two greys, so it occupies exactly one line of the same
// text-sm the real count does and the card cannot change height under a
// thumb that is already reaching for it.
function CountPlaceholder() {
  return <span className="text-text-3">Counting questions…</span>;
}

export default function QuestionBankPage() {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Question Bank</h1>
      <p className="mt-1 text-text-2">Pick a section to filter by topic and start practising.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <SectionCard
          href="/app/question-bank/math"
          title="Math"
          count={
            <Suspense fallback={<CountPlaceholder />}>
              <SectionCount section="math" />
            </Suspense>
          }
          accent="text-blue"
          hover="hover:border-blue"
          art={<MathArt className="h-full w-full text-blue" />}
        />
        <SectionCard
          href="/app/question-bank/rw"
          title="Reading &amp; Writing"
          count={
            <Suspense fallback={<CountPlaceholder />}>
              <SectionCount section="rw" />
            </Suspense>
          }
          accent="text-yellow"
          hover="hover:border-yellow"
          art={<ReadingArt className="h-full w-full text-yellow" />}
        />
      </div>

      {/* Directly beneath the two section cards. One notice under the pair
          rather than one under each: at 375px the cards stack, so a per-card
          copy would print the same paragraph twice down a phone screen. */}
      <TrademarkNotice className="mt-4" />
    </div>
  );
}

function SectionCard({
  href,
  title,
  count,
  accent,
  hover,
  art,
}: {
  href: string;
  title: string;
  count: React.ReactNode;
  accent: string;
  hover: string;
  art: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      // prefetch, not the default `auto`. This route is dynamic - the section
      // page reads the signed-in student's own filter tree - so on `auto`
      // Next prefetches only as far as loading.tsx and the whole read still
      // happens after the tap (question_filter_tree measured at 422-813 ms on
      // 2026-09-10). There are exactly two destinations on this screen and
      // the student is here to open one of them, which is precisely the case
      // a full prefetch is for.
      prefetch
      className={`group relative flex min-h-40 flex-col justify-end overflow-hidden rounded-[2px] border border-divider bg-surface p-6 ${hover}`}
    >
      {/* duration-150, down from 300ms. The owner asked for animation that is
          "not forced"; a decorative hover fade has no business running for
          two tenths of a second longer than the tap it decorates. */}
      <div className="pointer-events-none absolute inset-0 opacity-[0.18] transition-opacity duration-150 group-hover:opacity-30">
        {art}
      </div>
      <div className="relative">
        <span className={`font-heading text-xl ${accent}`}>{title}</span>
        <span className="mt-1 block text-sm text-text-2">{count}</span>
      </div>
    </Link>
  );
}

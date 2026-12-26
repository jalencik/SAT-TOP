import { Suspense, cache } from "react";
import { unstable_cache } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MountainTile } from "@/components/climb/MountainTile";
import { SectionTile } from "@/components/climb/SectionTile";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Question Bank") };
}

// THE TWO CARDS DO NOT WAIT ON THE TWO NUMBERS.
//
// `count: "exact"` is a real COUNT over the bank, and it is not cheap:
// measured against the live database on 2026-09-10, three runs each, 776 to
// 1,360 ms for section=math and 778 to 1,256 ms for section=rw. They run in
// parallel, so the page used to sit on roughly 1.3 seconds of counting before
// it painted anything at all - and what the counting produces is the grey
// line UNDER a card title. The student came here to tap the card.
//
// SO THE BANK IS COUNTED ONCE AN HOUR, NOT ONCE A VISIT. An hour is safe: the
// bank changes a few times a year, when scripts/import-questions.ts is run, and
// nothing in the app writes to it. The first visit after the hour still shows
// the old number, while the new one is counted behind it.
//
// A FAILED COUNT IS NEVER KEPT. Next stores what this returns, and nothing if
// it throws, so a bad read throws. It used to print "0 questions" instead;
// kept, that would be everybody's number for the next hour. A null count is a
// bad read too: a head request has no body, and the database library reports a
// missing table as no error and no count.
const countSections = unstable_cache(
  async () => {
    const supabase = createServerSupabaseClient();
    const [math, rw] = await Promise.all([
      supabase.from("questions").select("id", { count: "exact", head: true }).eq("section", "math"),
      supabase.from("questions").select("id", { count: "exact", head: true }).eq("section", "rw"),
    ]);
    if (math.error || rw.error || math.count === null || rw.count === null) {
      throw new Error(`could not count the bank (math: HTTP ${math.status}, rw: HTTP ${rw.status})`, {
        cause: math.error ?? rw.error,
      });
    }
    return { math: math.count, rw: rw.count };
  },
  ["question-bank-section-counts"],
  { revalidate: 3600 }
);

// cache() rather than two independent reads: both cards ask for the counts,
// and React dedupes the call within one request, so this is one lookup, and at
// most one pair of queries, however many boundaries read it. Next only does
// that automatically for fetch(), and supabase-js does not go through fetch in
// a way Next can memoise - the same reason /courses/[id] wraps getCourseById.
//
// Null when there is no count to show. The cards work without one, so a failed
// count must not put "This page did not load" over them. The server log says
// what went wrong.
const getSectionCounts = cache(async () => {
  try {
    return await countSections();
  } catch (error) {
    console.error("[question-bank] the cards are shown without their counts:", error);
    return null;
  }
});

async function SectionCount({ section }: { section: "math" | "rw" }) {
  const [counts, t] = await Promise.all([getSectionCounts(), getT()]);
  // One line of words, so the card is exactly as tall as it is with a number.
  if (!counts) return <>{t("Practice by topic")}</>;
  return <>{t("{n} questions", { n: counts[section].toLocaleString("en-US") })}</>;
}

// No spinner. The placeholder is the sentence the number is about to finish,
// on one line of the same text-sm the real count has, so the tile cannot change
// height under a thumb that is already reaching for it.
// Async only for the language, which is a cookie and not a query: it is read
// at once, so the placeholder is still the first thing in the card.
async function CountPlaceholder() {
  const t = await getT();
  return <>{t("Counting questions…")}</>;
}

// The title and the line under it, in the student's language. A component of
// its own so the page itself still awaits nothing.
async function PageTitle() {
  const t = await getT();
  return (
    <>
      {/* The small yellow mountain is the owner's: "for both mocks and
          question banks ... to show that it is our brand". */}
      <h1 className="flex items-center gap-2.5 font-heading text-2xl font-semibold text-text">
        <MountainTile />
        {t("Question Bank")}
      </h1>
      <p className="mt-1 text-text-2">{t("Pick a section, then the topics you want.")}</p>
    </>
  );
}

export default function QuestionBankPage() {
  return (
    <div className="@container w-full flex-1">
      <div className="mx-auto w-full max-w-3xl px-5 py-6 sm:py-8">
        <PageTitle />

        {/* prefetch, not the default `auto`. A section's page is dynamic - it
            reads the signed-in student's own filter tree - so on `auto` Next
            prefetches only as far as loading.tsx and the whole read still
            happens after the tap (question_filter_tree measured at 422-813 ms
            on 2026-09-10). There are exactly two ways on from this screen and
            the student is here to open one of them, which is precisely the
            case a full prefetch is for. */}
        <div className="mt-6 grid grid-cols-2 gap-3 @min-[46rem]:gap-4">
          <SectionTile
            section="math"
            prefetch
            note={
              <Suspense fallback={<CountPlaceholder />}>
                <SectionCount section="math" />
              </Suspense>
            }
          />
          <SectionTile
            section="rw"
            prefetch
            note={
              <Suspense fallback={<CountPlaceholder />}>
                <SectionCount section="rw" />
              </Suspense>
            }
          />
        </div>

        {/* Directly beneath the two tiles. One notice under the pair rather
            than one under each, or a phone would print the same paragraph
            twice. */}
        <TrademarkNotice className="mt-4" />
      </div>
    </div>
  );
}

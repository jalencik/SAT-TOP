import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MathArt, ReadingArt } from "@/components/practice/SectionArt";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";

async function getSectionCounts() {
  const supabase = createServerSupabaseClient();
  const [math, rw] = await Promise.all([
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("section", "math"),
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("section", "rw"),
  ]);
  return { math: math.count ?? 0, rw: rw.count ?? 0 };
}

export default async function QuestionBankPage() {
  const counts = await getSectionCounts();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Question Bank</h1>
      <p className="mt-1 text-text-2">Pick a section to filter by topic and start practising.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <SectionCard
          href="/app/question-bank/math"
          title="Math"
          count={counts.math}
          accent="text-blue"
          hover="hover:border-blue"
          art={<MathArt className="h-full w-full text-blue" />}
        />
        <SectionCard
          href="/app/question-bank/rw"
          title="Reading &amp; Writing"
          count={counts.rw}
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
  count: number;
  accent: string;
  hover: string;
  art: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`group relative flex min-h-40 flex-col justify-end overflow-hidden rounded-[2px] border border-divider bg-surface p-6 ${hover}`}
    >
      <div className="pointer-events-none absolute inset-0 opacity-[0.18] transition-opacity duration-300 group-hover:opacity-30">
        {art}
      </div>
      <div className="relative">
        <span className={`font-heading text-xl ${accent}`}>{title}</span>
        <span className="mt-1 block text-sm text-text-2">
          {count.toLocaleString("en-US")} questions
        </span>
      </div>
    </Link>
  );
}

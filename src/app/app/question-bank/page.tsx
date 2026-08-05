import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { BookIcon } from "@/components/app/icons";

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
      <p className="mt-1 text-text-2">Pick a section to filter by topic and start practicing.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <SectionCard href="/app/question-bank/math" title="Math" count={counts.math} />
        <SectionCard href="/app/question-bank/rw" title="Reading & Writing" count={counts.rw} />
      </div>
    </div>
  );
}

function SectionCard({ href, title, count }: { href: string; title: string; count: number }) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-3 rounded-[2px] border border-divider bg-surface p-6 hover:border-blue"
    >
      <BookIcon className="text-blue" />
      <span className="font-heading text-xl text-text">{title}</span>
      <span className="text-sm text-text-2">{count.toLocaleString("en-US")} questions</span>
    </Link>
  );
}

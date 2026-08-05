import { notFound } from "next/navigation";
import { getFilterTree, type Section } from "@/lib/practice";
import { getCurrentUserId } from "@/lib/current-user";
import { FilterTree } from "@/components/practice/FilterTree";

const TITLES: Record<Section, string> = { math: "Math", rw: "Reading & Writing" };

export default async function SectionFilterPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (section !== "math" && section !== "rw") notFound();

  const userId = await getCurrentUserId();
  const domains = await getFilterTree(userId, section as Section);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 pb-28">
      <h1 className="font-heading text-2xl text-text">{TITLES[section as Section]}</h1>
      <p className="mt-1 text-text-2">Filter by topic, difficulty and status, then start.</p>

      <FilterTree section={section as Section} domains={domains} />
    </div>
  );
}

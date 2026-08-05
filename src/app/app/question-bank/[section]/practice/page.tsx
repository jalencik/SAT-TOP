import { notFound } from "next/navigation";
import { getFilteredQuestionIds } from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

function parseList(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const str = Array.isArray(value) ? value[0] : value;
  return str.split(",").filter(Boolean);
}

export default async function PracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  if (section !== "math" && section !== "rw") notFound();
  const sp = await searchParams;

  const ids = await getFilteredQuestionIds(section as Section, {
    skills: parseList(sp.skills),
    difficulty: parseList(sp.difficulty),
    status: parseList(sp.status),
  });

  if (ids.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">No questions match this filter.</p>
        <p className="text-sm text-text-2">Go back and choose a broader set of topics.</p>
      </div>
    );
  }

  return <QuestionScreen questionIds={ids} returnHref={`/app/question-bank/${section}`} />;
}

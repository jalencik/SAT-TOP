import { notFound } from "next/navigation";
import { getSavedQuestions, getMistakeQuestions } from "@/lib/practice-session";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

// Question ids are 36-char UUIDs, so a student with 100 saved questions would
// blow past every practical URL length limit if we listed them in the query
// string. The list is re-resolved server-side from a short source name instead.
const SOURCES = {
  saved: { load: getSavedQuestions, label: "Saved" },
  mistakes: { load: getMistakeQuestions, label: "Mistakes" },
} as const;

type SourceName = keyof typeof SOURCES;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function SourcePracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const source = first(sp.source);
  if (!source || !(source in SOURCES)) notFound();

  const { load, label } = SOURCES[source as SourceName];
  const items = await load();
  const ids = items.map((q) => q.id);

  if (ids.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">Nothing to practice here yet.</p>
        <p className="text-sm text-text-2">Your {label} list is empty.</p>
      </div>
    );
  }

  const requested = Number(first(sp.start)) || 0;
  const start = Math.min(Math.max(requested, 0), ids.length - 1);

  return <QuestionScreen questionIds={ids} initialIndex={start} returnHref={`/app/${source}`} />;
}

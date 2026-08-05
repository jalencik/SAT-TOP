import { QuestionScreen } from "@/components/practice/QuestionScreen";

function parseList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  const str = Array.isArray(value) ? value[0] : value;
  return str.split(",").filter(Boolean);
}

export default async function AdHocPracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const ids = parseList(sp.ids);
  const start = Number(Array.isArray(sp.start) ? sp.start[0] : sp.start) || 0;

  if (ids.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">No questions to show.</p>
      </div>
    );
  }

  return <QuestionScreen questionIds={ids} initialIndex={Math.min(Math.max(start, 0), ids.length - 1)} />;
}

import { getSavedQuestions } from "@/lib/practice-session";
import { QuestionListCard } from "@/components/practice/QuestionListCard";
import { SavedIcon } from "@/components/app/icons";

export default async function SavedPage() {
  const items = await getSavedQuestions();
  const ids = items.map((q) => q.id).join(",");

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Saved</h1>
      <p className="mt-1 text-text-2">Questions you bookmarked while practicing.</p>

      {items.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-2 text-center">
          <SavedIcon className="text-text-3" />
          <p className="text-text">Nothing saved yet.</p>
          <p className="text-sm text-text-2">
            Tap the bookmark icon on any question to add it here.
          </p>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          {items.map((item, i) => (
            <QuestionListCard key={item.id} item={item} href={`/app/practice?ids=${ids}&start=${i}`} />
          ))}
        </div>
      )}
    </div>
  );
}

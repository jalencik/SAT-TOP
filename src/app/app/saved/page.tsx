import Link from "next/link";
import { getSavedQuestions } from "@/lib/practice-session";
import { SortedQuestionList } from "@/components/practice/SortedQuestionList";
import { SavedIcon } from "@/components/app/icons";
import { BackLink } from "@/components/app/BackLink";
import { MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Saved") };
}

// One whole sentence for each pair of counts, so the words after a number can
// take the shape the student's language gives them.
function savedLine(t: T, questions: number, topics: number): string {
  const vars = { n: questions, topics };
  if (questions === 1) {
    return topics === 1 ? t("1 question saved, across 1 topic.") : t("1 question saved, across {topics} topics.", vars);
  }
  return topics === 1
    ? t("{n} questions saved, across 1 topic.", vars)
    : t("{n} questions saved, across {topics} topics.", vars);
}

export default async function SavedPage() {
  const [items, t] = await Promise.all([getSavedQuestions(), getT()]);
  const topicCount = new Set(items.map((i) => i.domain)).size;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app" label={t("Back")} />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-text">{t("Saved")}</h1>
          <p className="mt-1 text-text-2">
            {items.length === 0
              ? t("Questions you mark while practicing land here.")
              : savedLine(t, items.length, topicCount)}
          </p>
        </div>
        {items.length > 0 && (
          <Link
            href="/app/practice?source=saved&start=0"
            className={`${MAIN_BUTTON} w-full px-6 sm:w-auto`}
          >
            {/* One sitting is 50 (see the practice route). The button says so
                rather than promising every one (Dec 26 audit, F-057). */}
            {items.length > 50
              ? t("Practice 50 of {n}", { n: items.length })
              : t("Practice them all ({n})", { n: items.length })}
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <SavedIcon width={28} height={28} className="text-text-2" />
          <h2 className="font-heading text-lg font-semibold text-text">{t("Nothing saved yet")}</h2>
          <p className="max-w-xs text-text-2">
            {t("Tap Mark on any question while you practice, and you will find it here again.")}
          </p>
          <Link
            href="/app/question-bank"
            className={`${MAIN_BUTTON} mt-2 px-6`}
          >
            {t("Open the Question Bank")}
          </Link>
        </div>
      ) : (
        // Grouping AND the filters both live in SortedQuestionList, so Saved and
        // Mistakes cannot drift apart - the owner asked for the same control on
        // both. Each card links to its own question by id; see that component
        // for why it is not a position in the list.
        <div className="mt-6">
          <SortedQuestionList items={items} hrefBase="/app/practice?source=saved" />
        </div>
      )}
    </div>
  );
}

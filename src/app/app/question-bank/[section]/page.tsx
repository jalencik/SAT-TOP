import { notFound } from "next/navigation";
import { getFilterTree, type Section } from "@/lib/practice";
import { getCurrentUserId } from "@/lib/current-user";
import { getActiveSession } from "@/lib/practice-session";
import { FilterTree } from "@/components/practice/FilterTree";
import { BackLink } from "@/components/app/BackLink";
import { ActiveRunCard } from "@/components/practice/ActiveRunCard";
import { getT } from "@/lib/i18n/server";

const TITLES: Record<Section, string> = { math: "Math", rw: "Reading & Writing" };

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const [{ section }, t] = await Promise.all([params, getT()]);
  return { title: t(TITLES[section as Section] ?? "Question Bank") };
}

export default async function SectionFilterPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (section !== "math" && section !== "rw") notFound();

  const userId = await getCurrentUserId();
  // The filter tree and the open run are independent reads, so they go out
  // together rather than one after the other - this screen is the one a student
  // waits on before every session.
  const [domains, activeRun, t] = await Promise.all([
    getFilterTree(userId, section as Section),
    getActiveSession(section as Section),
    getT(),
  ]);

  return (
    <div className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-3xl px-5 pt-6 sm:pt-8">
        <BackLink href="/app/question-bank" label={t("Question Bank")} />
        <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{t(TITLES[section as Section])}</h1>

        {/* Above the filter tree, because Start is the only thing below it and
            Start means "begin a new run" - createPracticeSession retires
            whatever was still open in this section before it inserts the new
            row. Without this link there is no route back to a run in progress
            at all: only its own ?sid= URL reopens it, and a student who closed
            the tab or tapped back no longer has that URL. See
            getActiveSession's comment.

            The position is read off current_index, so it names the question
            the run reopens on - it is not a count of answers and must not be
            worded as one. ActiveRunCard reads it again when the page is shown,
            because a prefetched copy of this page can be minutes old. */}
        <ActiveRunCard section={section as Section} initial={activeRun} />
      </div>

      <FilterTree section={section as Section} domains={domains} />
    </div>
  );
}
